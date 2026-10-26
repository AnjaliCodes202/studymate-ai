import logging
import os
import threading
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple
from langchain_core.callbacks import CallbackManagerForRetrieverRun
from langchain_core.documents import Document
from langchain_core.retrievers import BaseRetriever
from langchain.retrievers.document_compressors import CrossEncoderReranker
from langchain.retrievers.document_compressors.cross_encoder import BaseCrossEncoder
from langchain_community.cross_encoders import HuggingFaceCrossEncoder
from pydantic import BaseModel, Field

from app.config.llm_settings import llm_settings
from app.langchain.retriever import get_retriever

logger = logging.getLogger(__name__)

# Thread-safe lazy singleton lock matching embeddings.py and vectorstore.py
_reranker_lock = threading.Lock()
_reranker_model: Optional[HuggingFaceCrossEncoder] = None


class _BatchingCrossEncoderWrapper(BaseCrossEncoder, BaseModel):
    """
    Lightweight, per-request wrapper around the immutable HuggingFaceCrossEncoder singleton.
    Passes effective_batch_size directly to client.predict() during scoring without
    mutating any state on the shared singleton model.
    """

    model: Any = Field(...)
    batch_size: int = 32

    class Config:
        arbitrary_types_allowed = True

    def score(self, text_pairs: Sequence[Tuple[str, str]]) -> List[float]:
        # Call client.predict with explicit batch_size parameter (thread-safe, immutable)
        scores = self.model.client.predict(text_pairs, batch_size=self.batch_size)
        if hasattr(scores, "shape") and len(scores.shape) > 1:
            scores = [x[1] for x in scores]
        return scores



def _log_rerank_metrics(
    query: str,
    retrieved_count: int,
    reranked_count: int,
    rerank_latency_ms: float,
    model_name: str,
    fallback_activated: bool,
    total_pipeline_latency_ms: float,
) -> None:
    """Logs one line of retrieval metrics (technical debt DEP-8).

    THESE VALUES USED TO BE COMPUTED AND THEN THROWN AWAY.
    They were passed only as `extra={...}`, which attaches them to the LogRecord
    as attributes. `app/main.py` configures logging with `logging.basicConfig`,
    whose default format is `%(levelname)s:%(name)s:%(message)s` -- it renders
    the message and nothing else. Every field was dropped by the formatter, so
    the emitted line was literally:

        INFO:app.langchain.reranker:RAG Retrieval Pipeline Completed

    The register recorded this as "metrics emitted for a collector that does not
    exist", with the note that the instrumentation was already done. It was not:
    a collector attached to this stream would have received no measurements at
    all, because none were ever written.

    The fields are now part of the MESSAGE, as `key=value` pairs, so they
    survive any formatter and can be read straight out of `docker compose logs`
    with grep or awk. That is deliberately all this does. There is no metrics
    endpoint, no Prometheus and no Grafana in this project, and adding an
    observability stack to close a Priority 4 item would be the wrong trade --
    monitoring is explicitly deferred, see `07-deployment.md`.

    `extra=` is kept as well, and is not redundant: it costs nothing, and if a
    structured handler is ever configured the same values are already there as
    record attributes for it to pick up.
    """
    fields = {
        "query_length": len(query),
        "retrieved_documents": retrieved_count,
        "reranked_documents": reranked_count,
        "rerank_latency_ms": round(rerank_latency_ms, 2),
        "model_name": model_name,
        "fallback_activated": fallback_activated,
        "total_pipeline_latency_ms": round(total_pipeline_latency_ms, 2),
    }

    logger.info(
        "RAG Retrieval Pipeline Completed %s",
        " ".join(f"{key}={value}" for key, value in fields.items()),
        extra=fields,
    )


