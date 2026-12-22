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


def _parse_timedtext_xml(xml_text: str) -> list[dict]:
    import html
    import xml.etree.ElementTree as ET

    if not xml_text or not xml_text.strip():
        return []
    root = ET.fromstring(xml_text)
    segments = []
    # Handle YouTube srv3 (`<p t="ms" d="ms">`) and srv1 (`<text start="s" dur="s">`) formats.
    p_nodes = root.findall(".//p")
    if p_nodes:
        for node in p_nodes:
            text = html.unescape("".join(node.itertext())).replace("\n", " ").strip()
            if not text:
                continue
            start = float(node.attrib.get("t", 0)) / 1000.0
            duration = float(node.attrib.get("d", 0)) / 1000.0
            segments.append({
                "start": round(start, 2),
                "end": round(start + duration, 2),
                "text": text,
            })
    else:
        for node in root.findall(".//text"):
            text = html.unescape("".join(node.itertext())).replace("\n", " ").strip()
            if not text:
                continue
            start = float(node.attrib.get("start", 0))
            duration = float(node.attrib.get("dur", 0))
            segments.append({
                "start": round(start, 2),
                "end": round(start + duration, 2),
                "text": text,
            })
    return segments


def fetch_youtube_transcript_segments(url: str) -> list[dict]:
    """
    Fetches YouTube caption segments via YouTube's InnerTube player API and
    timedtext XML (supports both `<p t="ms" d="ms">` and `<text start dur>`),
    trying standard player clients cleanly before reporting unavailability.
    """
    yt_id = extract_youtube_id(url)
    if not yt_id:
        return []

    import requests

    clients = [
        ("ANDROID", "20.10.38", "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip"),
        ("IOS", "20.10.4", "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)"),
        ("TVHTML5_SIMPLY_EMBEDDED_PLAYER", "2.0", "Mozilla/5.0"),
    ]

    last_reason = "no caption tracks returned"
    for client_name, client_version, user_agent in clients:
        try:
            payload = {
                "context": {
                    "client": {
                        "clientName": client_name,
                        "clientVersion": client_version,
                    }
                },
                "videoId": yt_id,
            }
            if client_name == "TVHTML5_SIMPLY_EMBEDDED_PLAYER":
                payload["context"]["thirdParty"] = {"embedUrl": "https://www.youtube.com/"}

            player_res = requests.post(
                "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
                json=payload,
                headers={"User-Agent": user_agent},
                timeout=15,
            )
            player_res.raise_for_status()
            data = player_res.json()
            play = data.get("playabilityStatus", {})
            tracks = (
                data.get("captions", {})
                .get("playerCaptionsTracklistRenderer", {})
                .get("captionTracks", [])
            )
            if not tracks:
                last_reason = f"{client_name}: {play.get('status')} ({play.get('reason') or 'no tracks'})"
                continue

            preferred = next(
                (t for t in tracks if str(t.get("languageCode", "")).lower().startswith("en") and t.get("baseUrl")),
                next((t for t in tracks if t.get("baseUrl")), None),
            )
            if not preferred:
                last_reason = f"{client_name}: no baseUrl on tracks"
                continue

            cap_res = requests.get(preferred["baseUrl"], headers={"User-Agent": user_agent}, timeout=15)
            cap_res.raise_for_status()
            segments = _parse_timedtext_xml(cap_res.text)
            if segments:
                return segments
            last_reason = f"{client_name}: empty timedtext XML"
        except Exception as e:
            last_reason = f"{client_name}: {e}"

    logger.warning(f"Could not fetch YouTube transcript for {yt_id} ({last_reason})")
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


