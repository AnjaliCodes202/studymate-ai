from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import asyncio
import logging
from app.loaders import detect_format, load_document
from app.loaders.pdf_loader import PdfLoader
from app.services import document_service

logger = logging.getLogger(__name__)

router = APIRouter()

class ExtractTextRequest(BaseModel):
    fileUrl: str
    includeImages: bool = False

@router.post('/extract-text')
async def extract_lecture_text(request: ExtractTextRequest):
    """Fast text-only extraction (with optional embedded PDF images) without vectors or LLM summary."""
    try:
        if request.includeImages and detect_format(request.fileUrl) == "pdf":
            result = await asyncio.to_thread(PdfLoader().process_url, request.fileUrl, include_images=True)
            result["document_format"] = "pdf"
        else:
            result = await asyncio.to_thread(load_document, request.fileUrl)
        raw_text = result.get("raw_text", "")
        return {
            "status": "success",
            "documentType": result.get("document_format"),
            "rawText": raw_text,
            "cleanText": document_service.clean_text(raw_text),
            "pages": result.get("pages", 0),
            "extractedImages": result.get("extracted_images", []),
        }
    except Exception as e:
        logger.error(f"extract-text failed for {request.fileUrl}: {e}")
        raise HTTPException(status_code=400, detail=str(e))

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
