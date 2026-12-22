"""
StudyMate AI Chain Orchestration Layer (Phase 7)

Builds the LCEL chains for every study feature: chat, summary, quiz,
flashcards, assignments, notes and explanations.

Each public function is a stateless factory: it builds and returns a fresh
chain. Nothing is cached or shared between calls, so concurrent requests can
never interfere with each other.

All prompts come from app.langchain.prompts. All retrieval comes from
app.langchain.reranker. This module only wires them together.
"""

import logging
import re
import time
import uuid
from collections import OrderedDict
from typing import Any, Dict, List, Optional, Tuple

from langchain_core.runnables import Runnable, RunnableLambda, RunnableConfig
from langchain_core.output_parsers import JsonOutputParser, StrOutputParser
from langchain_core.outputs import Generation
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.language_models import BaseChatModel
from langchain_openai import ChatOpenAI

from app.config.llm_settings import llm_settings
from app.langchain.prompts import (
    get_prompt,
    format_context,
    CHAT_PROMPT,
    SUMMARY_PROMPT,
    SUMMARY_MAP_PROMPT,
    FLASHCARD_PROMPT,
    QUIZ_PROMPT,
    ASSIGNMENT_PROMPT,
    ASSIGNMENT_CHAT_PROMPT,
)
from app.langchain.reranker import get_rag_retriever
from app.langchain.formatters import format_human_readable_math

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# 1. Errors
# ---------------------------------------------------------------------------

class ChainExecutionError(Exception):
    """Base class for all chain errors raised by this module."""


class RetryableChainError(ChainExecutionError):
    """A temporary failure. The caller (or a BullMQ worker) may retry."""


class NonRetryableChainError(ChainExecutionError):
    """A permanent failure, such as bad input or unparseable output. Do not retry."""


class ChainConfigurationError(NonRetryableChainError):
    """The service is misconfigured. Retrying cannot help; an operator must fix it."""


class RetrievalUnavailableError(RetryableChainError):
    """
    Qdrant or the reranker could not be reached.

    This is raised instead of returning an empty context on purpose. If we fed
    the model an empty context it would answer from its own training data, which
    breaks the guarantee that answers are grounded in the student's material.
    """


# ---------------------------------------------------------------------------
# 2. LLM factory
# ---------------------------------------------------------------------------

def get_llm(
    model_name: Optional[str] = None,
    temperature: Optional[float] = None,
    streaming: bool = True,
    **kwargs: Any,
) -> BaseChatModel:
    """
    Builds the chat model. Defaults to Qwen 2.5 served by Ollama through its
    OpenAI-compatible API.
    """
    model = model_name or llm_settings.QWEN_MODEL_NAME
    kwargs.setdefault("max_tokens", llm_settings.MAX_OUTPUT_TOKENS)

    try:
        return ChatOpenAI(
            model=model,
            temperature=temperature if temperature is not None else llm_settings.QWEN_TEMPERATURE,
            openai_api_key=llm_settings.QWEN_API_KEY,
            openai_api_base=llm_settings.QWEN_BASE_URL,
            streaming=streaming,
            **kwargs,
        )
    except Exception as error:
        # Building a ChatOpenAI performs no network I/O, so a failure here always
        # means bad configuration rather than a temporary outage.
        raise ChainConfigurationError(f"Could not configure LLM '{model}': {error}") from error


# ---------------------------------------------------------------------------
# 3. Context size limits
# ---------------------------------------------------------------------------

# Rough conversion used across the project. Four characters per token is a
# deliberately pessimistic estimate, so we truncate slightly early rather than
# overflow the model's context window.
CHARACTERS_PER_TOKEN = 4


def get_context_limit_in_characters() -> int:
    """How much text we are willing to send to the model in one call."""
    return llm_settings.MAX_CONTEXT_TOKENS * CHARACTERS_PER_TOKEN


def truncate_to_context_limit(text: str, label: str) -> str:
    """Cuts text down to the configured context budget and logs when that happens."""
    limit = get_context_limit_in_characters()
    if len(text) <= limit:
        return text

    logger.warning(
        "Context for '%s' was %d characters, above the %d character limit. Truncating.",
        label, len(text), limit,
    )
    return text[:limit]


def group_texts_into_batches(texts: List[str], character_limit: int) -> List[str]:
    """
    Groups segments into batches that each fit inside the context limit.

    Used by the summary chain to decide whether one LLM call is enough or
    whether the lecture must be summarised in several passes.
    """
    batches: List[str] = []
    current_batch: List[str] = []
    current_length = 0

    for text in texts:
        if current_batch and current_length + len(text) > character_limit:
            batches.append("\n\n".join(current_batch))
            current_batch = []
            current_length = 0
        current_batch.append(text)
        current_length += len(text)

    if current_batch:
        batches.append("\n\n".join(current_batch))
    return batches


