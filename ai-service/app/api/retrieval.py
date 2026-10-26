from fastapi import APIRouter, HTTPException
from typing import Any
import logging

from pydantic import BaseModel
from typing import Any, List, Optional
import logging

from app.langchain.retriever import get_retriever

logger = logging.getLogger(__name__)

router = APIRouter()

class RetrievalRequest(BaseModel):
    query: str
    top_k: int = 5

@router.post("/test")
async def test_retrieval(request: RetrievalRequest) -> Any:
    try:
        retriever = get_retriever()
        retriever.search_kwargs["k"] = request.top_k
        docs = retriever.invoke(request.query)
        
        chunks = [{"text": d.page_content, "metadata": d.metadata} for d in docs]
        
        return {
            "query": request.query,
            "chunks": chunks
        }
    except Exception as e:
        logger.error(f"Error during retrieval testing: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))