def _load_cross_encoder_model() -> HuggingFaceCrossEncoder:
    """
    Private helper to initialize the HuggingFace CrossEncoder model singleton.
    Sets default thread limits to prevent Windows virtual memory commit exhaustion.
    Returns ONLY the loaded model without request-specific state.
    """
    # Prevent PyTorch OpenMP/MKL excessive thread allocations (Windows OS error 1455)
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    os.environ.setdefault("MKL_NUM_THREADS", "1")

    model_name = llm_settings.RERANKER_MODEL
    device = llm_settings.RERANKER_DEVICE

    logger.info(f"Initializing HuggingFaceCrossEncoder ({model_name}) on device={device}...")
    hf_model = HuggingFaceCrossEncoder(
        model_name=model_name,
        model_kwargs={"device": device},
    )
    logger.info("CrossEncoder loaded successfully.")
    return hf_model


class _FallbackCompressionRetriever(BaseRetriever):
    """
    Private StudyMate wrapper over any BaseRetriever that provides CrossEncoder
    reranking with transparent, graceful fallback to base retrieval results upon
    any model loading, OOM, or inference failure.
    Uses lightweight per-request wrappers over an immutable singleton model.
    """

    base_retriever: BaseRetriever
    top_n: int = 5
    max_docs_to_rerank: int = 15
    batch_size: int = 32

    # Extension Point: Hybrid Retrieval (e.g., BM25 keyword fusion weight)
    # Extension Point: Metadata Boosting (e.g., recency / lecture importance score)
    # Extension Point: Semantic Filters (e.g., minimum cross-encoder relevance threshold)

    def _get_relevant_documents(
        self,
        query: str,
        *,
        run_manager: Optional[CallbackManagerForRetrieverRun] = None,
    ) -> List[Document]:
        t0 = time.time()

        # 1. Base MMR Retrieval
        # Extension Point: Query Expansion / Multi-query rewrite hook before base retrieval
        candidates = self.base_retriever.invoke(
            query,
            config={"callbacks": run_manager.get_child() if run_manager else None},
        )
        retrieved_count = len(candidates)
        if not candidates:
            _log_rerank_metrics(
                query=query,
                retrieved_count=0,
                reranked_count=0,
                rerank_latency_ms=0.0,
                model_name=llm_settings.RERANKER_MODEL,
                fallback_activated=False,
                total_pipeline_latency_ms=(time.time() - t0) * 1000.0,
            )
            return []

        # Cap candidate pool to MAX_DOCUMENTS_TO_RERANK
        candidates_to_rerank = candidates[: self.max_docs_to_rerank]
        doc_count = len(candidates_to_rerank)

        # 2. Rerank with Transparent Graceful Fallback
        t_rerank_start = time.time()
        fallback_activated = False
        final_docs = []

        try:
            shared_model = get_reranker()

            # Dynamic Batching: effective_batch_size = min(document_count, configured_batch_size)
            effective_batch_size = min(doc_count, self.batch_size)

            # Create lightweight per-request wrappers without mutating the shared singleton
            batching_wrapper = _BatchingCrossEncoderWrapper(
                model=shared_model,
                batch_size=effective_batch_size,
            )
            request_compressor = CrossEncoderReranker(
                model=batching_wrapper,
                top_n=self.top_n,
            )

            final_docs = request_compressor.compress_documents(
                documents=candidates_to_rerank,
                query=query,
            )
        except Exception as e:
            logger.warning(
                "Reranking failed (%s); activating transparent fallback to base retriever results.",
                str(e),
                extra={"fallback_activated": True},
            )
            fallback_activated = True
            final_docs = candidates_to_rerank[: self.top_n]

        rerank_latency_ms = (time.time() - t_rerank_start) * 1000.0
        total_latency_ms = (time.time() - t0) * 1000.0

        # Extension Point: Telemetry hook (e.g., OpenTelemetry / LangSmith span recording)
        _log_rerank_metrics(
            query=query,
            retrieved_count=retrieved_count,
            reranked_count=len(final_docs),
            rerank_latency_ms=rerank_latency_ms,
            model_name=llm_settings.RERANKER_MODEL,
            fallback_activated=fallback_activated,
            total_pipeline_latency_ms=total_latency_ms,
        )

        return final_docs