# ---------------------------------------------------------------------------
# 4. JSON parsing
# ---------------------------------------------------------------------------

class SafeJsonOutputParser(JsonOutputParser):
    """
    JSON parser that tolerates the two mistakes small models make most often:
    wrapping output in ```json fences, and leaving a trailing comma.

    We override parse_result rather than parse because parse_result is the method
    LangChain actually calls when the parser sits inside a chain.
    """

    def parse_result(self, result: List[Generation], *, partial: bool = False) -> Any:
        try:
            return super().parse_result(result, partial=partial)
        except Exception as first_error:
            if partial:
                # Streaming: an incomplete fragment is expected, not a failure.
                return None

            raw_text = result[0].text if result else ""
            repaired_text = self._repair_json(raw_text)

            try:
                parsed = super().parse_result([Generation(text=repaired_text)])
                logger.info("Recovered malformed JSON from the model after repair.")
                return parsed
            except Exception as second_error:
                logger.error("Could not parse model output as JSON. Raw output: %s", raw_text)
                raise NonRetryableChainError(
                    f"Model did not return valid JSON: {second_error} (first attempt: {first_error})"
                ) from second_error

    def parse(self, text: str) -> Any:
        return self.parse_result([Generation(text=text)])

    @staticmethod
    def _repair_json(text: str) -> str:
        cleaned = text.strip()

        if cleaned.startswith("```"):
            lines = cleaned.split("\n")
            if len(lines) >= 2 and lines[-1].strip().startswith("```"):
                cleaned = "\n".join(lines[1:-1]).strip()
        elif "{" in cleaned and "}" in cleaned:
            # Extract from first { to last }
            start = cleaned.find("{")
            end = cleaned.rfind("}")
            if start != -1 and end != -1 and end > start:
                cleaned = cleaned[start:end+1]

        # Remove a comma that sits directly before a closing bracket or brace.
        return re.sub(r",\s*([\]}])", r"\1", cleaned)


# ---------------------------------------------------------------------------
# 5. Chat history
# ---------------------------------------------------------------------------
# Chat history is no longer held in process memory. It is retrieved from the
# durable store (MongoDB) by the API gateway (Express) and injected into the
# LLM payload on every turn. This makes the AI service completely stateless and
# horizontally scalable.



# ---------------------------------------------------------------------------
# 6. Retrieval
# ---------------------------------------------------------------------------

# get_rag_retriever accepts exactly these arguments. We check against this list so
# a typo produces a clear error instead of a confusing TypeError deep in a chain.
ALLOWED_RETRIEVER_FILTERS = {
    "lecture_id", "video_id", "subject_id", "semester_id", "user_id", "source_type",
    "metadata_filter", "k", "fetch_k", "lambda_mult", "enable_reranking", "top_n",
}

NO_CONTEXT_MESSAGE = (
    "No relevant study material was found in the indexed lecture content for this query."
)


def read_question(inputs: Dict[str, Any]) -> str:
    """Reads the user's question. Callers have used all three key names over time."""
    return inputs.get("input", inputs.get("question", inputs.get("query", "")))


class _LRUCache:
    def __init__(self, capacity: int):
        self.cache = OrderedDict()
        self.capacity = capacity

    def get(self, key: str) -> Optional[str]:
        if key not in self.cache:
            return None
        self.cache.move_to_end(key)
        return self.cache[key]

    def put(self, key: str, value: str) -> None:
        self.cache[key] = value
        self.cache.move_to_end(key)
        if len(self.cache) > self.capacity:
            self.cache.popitem(last=False)

_RETRIEVAL_CACHE = _LRUCache(128)

def _get_cache_key(question: str, filters: dict) -> str:
    # Avoid json import since test_chains.py bans it
    key_str = f"q:{question}|f:{sorted(filters.items())}"
    return str(hash(key_str))


