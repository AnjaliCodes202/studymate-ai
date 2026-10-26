import re
import logging
from app.loaders import load_document
from app.langchain.ingestion import ingest_langchain_documents
from app.langchain.vectorstore import get_qdrant_client
from qdrant_client.http import models
from app.config.llm_settings import llm_settings

logger = logging.getLogger(__name__)

def clean_text(raw_text: str) -> str:
    """
    Basic text cleaning:
    - Whitespace cleanup
    - Remove repeated blank lines
    - Basic normalization
    - Remove empty sections
    """
    if not raw_text:
        return ""
        
    # Replace multiple spaces with a single space
    cleaned = re.sub(r'[ \t]+', ' ', raw_text)
    
    # Replace 3 or more newlines with 2 newlines (paragraph break)
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned)
    
    # Remove empty sections/lines that are just spaces
    lines = [line.strip() for line in cleaned.split('\n')]
    lines = [line for line in lines if line] # keep non-empty
    
    return '\n'.join(lines)

async def process_document(lecture_id: str, file_url: str, metadata: dict) -> dict:
    """
    Pipeline to extract, clean, format, chunk, embed, and store document data.

    AI-4: `metadata["overwrite"]` re-indexes rather than adding. The ingestion
    pipeline has always supported it -- `IngestionSession(overwrite=...)` purges
    every existing point for this `lecture_id` + `source_type` before inserting
    -- but this path never set it, so the video transcript route was the only
    caller that could reach it. Re-indexing a lecture is the same operation the
    same pipeline already performs, and now it can be asked for.
    """
    # Extract first, so the format is whatever the loader actually read rather
    # than a guess. load_document raises UnsupportedDocumentFormat for anything
    # outside PDF/DOCX/PPTX, naming the format rather than a temporary file.
    result = load_document(file_url)
    doc_type = result["document_format"]

    # Create canonical snake_case metadata for LangChain
    canonical_metadata = {
        # Read by ingest_langchain_documents, which builds the IngestionSession.
        "overwrite": bool(metadata.get("overwrite", False)),
        "lecture_id": lecture_id,
        # AI-3: the real type, not the constant "pdf" this used to carry. The
        # slide-boundary chunking in langchain/ingestion.py keys off
        # source_type in ("ppt", "pptx", "slides"), so a PPTX has to arrive as
        # "pptx" or that branch stays unreachable. Note this is the lecture path
        # only; AI-2 covers the other places a type is recorded as a constant.
        "source_type": doc_type,
        "document_type": doc_type,
        "content_type": "lecture",
        "source_url": file_url
    }
    
    if metadata.get("userId"):
        canonical_metadata["user_id"] = metadata["userId"]
    if metadata.get("subjectId"):
        canonical_metadata["subject_id"] = metadata["subjectId"]
    if metadata.get("semesterId"):
        canonical_metadata["semester_id"] = metadata["semesterId"]
    if metadata.get("title"):
        canonical_metadata["title"] = metadata["title"]

    raw_text = result["raw_text"]
    documents = result["documents"]
    
    # Calculate stats
    char_count = len(raw_text)
    word_count = len(raw_text.split())

    # --- PHASE 6: Vectorization Pipeline ---
    vectorization_status = "pending"
    chunk_count = 0
    
    try:
        # Add metadata to each document
        for doc in documents:
            # We preserve existing metadata like page number, source, etc.
            # And add the canonical snake_case metadata
            doc.metadata.update(canonical_metadata)
            
        logger.info(f"Ingesting lecture {lecture_id} into LangChain...")
        chunks = ingest_langchain_documents(documents)
        chunk_count = len(chunks)
        vectorization_status = "completed"
        logger.info(f"Vectorization completed successfully for lecture {lecture_id}.")
    except Exception as e:
        logger.error(f"Vectorization failed for lecture {lecture_id}: {e}")
        vectorization_status = "failed"
    
    return {
        "status": "success",
        "lectureId": lecture_id,
        "documentType": doc_type,
        "rawText": raw_text,
        "cleanText": raw_text,
        "pages": result["pages"],
        "documentMetadata": result["metadata"],
        "textStats": {
            "characterCount": char_count,
            "wordCount": word_count,
            "extractionTimeMs": result["extraction_time_ms"]
        },
        "vectorizationStatus": vectorization_status,
        "chunkCount": chunk_count
    }

async def delete_document_vectors(lecture_id: str) -> None:
    """
    BE-5: Deletes all vectors for a given lecture_id across all sources.
    This operates independently of ingestion and ensures Qdrant is wiped.
    """
    client = get_qdrant_client()
    collection_name = llm_settings.QDRANT_COLLECTION

    if not client.collection_exists(collection_name=collection_name):
        return

    logger.info(f"Deleting all vectors for lecture_id='{lecture_id}'")
    client.delete(
        collection_name=collection_name,
        points_selector=models.FilterSelector(
            filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="metadata.lecture_id",
                        match=models.MatchValue(value=lecture_id),
                    )
                ]
            )
        ),
    )
