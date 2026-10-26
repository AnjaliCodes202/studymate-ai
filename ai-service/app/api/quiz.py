from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.services.quiz_service import generate_quiz_from_summary
from app.schemas.quiz import QuizGenerationResponse
import logging

logger = logging.getLogger(__name__)

router = APIRouter()

class GenerateQuizRequest(BaseModel):
    summary: dict

@router.post('/generate', response_model=QuizGenerationResponse)
async def generate_quiz_endpoint(request: GenerateQuizRequest):
    try:
        result = await generate_quiz_from_summary(request.summary)
        return result
    except Exception as e:
        logger.error(f"Failed to generate quiz: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to generate quiz")
