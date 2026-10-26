from fastapi import Depends, FastAPI, Response, status
import uvicorn
from dotenv import load_dotenv

import logging
logging.basicConfig(level=logging.INFO)

from app.api import chat, summary, flashcards, quiz, assignment, video, lecture, retrieval
from app.services.video_service import ffmpeg_path
from app.security import require_gateway_token
from app.health import readiness_report
load_dotenv()

# FFmpeg is needed for video transcription only, so a missing one is reported and
# not fatal -- every other router below works without it (technical debt DEP-3).
# Silent when present: this exists to explain a failure, not to announce success.
if ffmpeg_path() is None:
    logging.getLogger(__name__).warning(
        "FFmpeg was not found on the PATH. Video transcription will fail until it "
        "is installed; all other AI service features are unaffected."
    )

app = FastAPI(title="StudyMate AI Service", version="1.0.0")

# Every router below is reachable only by the gateway (technical debt SEC-10).
# The dependency is attached at inclusion rather than inside each router so that
# the whole protected surface is one readable list, and so a router cannot be
# mounted with the check quietly left off one of its own routes.
#
# `/health` and `/ready` are deliberately NOT in it -- see below.
GATEWAY_ONLY = [Depends(require_gateway_token)]

app.include_router(chat.router, prefix="/api/v1/chat", tags=["chat"], dependencies=GATEWAY_ONLY)
app.include_router(summary.router, prefix="/api/v1/summary", tags=["summary"], dependencies=GATEWAY_ONLY)
app.include_router(flashcards.router, prefix="/api/v1/flashcards", tags=["flashcards"], dependencies=GATEWAY_ONLY)
app.include_router(quiz.router, prefix="/api/v1/quiz", tags=["quiz"], dependencies=GATEWAY_ONLY)
app.include_router(assignment.router, prefix="/api/v1/assignment", tags=["assignment"], dependencies=GATEWAY_ONLY)
app.include_router(video.router, prefix="/api/v1/video", tags=["video"], dependencies=GATEWAY_ONLY)
app.include_router(lecture.router, prefix="/api/v1/lecture", tags=["lecture"], dependencies=GATEWAY_ONLY)
app.include_router(retrieval.router, prefix="/api/v1/retrieval", tags=["retrieval"], dependencies=GATEWAY_ONLY)

# Unauthenticated on purpose. Requiring the token would mean any process that
# probes liveness needs the shared secret, which spreads it for no gain.


@app.get("/health")
async def health_check():
    """Liveness: this process is up and serving. Nothing else.

    Deliberately consults no dependency. This is what the container healthcheck
    calls, and a healthcheck that failed because a *peer* was down would restart
    a perfectly healthy process and fix nothing.
    """
    return {"status": "healthy"}


@app.get("/ready")
async def ready_check(response: Response):
    """Readiness: the service can actually do its work right now (AI-7).

    This used to return a static `{"status": "ready"}` whether or not Qdrant was
    reachable -- a probe that always says yes, which is worse than no probe
    because it is trusted. It now answers 503 when a required dependency is
    down, and names which one.

    Optional dependencies are reported and can never make it unready: Ollama is
    not in the deployed stack and is needed only for generation, and the
    embedding model is never loaded by a probe.
    """
    report = readiness_report()
    if not report["ready"]:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "ready" if report["ready"] else "not_ready", **report}

if __name__ == "__main__":
    # DEP-5: this named "main:app", which only resolves when uvicorn is started
    # from inside app/. Nothing used this entrypoint, so it never failed -- and a
    # container CMD would have been the first thing to try it.
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
