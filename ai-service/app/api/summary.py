from fastapi import APIRouter
from app.services import summary_service

router = APIRouter()

from pydantic import BaseModel
from app.schemas.summary import GenerateSummaryRequest

class SummaryResponse(BaseModel):
    status: str
    structuredSummary: dict = None
    message: str = None
    model: str = None

@router.post('/generate', response_model=SummaryResponse)
async def generate_summary(req: GenerateSummaryRequest):
    return await summary_service.generate_structured_summary(req.text, req.source_type)
