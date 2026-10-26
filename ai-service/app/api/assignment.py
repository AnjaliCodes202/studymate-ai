from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.services.assignment_service import extract_assignment_questions

router = APIRouter()

class ExtractRequest(BaseModel):
    fileUrl: str

@router.post('/extract')
async def extract_assignment(req: ExtractRequest):
    try:
        result = await extract_assignment_questions(req.fileUrl)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

