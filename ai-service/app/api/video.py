from fastapi import APIRouter, HTTPException, BackgroundTasks
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import logging
from app.services.video_service import process_video_and_store, vectorize_transcript

logger = logging.getLogger(__name__)

router = APIRouter()

class VideoProcessRequest(BaseModel):
    videoId: str
    videoUrl: str
    # Optional so an older Express build keeps working, but without them the
    # transcript chunks cannot be found by user-scoped retrieval.
    userId: str | None = None
    subjectId: str | None = None

def extract_youtube_id(url: str) -> str | None:
    import re
    m = re.search(r'(?:v=|\/)([0-9A-Za-z_-]{11})', url)
    return m.group(1) if m else None


def fetch_youtube_transcript_segments(url: str) -> list[dict]:
    yt_id = extract_youtube_id(url)
    if not yt_id:
        return []
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        api = YouTubeTranscriptApi()
        transcript_list = api.list(yt_id)
        try:
            transcript = transcript_list.find_transcript(['en', 'en-US', 'en-GB'])
        except Exception:
            transcript = next(iter(transcript_list))
        data = transcript.fetch()
        segments = []
        for snippet in data:
            start = float(snippet.start if hasattr(snippet, 'start') else snippet['start'])
            duration = float(snippet.duration if hasattr(snippet, 'duration') else snippet.get('duration', 0))
            text = str(snippet.text if hasattr(snippet, 'text') else snippet['text'])
            segments.append({
                'start': round(start, 2),
                'end': round(start + duration, 2),
                'text': text
            })
        return segments
    except Exception as e:
        logger.warning(f"Could not fetch YouTube transcript for {yt_id}: {e}")
        return []


@router.post('/process')
def process_video(request: VideoProcessRequest):
    try:
        import asyncio
        is_youtube = "youtube.com" in request.videoUrl or "youtu.be" in request.videoUrl
        if is_youtube:
            logger.info(f"Fetching YouTube transcript for video {request.videoId} ({request.videoUrl})")
            transcript = fetch_youtube_transcript_segments(request.videoUrl)
            if transcript:
                vectorization = vectorize_transcript(
                    request.videoId,
                    transcript,
                    user_id=request.userId,
                    subject_id=request.subjectId,
                    overwrite=True
                )
                logger.info(f"[Video {request.videoId}] YouTube transcript indexed with {len(transcript)} segments")
                return {
                    "success": True,
                    "transcript": transcript,
                    "vectorization": vectorization,
                }
            else:
                logger.warning(f"[Video {request.videoId}] No YouTube transcript available")
                return {
                    "success": True,
                    "transcript": [],
                    "vectorization": {"status": "completed", "chunks": 0},
                }

        result = asyncio.run(process_video_and_store(
            request.videoId,
            request.videoUrl,
            user_id=request.userId,
            subject_id=request.subjectId,
        ))
        return {
            "success": True,
            "transcript": result["transcript"],
            "vectorization": result["vectorization"],
        }
    except Exception as e:
        logger.error(f"Error processing video {request.videoId}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class TranscriptReindexRequest(BaseModel):
    videoId: str
    # Already-stored segments, sent by the Express worker. This route never
    # transcribes: the transcript it receives is the corrected one, and re-running
    # Whisper would overwrite the correction it exists to publish.
    transcript: list[dict]
    userId: str | None = None
    subjectId: str | None = None


@router.post('/revectorize')
def revectorize_video_transcript(request: TranscriptReindexRequest):
    """Re-indexes a corrected transcript, replacing the video's existing points."""
    try:
        vectorization = vectorize_transcript(
            request.videoId,
            request.transcript,
            user_id=request.userId,
            subject_id=request.subjectId,
            overwrite=True,
        )
        return {"success": True, "vectorization": vectorization}
    except Exception as e:
        logger.error(f"Error re-vectorizing video {request.videoId}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


