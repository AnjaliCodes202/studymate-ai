import logging
from app.langchain.chains import get_quiz_generation_chain
from app.config.llm_settings import llm_settings

logger = logging.getLogger(__name__)

async def generate_quiz_from_summary(summary: dict) -> dict:
    """
    Generates a 10-question multiple-choice quiz using the structured summary.
    """
    logger.info("Generating quiz from summary...")
    
    chain = get_quiz_generation_chain()
    
    # Format summary for the prompt
    summary_text = f"Overview: {summary.get('overview', '')}\n\n"
    
    if summary.get('keyConcepts'):
        summary_text += "Key Concepts:\n"
        for c in summary.get('keyConcepts', []):
            summary_text += f"- {c.get('title', '')}: {c.get('description', '')}\n"
            
    if summary.get('terminologies'):
        summary_text += "\nTerminologies:\n"
        for t in summary.get('terminologies', []):
            summary_text += f"- {t.get('term', '')}: {t.get('definition', '')}\n"
            
    if summary.get('examTopics'):
        summary_text += "\nExam Topics:\n"
        for e in summary.get('examTopics', []):
            summary_text += f"- {e.get('topic', '')} (Importance: {e.get('importance', '')})\n"

    try:
        # LangChain synchronous invocation inside async
        result = chain.invoke({"summary": summary_text})
        
        # The parser returns what the LLM generated (a JSON array)
        if isinstance(result, list):
            result = {"questions": result}
        elif not isinstance(result, dict):
            result = {"questions": []}
            
        # If the root key is not questions, try to find it
        if 'questions' not in result:
            logger.warning(f"Root key 'questions' not found in result keys: {result.keys()}. Attempting to extract.")
            for val in result.values():
                if isinstance(val, list):
                    result = {'questions': val}
                    break
        
        logger.info(f"Successfully generated {len(result.get('questions', []))} quiz questions.")
        result['model'] = llm_settings.QWEN_MODEL_NAME
        return result
    except Exception as e:
        logger.error(f"Error in LangChain quiz generation: {str(e)}")
        raise e
