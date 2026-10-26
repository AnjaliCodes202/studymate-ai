from app.langchain.chains import get_summary_chain
from langchain_core.documents import Document
from langchain.text_splitter import RecursiveCharacterTextSplitter
from app.config.llm_settings import llm_settings
import logging

logger = logging.getLogger(__name__)

async def generate_structured_summary(text: str, source_type: str) -> dict:
    try:
        logger.info(f"Generating summary for {source_type} (length: {len(text)} chars)")
        chain, parser = get_summary_chain()
        
        # Safe chunking to prevent OOM
        text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=llm_settings.SUMMARY_CHUNK_SIZE, 
            chunk_overlap=llm_settings.SUMMARY_CHUNK_OVERLAP
        )
        chunks = text_splitter.split_text(text)
        docs = [Document(page_content=t) for t in chunks]
        
        logger.info(f"Split into {len(docs)} chunks for Map-Reduce processing")
        
        # Execute Map-Reduce
        result = await chain.ainvoke({"input_documents": docs})
        
        # Parse output
        raw_output = result.get('output_text', '')
        logger.info(f"LLM Raw Output for summary: {raw_output}")
        try:
            parsed_json = parser.parse(raw_output)
            return {
                "status": "success",
                "structuredSummary": parsed_json,
                "model": llm_settings.QWEN_MODEL_NAME
            }
        except Exception as e:
            logger.error(f"Failed to parse JSON output: {e}. Raw Output: {raw_output}")
            return {
                "status": "error",
                "message": "Failed to parse structured summary"
            }
            
    except Exception as e:
        logger.error(f"Error generating summary: {str(e)}")
        return {
            "status": "error",
            "message": str(e)
        }