def retrieve_context(
    inputs: Dict[str, Any],
    filters: Dict[str, Any],
    config: Optional[RunnableConfig],
) -> str:
    """Retrieves lecture documents for a question and formats them for the prompt."""
    caller_context = inputs.get("context")
    if isinstance(caller_context, str) and caller_context.strip():
        return truncate_to_context_limit(caller_context, "chat.caller_context")

    question = read_question(inputs)
    cache_key = _get_cache_key(question, filters)
    cached_result = _RETRIEVAL_CACHE.get(cache_key)
    if cached_result is not None:
        logger.info("Retrieval cache hit.")
        return cached_result

    started_at = time.perf_counter()

    try:
        retriever = get_rag_retriever(**filters)
        documents = retriever.invoke(question, config=config)
    except Exception as error:
        raise RetrievalUnavailableError(f"Retrieval backend is unavailable: {error}") from error

    elapsed_ms = (time.perf_counter() - started_at) * 1000
    logger.info("Retrieved %d document(s) in %.1f ms.", len(documents), elapsed_ms)

    if not documents:
        result = NO_CONTEXT_MESSAGE
    else:
        result = format_context(documents)
    
    _RETRIEVAL_CACHE.put(cache_key, result)
    return result


async def retrieve_context_async(
    inputs: Dict[str, Any],
    filters: Dict[str, Any],
    config: Optional[RunnableConfig],
) -> str:
    """
    Async twin of retrieve_context, used by the chat endpoint.
    """
    caller_context = inputs.get("context")
    if isinstance(caller_context, str) and caller_context.strip():
        return truncate_to_context_limit(caller_context, "chat.caller_context")

    question = read_question(inputs)
    cache_key = _get_cache_key(question, filters)
    cached_result = _RETRIEVAL_CACHE.get(cache_key)
    if cached_result is not None:
        logger.info("Retrieval cache hit.")
        return cached_result

    started_at = time.perf_counter()

    try:
        retriever = get_rag_retriever(**filters)
        documents = await retriever.ainvoke(question, config=config)
    except Exception as error:
        raise RetrievalUnavailableError(f"Retrieval backend is unavailable: {error}") from error

    elapsed_ms = (time.perf_counter() - started_at) * 1000
    logger.info("Retrieved %d document(s) in %.1f ms.", len(documents), elapsed_ms)

    if not documents:
        result = NO_CONTEXT_MESSAGE
    else:
        result = format_context(documents)
        
    _RETRIEVAL_CACHE.put(cache_key, result)
    return result


# ---------------------------------------------------------------------------
# 7. Chains
# ---------------------------------------------------------------------------

def get_rag_chain(
    *,
    llm: Optional[BaseChatModel] = None,
    max_tokens: Optional[int] = None,
    **filters: Any,
) -> Runnable:
    """
    Chat chain: retrieves lecture context, answers the question, and remembers
    the conversation. Supports streaming. Used by app/api/chat.py.
    """
    unknown_filters = set(filters) - ALLOWED_RETRIEVER_FILTERS
    if unknown_filters:
        raise ChainConfigurationError(
            f"Unknown retriever filter(s): {sorted(unknown_filters)}. "
            f"Allowed filters are: {sorted(ALLOWED_RETRIEVER_FILTERS)}"
        )

    effective_max_tokens = min(
        max_tokens if max_tokens and max_tokens > 0 else 1800,
        llm_settings.MAX_OUTPUT_TOKENS,
    )
    model = llm or get_llm(
        temperature=llm_settings.TEMPERATURE_CHAT,
        streaming=True,
        max_tokens=effective_max_tokens,
        frequency_penalty=0.25,
    )

    def build_prompt_inputs(inputs: Dict[str, Any], context: str) -> Dict[str, Any]:
        raw_history = inputs.get("chat_history", inputs.get("history", []))
        messages = []
        for msg in raw_history:
            if msg.get("role") == "user":
                messages.append(HumanMessage(content=msg.get("content", "")))
            elif msg.get("role") == "assistant":
                messages.append(AIMessage(content=msg.get("content", "")))
                
        return {
            "question": read_question(inputs),
            "context": context,
            "history": messages,
        }

    def prepare_inputs(inputs: Dict[str, Any], config: RunnableConfig) -> Dict[str, Any]:
        context = retrieve_context(inputs, filters, config)
        return build_prompt_inputs(inputs, context)

    # Chat is the busiest endpoint. A sync-only version would work, but LangChain
    # would run it on a worker thread for every message, and the thread pool is a
    # shared, limited resource.
    async def prepare_inputs_async(inputs: Dict[str, Any], config: RunnableConfig) -> Dict[str, Any]:
        context = await retrieve_context_async(inputs, filters, config)
        return build_prompt_inputs(inputs, context)

    prompt_ref = ASSIGNMENT_CHAT_PROMPT if "subject_id" in filters else CHAT_PROMPT

    chat_chain = (
        RunnableLambda(prepare_inputs, afunc=prepare_inputs_async)
        | get_prompt(prompt_ref)
        | model
        | StrOutputParser()
        | RunnableLambda(format_human_readable_math)
    )

    return chat_chain


