from pydantic import BaseModel
from typing import Optional
class RetrievalFilter(BaseModel):
    userId: Optional[str] = None
    lectureId: Optional[str] = None
    # Scopes retrieval to one video's transcript. Optional and additive: video
    # chunks still carry lectureId set to the video's id, so an older caller that
    # sends only lectureId keeps working exactly as before.
    videoId: Optional[str] = None
    semesterId: Optional[str] = None
    subjectId: Optional[str] = None
    contentType: Optional[str] = None
class ChatRequest(BaseModel):
    query: str
    filters: Optional[RetrievalFilter] = None
    stream: bool = True
    # Identifies the conversation this request continues, so its chat history stays
    # separate from every other conversation. Optional so an older Express build
    # keeps working; such a request gets an isolated history instead of a shared one.
    sessionId: Optional[str] = None
    # Chat history provided directly by the caller. Replaces process-local history.
    history: Optional[list[dict]] = None
    # Optional caller-supplied grounding context (e.g. matched teacher materials for assignment solving).
    context: Optional[str] = None
    # Optional per-request output token cap (e.g. bounded per-question answers).
    maxTokens: Optional[int] = None
