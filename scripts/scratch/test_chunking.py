import sys
import os
import asyncio
sys.path.append(os.path.join(os.path.dirname(__file__), "app"))

from app.services.video_service import get_whisper_model, extract_audio
from app.langchain.ingestion import ingest_transcript
import tempfile

def test_chunking():
    video_path = "C:/Users/KIIT0001/Desktop/project/Study Budy/long_lecture.mp4"
    with tempfile.TemporaryDirectory() as tmpdirname:
        audio_path = os.path.join(tmpdirname, "audio.wav")
        extract_audio(video_path, audio_path)
        model = get_whisper_model()
        segments, info = model.transcribe(audio_path, beam_size=5)
        transcript = []
        for segment in segments:
            transcript.append({
                "start": segment.start,
                "end": segment.end,
                "text": segment.text.strip()
            })
        metadata = {"video_id": "test", "lecture_id": "test", "source_type": "video"}
        ingest_transcript(transcript, metadata)

if __name__ == "__main__":
    test_chunking()
