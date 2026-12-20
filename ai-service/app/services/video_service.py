import shutil
import subprocess
import tempfile
import time
import psutil
import os
import logging

import uuid
from app.config.llm_settings import llm_settings
from app.langchain.ingestion import ingest_transcript, IngestionSession
from app.services.gateway_media import download_video_to_temp

logger = logging.getLogger(__name__)

# Lazy load model to avoid locking up memory on startup
_model = None
def get_whisper_model():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel

        ram_before = psutil.virtual_memory().available / (1024 * 1024)
        logger.info(f"Available RAM before loading Whisper: {ram_before:.2f} MB")
        logger.info("Loading faster-whisper model (tiny)...")
        
        start_time = time.time()
        _model = WhisperModel("tiny", device="cpu", compute_type="int8")
        load_time = time.time() - start_time
        
        ram_after = psutil.virtual_memory().available / (1024 * 1024)
        logger.info(f"faster-whisper loaded in {load_time:.2f}s.")
        logger.info(f"Available RAM after loading Whisper: {ram_after:.2f} MB")
    else:
        logger.info("Reusing existing faster-whisper model.")
    return _model

# FFmpeg is a runtime prerequisite that pip cannot install (technical debt DEP-3).
# It is needed only here, to extract audio before transcription -- every other
# capability of this service runs without it. faster-whisper decodes through PyAV
# and does not use this executable.
FFMPEG_COMMAND = "ffmpeg"

FFMPEG_MISSING_MESSAGE = (
    "FFmpeg was not found on the PATH. It is required to extract audio for video "
    "transcription, and pip cannot install it -- install the FFmpeg command-line "
    "tool and make sure `ffmpeg` runs from a shell. Other AI service features do "
    "not need it and are unaffected."
)


def ffmpeg_path():
    """Absolute path to the FFmpeg executable, or None when it is not on the PATH.

    Resolved on every call rather than cached at import, so a service started
    before FFmpeg was installed picks it up without a restart.
    """
    return shutil.which(FFMPEG_COMMAND)


