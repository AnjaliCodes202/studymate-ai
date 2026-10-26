from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import logging
from app.services import document_service

logger = logging.getLogger(__name__)

router = APIRouter()

class ProcessLectureRequest(BaseModel):
    lectureId: str
    fileUrl: str
    userId: str = None
    semesterId: str = None
    subjectId: str = None
    title: str = None
    # AI-4: re-index in place. Purges this lecture's existing points before
    # inserting, so a shrunk or corrected document leaves nothing stale behind.
    overwrite: bool = False

@router.post('/process')
async def process_lecture(request: ProcessLectureRequest):
    try:
        # Calls document service pipeline
        metadata = {
            "userId": request.userId,
            "lectureId": request.lectureId,
            "semesterId": request.semesterId,
            "subjectId": request.subjectId,
            "title": request.title,
            "overwrite": request.overwrite,
        }
        result = await document_service.process_document(request.lectureId, request.fileUrl, metadata)
        return result
    except Exception as e:
        # Catch PyMuPDF/download errors (e.g. corrupt PDF, unsupported file)
        raise HTTPException(status_code=400, detail=str(e))

@router.delete('/{lecture_id}')
async def delete_lecture_vectors(lecture_id: str):
    try:
        await document_service.delete_document_vectors(lecture_id)
        return {"success": True}
    except Exception as e:
        logger.error(f"Error deleting vectors for lecture {lecture_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))
