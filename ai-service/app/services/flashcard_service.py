import json
import logging
from app.langchain.chains import get_flashcard_enrichment_chain
from app.config.llm_settings import llm_settings

logger = logging.getLogger(__name__)

async def enrich_flashcards(summary: dict) -> dict:
    logger.info("Enriching flashcards from summary...")
    
    chain = get_flashcard_enrichment_chain()
    
    try:
        # Convert summary to a formatted string to pass to the prompt
        summary_str = json.dumps(summary, indent=2)
        
        # Execute chain
        result = await chain.ainvoke({"summary": summary_str})
        
        # SafeJsonOutputParser returns what the LLM generated (a JSON array)
        if isinstance(result, list):
            result = {"cards": result}
        elif not isinstance(result, dict):
            result = {"cards": []}
            
        logger.info(f"Successfully generated {len(result.get('cards', []))} enriched flashcards.")
        result['model'] = llm_settings.QWEN_MODEL_NAME
        return result
    except Exception as e:
        logger.error(f"Error enriching flashcards: {str(e)}")
        raise e
