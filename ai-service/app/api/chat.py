from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
import logging
import uuid
from app.schemas.chat_types import ChatRequest
from app.langchain.chains import get_rag_chain
import json

logger = logging.getLogger(__name__)

router = APIRouter()


def build_retriever_filters(filters) -> dict:
    """
    Maps the API's camelCase RetrievalFilter onto get_rag_retriever's snake_case
    arguments. Every field the schema declares is mapped; unset fields are omitted
    so the retriever applies no filter for them.
    """
    if not filters:
        return {}

    retriever_filters = {}
    if filters.userId:
        retriever_filters["user_id"] = filters.userId
    if filters.lectureId:
        retriever_filters["lecture_id"] = filters.lectureId
    if filters.videoId:
        retriever_filters["video_id"] = filters.videoId
    if filters.subjectId:
        retriever_filters["subject_id"] = filters.subjectId
    if filters.semesterId:
        retriever_filters["semester_id"] = filters.semesterId
    # content_type has no dedicated retriever argument, so it goes through the
    # generic metadata filter that get_rag_retriever already supports.
    if filters.contentType:
        retriever_filters["metadata_filter"] = {"content_type": filters.contentType}

    return retriever_filters


@router.post("/stream")
async def chat_stream(request: ChatRequest):
    """
    Single-turn RAG Chat Endpoint via LangChain.
    Expects a ChatRequest with query and filters.
    Streams SSE events back to the client.
    """
    # Fail closed. Without a user filter the retriever would search every user's
    # material, so an unscoped request is refused rather than silently widened.
    if not request.filters or not request.filters.userId:
        raise HTTPException(status_code=400, detail="filters.userId is required for retrieval.")
    # Chat history is now provided by the caller (Express), which loads it from MongoDB.
    # This makes the AI service completely stateless and horizontally scalable.
    history_dicts = request.history or []

    async def generate():
        try:
            filters_dict = build_retriever_filters(request.filters)
            chain = get_rag_chain(**filters_dict)
            async for event in chain.astream_events(
                {"input": request.query, "chat_history": history_dicts}, version="v1"
            ):
                if event["event"] == "on_chat_model_stream":
                    content = event["data"]["chunk"].content
                    if content:
                        yield f"data: {json.dumps({'type': 'token', 'content': content})}\n\n"
                elif event["event"] == "on_retriever_end":
                    docs = event["data"]["output"]
                    sources = []
                    
                    if isinstance(docs, dict):
                        # Attempt to extract list of documents if nested
                        for v in docs.values():
                            if isinstance(v, list):
                                docs = v
                                break
                    
                    if isinstance(docs, list):
                        for d in docs:
                            if hasattr(d, "page_content"):
                                sources.append({"text": d.page_content, "metadata": getattr(d, "metadata", {})})
                            elif isinstance(d, dict) and "page_content" in d:
                                sources.append({"text": d["page_content"], "metadata": d.get("metadata", {})})
                            
                    yield f"data: {json.dumps({'type': 'sources', 'sources': sources})}\n\n"
            
            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.error(f"Error starting chat stream: {e}")
            yield f"data: {json.dumps({'type': 'error', 'content': f'Error: {e}'})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")
