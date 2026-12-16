import asyncio
import re
import logging
import datetime
from app.loaders import load_document
from langchain_core.output_parsers import JsonOutputParser
from app.langchain.chains import get_assignment_extraction_chain
from app.schemas.assignment import AssignmentExtractionResponse

logger = logging.getLogger(__name__)

def deterministic_chunking(text: str) -> dict:
    """
    Attempt to deterministically split the raw text into question chunks.
    Matches various formats like "Question 1:", "Q1.", "1.", "Part A", etc.
    """
    # Expanded Regex to match:
    # Question 1, Q1, Q.1, 1., Part A, Section A, 1(a), 1A, A., B., C., D.
    pattern = r"(?im)^((?:Question\s+\d+|Q\d+|Q\.\d+|\d+\.|Part\s+[A-Z]|Section\s+[A-Z]|\d+\([a-z]\)|\d+[A-Z]|[A-D]\.)[\s:\.\)-]*)"
    
    parts = re.split(pattern, text)
    
    # parts[0] is everything before the first question (often instructions)
    instructions = parts[0].strip() if parts else ""
    chunks = []
    
    # The split returns [text_before, match1, text_after1, match2, text_after2, ...]
    for i in range(1, len(parts), 2):
        header = parts[i].strip()
        body = parts[i+1].strip() if i+1 < len(parts) else ""
        chunks.append(f"{header} {body}")
        
    # Fallback: if regex failed to split anything, treat the whole text as one chunk
    if not chunks:
        chunks = [text]
        instructions = ""
        
    return {
        "instructions": instructions,
        "chunks": chunks
    }

async def extract_assignment_questions(file_url: str) -> dict:
    """
    Pipeline to extract raw text from the document, deterministically chunk it,
    and use LLM to repair/classify the chunks.
    """
    logger.info(f"Downloading and extracting text from {file_url}")
    # AI-3: routed by detected format. Assignments share the gateway's upload
    # filter with lectures, so they can now receive DOCX and PPTX too; sending
    # those to the PDF loader would fail the way lectures used to.
    result = await asyncio.to_thread(load_document, file_url)
    raw_text = result["raw_text"]
    
    logger.info("Performing deterministic chunking...")
    chunking_result = deterministic_chunking(raw_text)
    
    instructions = chunking_result["instructions"]
    chunks_str = "\n---\n".join(chunking_result["chunks"])
    
    logger.info(f"Identified {len(chunking_result['chunks'])} potential question blocks. Sending to LLM for cleanup and classification.")
    
    chain, parser = get_assignment_extraction_chain()
    
    try:
        response = await chain.ainvoke({
            "chunks": chunks_str,
            "instructions": instructions,
            "format_instructions": parser.get_format_instructions()
        })
        
        # Add metadata manually
        response["rawText"] = raw_text
        response["extractionMetadata"] = {
            "parserVersion": "1.0",
            "extractionMethod": "hybrid-deterministic-llm",
            "extractedAt": datetime.datetime.utcnow().isoformat()
        }
        
        logger.info("Successfully extracted and classified assignment questions.")
        return response
    except Exception as e:
        logger.error(f"LLM extraction failed: {e}")
        raise
