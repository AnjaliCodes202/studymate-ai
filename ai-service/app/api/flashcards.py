from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.services.flashcard_service import enrich_flashcards
from app.schemas.flashcard import FlashcardEnrichmentResponse
import logging

logger = logging.getLogger(__name__)

router = APIRouter()

class EnrichRequest(BaseModel):
    summary: dict

@router.post('/enrich', response_model=FlashcardEnrichmentResponse)
async def enrich_flashcards_endpoint(request: EnrichRequest):
    try:
        result = await enrich_flashcards(request.summary)
        return result
    except Exception as e:
        logger.error(f"Failed to enrich flashcards: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to enrich flashcards")