def extract_audio(video_path: str, output_audio_path: str):
    logger.info(f"DEBUG: Received video_path: {video_path}")
    logger.info(f"DEBUG: Exists: {os.path.exists(video_path)}")
    logger.info(f"DEBUG: Current Working Directory: {os.getcwd()}")
    logger.info(f"Extracting audio from {video_path} to {output_audio_path}")

    # Checked before the subprocess runs, so a missing FFmpeg reports itself
    # rather than surfacing as a bare FileNotFoundError from the OS. The resolved
    # path is what gets executed below -- this check cannot become decorative.
    executable = ffmpeg_path()
    if executable is None:
        logger.error(FFMPEG_MISSING_MESSAGE)
        raise RuntimeError(FFMPEG_MISSING_MESSAGE)

    command = [
        executable, "-y", "-i", video_path,
        "-vn", "-acodec", "pcm_s16le",
        "-ar", "16000", "-ac", "1",
        output_audio_path
    ]
    logger.info(f"DEBUG: Full ffmpeg command: {command}")
    logger.info(f"DEBUG: Input file path: {video_path}")
    logger.info(f"DEBUG: Output file path: {output_audio_path}")
    try:
        subprocess.run(command, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except subprocess.CalledProcessError as e:
        logger.error(f"DEBUG: ffmpeg failed with return code {e.returncode}")
        logger.error(f"DEBUG: stdout: {e.stdout.decode('utf-8', errors='replace')}")
        logger.error(f"DEBUG: stderr: {e.stderr.decode('utf-8', errors='replace')}")
        raise e

def vectorize_transcript(
    video_id: str,
    transcript: list,
    user_id: str = None,
    subject_id: str = None,
    overwrite: bool = False,
):
    """
    Indexes an existing transcript into Qdrant.

    Shared by first-time processing and by re-indexing after a transcript has been
    corrected, so both paths produce identically shaped chunks and metadata.

    overwrite=True purges the video's existing points before writing. A correction
    needs that: without it the superseded passages stay in the index alongside the
    replacements and retrieval can still return the text the user just fixed.

    Failures are returned rather than raised, matching how the transcription path
    already reports them.
    """
    metadata = {
        "video_id": video_id,
        "subject_id": subject_id,
        "user_id": user_id,
        "source_type": "video",
        "document_type": "video",
        "content_type": "lecture"
    }

    def report_progress(percent: int, message: str) -> None:
        logger.info(f"[Video {video_id}] Vectorization {percent}%: {message}")

    session = IngestionSession(
        lecture_id=video_id,
        subject_id=subject_id or "general",
        source_type="video",
        user_id=user_id,
        overwrite=overwrite,
        progress_callback=report_progress,
    )

    if not user_id:
        logger.warning(
            f"[Video {video_id}] No user_id supplied. These chunks will not be "
            f"returned by user-scoped retrieval."
        )

    try:
        chunks = ingest_transcript(transcript, metadata, session)
        return {"status": "completed", "chunks": len(chunks)}
    except Exception as error:
        logger.error(f"[Video {video_id}] Vectorization failed: {error}")
        return {"status": "failed", "chunks": 0, "error": str(error)}


def _transcribe_via_api(video_path: str, tmpdirname: str) -> list:
    """Uses Groq / OpenAI-compatible Whisper API when local faster-whisper is omitted."""
    from openai import OpenAI

    executable = ffmpeg_path()
    if executable is None:
        logger.error(FFMPEG_MISSING_MESSAGE)
        raise RuntimeError(FFMPEG_MISSING_MESSAGE)

    mp3_path = os.path.join(tmpdirname, "audio.mp3")
    subprocess.run(
        [executable, "-y", "-i", video_path, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", mp3_path],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    api_key = llm_settings.WHISPER_API_KEY or llm_settings.QWEN_API_KEY
    client = OpenAI(api_key=api_key, base_url=llm_settings.WHISPER_BASE_URL)
    with open(mp3_path, "rb") as audio_file:
        resp = client.audio.transcriptions.create(
            model=llm_settings.WHISPER_MODEL_NAME,
            file=audio_file,
            response_format="verbose_json",
        )

    raw_segments = getattr(resp, "segments", None) or []
    transcript = []
    for seg in raw_segments:
        text = (seg.get("text") if isinstance(seg, dict) else getattr(seg, "text", "") or "").strip()
        if not text:
            continue
        start = float(seg.get("start") if isinstance(seg, dict) else getattr(seg, "start", 0.0) or 0.0)
        end = float(seg.get("end") if isinstance(seg, dict) else getattr(seg, "end", start) or start)
        transcript.append({"start": start, "end": end, "text": text})
    return transcript


async def process_video_and_store(
    video_id: str,
    video_url: str,
    user_id: str = None,
    subject_id: str = None,
):
    """
    Transcribes a video and vectorizes the transcript.

    ARCH-3: the second argument is now a **gateway URL**, not a filesystem path.
    It used to be an absolute path on the Express host that this service opened
    directly, which is what forced the two services onto one machine. The file is
    fetched over HTTP with the shared service token -- the same way documents
    have always been fetched -- and written into the temporary directory below.

    **ffmpeg still receives a local path**, which is deliberate: `extract_audio`
    keeps the contract `DEP-3` verifies, and handing ffmpeg a URL would put its
    protocol handlers on the far side of the origin check.

    The video and the extracted audio share one `TemporaryDirectory`, so both are
    removed together on every exit path -- success, a failed transcription, or an
    exception out of ffmpeg -- without a cleanup branch that can be forgotten.

    user_id and subject_id come from the Express worker. They must reach Qdrant,
    otherwise user-scoped retrieval filters out every video chunk.

    Returns {"transcript": [...], "vectorization": {...}}. Vectorization failures
    are reported rather than raised, so an expensive transcript is not thrown away
    because Qdrant was briefly unavailable.
    """
    logger.info(f"Processing video {video_id}")
    with tempfile.TemporaryDirectory() as tmpdirname:
        video_path = download_video_to_temp(video_url, tmpdirname)
        provider = (llm_settings.TRANSCRIPTION_PROVIDER or "local").strip().lower()
        use_api = provider in ("api", "groq", "openai")

        if not use_api:
            try:
                audio_path = os.path.join(tmpdirname, "audio.wav")
                extract_audio(video_path, audio_path)
                model = get_whisper_model()
                logger.info(f"Transcribing audio {audio_path}")

                start_time = time.time()
                segments, info = model.transcribe(audio_path, beam_size=5)

                transcript = []
                for segment in segments:
                    transcript.append({
                        "start": segment.start,
                        "end": segment.end,
                        "text": segment.text.strip()
                    })

                transcribe_time = time.time() - start_time
                logger.info(f"Transcription completed in {transcribe_time:.2f}s")
            except ImportError:
                logger.info("faster-whisper not installed; falling back to Whisper API.")
                use_api = True

        if use_api:
            start_time = time.time()
            transcript = _transcribe_via_api(video_path, tmpdirname)
            logger.info(f"API transcription completed in {time.time() - start_time:.2f}s")
            
        if not transcript:
            logger.warning("No transcript generated.")
            return {"transcript": [], "vectorization": {"status": "skipped", "chunks": 0}}

        # Ingest into LangChain
        vectorization = vectorize_transcript(video_id, transcript, user_id, subject_id)

        return {"transcript": transcript, "vectorization": vectorization}