def _wrap_with_fallback(
    base_retriever: BaseRetriever,
    top_n: Optional[int] = None,
    max_docs_to_rerank: Optional[int] = None,
    batch_size: Optional[int] = None,
) -> BaseRetriever:
    """
    Private helper to encapsulate a base retriever inside the fallback-protected
    compression reranker wrapper.
    """
    t_n = top_n if top_n is not None else int(llm_settings.RERANK_TOP_N)
    max_docs = (
        max_docs_to_rerank
        if max_docs_to_rerank is not None
        else int(llm_settings.MAX_DOCUMENTS_TO_RERANK)
    )
    b_size = batch_size if batch_size is not None else int(llm_settings.RERANKER_BATCH_SIZE)

    return _FallbackCompressionRetriever(
        base_retriever=base_retriever,
        top_n=t_n,
        max_docs_to_rerank=max_docs,
        batch_size=b_size,
    )


def get_reranker() -> HuggingFaceCrossEncoder:
    """
    Public accessor for the singleton HuggingFaceCrossEncoder model.
    Thread-safe lazy initialization matching embeddings.py and vectorstore.py.
    Returns an immutable singleton model that stores NO request-specific state.
    """
    global _reranker_model
    if _reranker_model is None:
        with _reranker_lock:
            if _reranker_model is None:
                _reranker_model = _load_cross_encoder_model()
    return _reranker_model


def get_rag_retriever(
    lecture_id: Optional[str] = None,
    video_id: Optional[str] = None,
    subject_id: Optional[str] = None,
    semester_id: Optional[str] = None,
    user_id: Optional[str] = None,
    source_type: Optional[str] = None,
    metadata_filter: Optional[Dict[str, Any]] = None,
    k: Optional[int] = None,
    fetch_k: Optional[int] = None,
    lambda_mult: Optional[float] = None,
    enable_reranking: Optional[bool] = None,
    top_n: Optional[int] = None,
) -> BaseRetriever:
    """
    StudyMate-specific public abstraction for production RAG retrieval.
    Completely encapsulates base MMR retrieval and CrossEncoder reranking.
    Callers never depend on LangChain compression implementation details or need
    to check whether reranking is enabled.

    Args:
        lecture_id: Canonical lecture ID filter.
        video_id: Canonical video ID filter, scoping retrieval to one video's transcript.
        subject_id: Canonical subject ID filter.
        semester_id: Canonical semester ID filter.
        user_id: Canonical user ID filter.
        source_type: Canonical source type filter (e.g., 'pdf', 'video').
        metadata_filter: Optional dictionary of generic metadata filters.
        k: Number of base MMR documents to retrieve.
        fetch_k: Candidate pool size for base MMR deduplication.
        lambda_mult: MMR relevance/diversity trade-off parameter.
        enable_reranking: Override whether reranking is active (defaults to LLMSettings.ENABLE_RERANKING).
        top_n: Number of top reranked documents to return (defaults to LLMSettings.RERANK_TOP_N).

    Returns:
        BaseRetriever configured for the StudyMate RAG pipeline.
    """
    base_retriever = get_retriever(
        lecture_id=lecture_id,
        video_id=video_id,
        subject_id=subject_id,
        semester_id=semester_id,
        user_id=user_id,
        source_type=source_type,
        metadata_filter=metadata_filter,
        k=k,
        fetch_k=fetch_k,
        lambda_mult=lambda_mult,
    )

    should_rerank = (
        enable_reranking
        if enable_reranking is not None
        else bool(llm_settings.ENABLE_RERANKING)
    )

    if not should_rerank:
        logger.debug("Reranking disabled; returning base MMR retriever.")
        return base_retriever

    logger.debug("Reranking enabled; wrapping with transparent fallback reranker.")
    return _wrap_with_fallback(
        base_retriever=base_retriever,
        top_n=top_n,
    )