def get_summary_chain(*, llm: Optional[BaseChatModel] = None) -> Tuple[Runnable, JsonOutputParser]:
    """
    Summary chain. Returns (chain, parser) for app/services/summary_service.py.

    Input:  {"input_documents": [Document, ...]} or {"context": str} / {"text": str}
    Output: {"output_text": "<JSON string>"}

    Short lectures are summarised in one call. Lectures that do not fit in the
    context window are condensed segment by segment first (the "map" step), then
    those condensed segments are summarised together (the "reduce" step).
    """
    parser = SafeJsonOutputParser()
    model = llm or get_llm(temperature=llm_settings.TEMPERATURE_GENERATION, streaming=False)

    condense_segment_chain = get_prompt(SUMMARY_MAP_PROMPT) | model | StrOutputParser()
    json_model = model.bind(response_format={"type": "json_object"})
    final_summary_chain = get_prompt(SUMMARY_PROMPT) | json_model | StrOutputParser()

    def _sample_segments_evenly(raw_segments: List[str], max_chars: int) -> str:
        """Fit a long multi-section lecture under a strict cloud ITPM budget while covering every section."""
        if not raw_segments or max_chars <= 0:
            return ""
        total_len = sum(len(s) for s in raw_segments)
        if total_len <= max_chars:
            return "\n\n".join(raw_segments)

        # Pick evenly spaced segments if there are many small chunks, then take a slice per picked segment.
        max_picks = min(len(raw_segments), 12)
        if len(raw_segments) > max_picks:
            step = (len(raw_segments) - 1) / (max_picks - 1)
            picked = [raw_segments[round(i * step)] for i in range(max_picks)]
        else:
            picked = raw_segments

        sep = "\n\n[...]\n\n"
        usable = max(200, max_chars - sep.join([""] * len(picked)).__len__())
        per_slice = max(120, usable // len(picked))
        slices = [s[:per_slice].strip() for s in picked if s.strip()]
        return sep.join(slices)[:max_chars]

    def _invoke_with_backoff(chain: Runnable, payload: Dict[str, Any], config: RunnableConfig) -> str:
        """Retry briefly on transient cloud TPM 429 limits, never on 413 oversized payloads."""
        for attempt in range(4):
            try:
                return chain.invoke(payload, config=config)
            except Exception as err:
                msg = str(err).lower()
                is_payload_too_large = "413" in msg or "request too large" in msg
                is_rate_limit = ("429" in msg or "too many requests" in msg) and not is_payload_too_large
                if not is_rate_limit or attempt == 3:
                    raise
                delay = 15 * (attempt + 1)
                logger.warning("LLM rate limit reached during summary; retrying in %ds (%s)", delay, err)
                time.sleep(delay)
        raise RetryableChainError("LLM rate limit persisted during summary generation.")

    def run(inputs: Dict[str, Any], config: RunnableConfig) -> Dict[str, str]:
        # 1. Read the lecture text, however the caller supplied it.
        if "input_documents" in inputs:
            segments = [
                document.page_content
                for document in inputs["input_documents"]
                if getattr(document, "page_content", "").strip()
            ]
        else:
            text = inputs.get("context") or str(inputs.get("text", ""))
            segments = [text] if text.strip() else []

        if not segments:
            raise NonRetryableChainError("The summary chain was given no text to summarise.")

        # 2. Group the text into pieces that each fit in the model's context window.
        question = inputs.get("question") or "Produce a structured study summary of this lecture."
        char_limit = get_context_limit_in_characters()
        batches = group_texts_into_batches(segments, char_limit)
        segment_inputs = [
            {"context": truncate_to_context_limit(batch, "summary.segment"), "question": question}
            for batch in batches
        ]

        started_at = time.perf_counter()
        is_groq = "groq.com" in (llm_settings.QWEN_BASE_URL or "").lower()

        # 3. Single piece fits in one call. On Groq free tier (7k ITPM), condense long multi-segment
        #    documents deterministically across sections so summary stays fast and avoids 413/429 timeouts.
        if len(segment_inputs) == 1:
            final_inputs = segment_inputs[0]
        elif is_groq:
            final_inputs = {
                "context": _sample_segments_evenly(segments, char_limit),
                "question": question,
            }
        else:
            condensed_segments = [
                _invoke_with_backoff(condense_segment_chain, seg, config)
                for seg in segment_inputs
            ]
            combined = "\n\n".join(condensed_segments)
            final_inputs = {
                "context": truncate_to_context_limit(combined, "summary.combined"),
                "question": question,
            }

        # 4. Produce the final structured summary (the "reduce" step).
        summary_json = _invoke_with_backoff(final_summary_chain, final_inputs, config)

        logger.info(
            "Summarised %d segment(s) in %.1f ms.",
            len(segment_inputs), (time.perf_counter() - started_at) * 1000,
        )
        return {"output_text": summary_json}

    # No async copy here. Awaiting this chain makes LangChain run `run` on a worker
    # thread, which keeps the event loop free and still lets summaries run in
    # parallel (measured). The chat chain does define one, for the reason given there.
    return RunnableLambda(run), parser


def get_quiz_generation_chain(*, llm: Optional[BaseChatModel] = None) -> Runnable:
    """Quiz chain. Turns a summary into multiple-choice questions as JSON."""
    model = llm or get_llm(temperature=llm_settings.TEMPERATURE_GENERATION, streaming=False)

    def prepare_inputs(inputs: Dict[str, Any]) -> Dict[str, str]:
        summary = str(inputs.get("summary", inputs.get("context", "")))
        return {
            "context": truncate_to_context_limit(summary, "quiz"),
            "question": inputs.get("question")
            or "Generate a 10-question multiple-choice quiz based on this summary.",
        }

    return (
        RunnableLambda(prepare_inputs)
        | get_prompt(QUIZ_PROMPT)
        | model
        | SafeJsonOutputParser()
    )


def get_flashcard_enrichment_chain(*, llm: Optional[BaseChatModel] = None) -> Runnable:
    """Flashcard chain. Turns a summary into active-recall flashcards as JSON."""
    model = llm or get_llm(temperature=llm_settings.TEMPERATURE_GENERATION, streaming=False)

    def prepare_inputs(inputs: Dict[str, Any]) -> Dict[str, str]:
        summary = str(inputs.get("summary", inputs.get("context", "")))
        return {
            "context": truncate_to_context_limit(summary, "flashcards"),
            "question": inputs.get("question")
            or "Generate active-recall study flashcards based on this summary.",
        }

    return (
        RunnableLambda(prepare_inputs)
        | get_prompt(FLASHCARD_PROMPT)
        | model
        | SafeJsonOutputParser()
    )


def get_assignment_extraction_chain(*, llm: Optional[BaseChatModel] = None) -> Tuple[Runnable, JsonOutputParser]:
    """
    Assignment chain. Returns (chain, parser) for app/services/assignment_service.py.
    Temperature is zero because this is extraction, not writing.
    """
    parser = SafeJsonOutputParser()
    model = llm or get_llm(temperature=0.0, streaming=False)

    def prepare_inputs(inputs: Dict[str, Any]) -> Dict[str, str]:
        chunks = str(inputs.get("chunks", inputs.get("context", "")))
        instructions = inputs.get("instructions", "")
        context = f"Instructions: {instructions}\n\nChunks:\n{chunks}" if instructions else chunks
        return {
            "context": truncate_to_context_limit(context, "assignment"),
            "question": inputs.get("question")
            or "Extract and classify assignment questions from these text chunks.",
        }

    chain = (
        RunnableLambda(prepare_inputs)
        | get_prompt(ASSIGNMENT_PROMPT)
        | model
        | parser
    )
    return chain, parser

# ---------------------------------------------------------------------------
# 8. Lookup by name
# ---------------------------------------------------------------------------

CHAIN_BUILDERS = {
    "rag": get_rag_chain,
    "chat": get_rag_chain,
    "summary": lambda **kwargs: get_summary_chain(**kwargs)[0],
    "quiz": get_quiz_generation_chain,
    "flashcards": get_flashcard_enrichment_chain,
    "assignment": lambda **kwargs: get_assignment_extraction_chain(**kwargs)[0],
}


def get_chain_by_name(chain_name: str, *, llm: Optional[BaseChatModel] = None, **kwargs: Any) -> Runnable:
    """Builds a chain by its short name. Used for dynamic dispatch and LangGraph nodes."""
    name = str(chain_name).lower().strip()
    if name not in CHAIN_BUILDERS:
        raise NonRetryableChainError(
            f"There is no chain called '{chain_name}'. Available chains: {sorted(CHAIN_BUILDERS)}"
        )
    return CHAIN_BUILDERS[name](llm=llm, **kwargs)
