import logging
from typing import Any, Dict, Optional
from qdrant_client.http import models
from langchain_core.vectorstores import VectorStoreRetriever

from app.config.llm_settings import llm_settings
from app.langchain.vectorstore import get_vectorstore

logger = logging.getLogger(__name__)


def _build_field_condition(canonical_key: str, legacy_key: Optional[str], value: Any) -> models.Filter:
    """
    Private helper to generate a Qdrant filter condition for a metadata attribute.
    Enforces the canonical snake_case schema while isolating legacy camelCase backward compatibility
    inside an OR (should) condition.
    """
    cond_canonical = models.FieldCondition(
        key=f"metadata.{canonical_key}",
        match=models.MatchValue(value=value),
    )
    if legacy_key:
        cond_legacy = models.FieldCondition(
            key=f"metadata.{legacy_key}",
            match=models.MatchValue(value=value),
        )
        return models.Filter(should=[cond_canonical, cond_legacy])
    return models.Filter(must=[cond_canonical])


def _build_qdrant_filter(
    lecture_id: Optional[str] = None,
    video_id: Optional[str] = None,
    subject_id: Optional[str] = None,
    semester_id: Optional[str] = None,
    user_id: Optional[str] = None,
    source_type: Optional[str] = None,
    metadata_filter: Optional[Dict[str, Any]] = None,
) -> Optional[models.Filter]:
    """
    Private helper to construct Qdrant metadata filters.
    Translates canonical metadata fields and generic filter dictionaries into
    nested Qdrant FieldCondition / Filter objects.
    
    The rest of retriever.py never constructs Qdrant filters directly.
    """
    must_conditions = []

    if video_id is not None:
        must_conditions.append(_build_field_condition("video_id", "videoId", video_id))
    elif lecture_id is not None:
        # AI-1: Only query lecture_id if video_id is absent. Video chunks no longer carry lecture_id.
        must_conditions.append(_build_field_condition("lecture_id", "lectureId", lecture_id))
    if subject_id is not None:
        must_conditions.append(_build_field_condition("subject_id", "subjectId", subject_id))
    if semester_id is not None:
        must_conditions.append(_build_field_condition("semester_id", "semesterId", semester_id))
    if user_id is not None:
        must_conditions.append(_build_field_condition("user_id", "userId", user_id))
    if source_type is not None:
        must_conditions.append(_build_field_condition("source_type", None, source_type))

    if metadata_filter:
        for key, val in metadata_filter.items():
            field_path = key if key.startswith("metadata.") else f"metadata.{key}"
            must_conditions.append(
                models.FieldCondition(
                    key=field_path,
                    match=models.MatchValue(value=val),
                )
            )

    if not must_conditions:
        return None

    return models.Filter(must=must_conditions)


def _build_search_kwargs(
    k: Optional[int] = None,
    fetch_k: Optional[int] = None,
    lambda_mult: Optional[float] = None,
    qdrant_filter: Optional[models.Filter] = None,
) -> Dict[str, Any]:
    """
    Private helper to assemble and validate search parameters for MMR retrieval.
    Reads defaults from LLMSettings and ensures fetch_k >= max(20, k * 3).
    """
    top_k = k if k is not None else int(llm_settings.RETRIEVAL_TOP_K)
    f_k = fetch_k if fetch_k is not None else int(llm_settings.RETRIEVAL_FETCH_K)
    l_mult = lambda_mult if lambda_mult is not None else float(llm_settings.RETRIEVAL_LAMBDA_MULT)

    # Validate parameters
    if top_k <= 0:
        raise ValueError(f"Retrieval k (top_k) must be positive, got {top_k}")
    if f_k <= 0:
        raise ValueError(f"Retrieval fetch_k must be positive, got {f_k}")
    if not (0.0 <= l_mult <= 1.0):
        raise ValueError(f"Retrieval lambda_mult must be between 0.0 and 1.0, got {l_mult}")

    # Enforce safe fetch_k pool size for MMR diversity calculation
    min_fetch_k = max(20, top_k * 3)
    if f_k < min_fetch_k:
        f_k = min_fetch_k

    search_kwargs = {
        "k": top_k,
        "fetch_k": f_k,
        "lambda_mult": l_mult,
    }
    if qdrant_filter is not None:
        search_kwargs["filter"] = qdrant_filter

    return search_kwargs


def get_retriever(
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
) -> VectorStoreRetriever:
    """
    Public API factory method to obtain a configured LangChain retriever.

    Reuses the singleton QdrantVectorStore from Phase 2 and wraps it in a new
    VectorStoreRetriever on demand.

    Args:
        lecture_id: Canonical lecture ID filter.
        video_id: Canonical video ID filter. Video transcript chunks also carry
            lecture_id set to the video's id, so either scopes them; this one says
            what is meant and cannot collide with a real lecture.
        subject_id: Canonical subject ID filter.
        semester_id: Canonical semester ID filter.
        user_id: Canonical user ID filter.
        source_type: Canonical source type filter (e.g., 'pdf', 'video').
        metadata_filter: Optional generic dictionary of metadata field conditions.
        k: Number of documents to return (defaults to RETRIEVAL_TOP_K).
        fetch_k: Number of documents to fetch before MMR deduplication (defaults to RETRIEVAL_FETCH_K).
        lambda_mult: MMR diversity trade-off (defaults to RETRIEVAL_LAMBDA_MULT).

    Returns:
        VectorStoreRetriever configured for MMR search.
    """
    vectorstore = get_vectorstore()
    qdrant_filter = _build_qdrant_filter(
        lecture_id=lecture_id,
        video_id=video_id,
        subject_id=subject_id,
        semester_id=semester_id,
        user_id=user_id,
        source_type=source_type,
        metadata_filter=metadata_filter,
    )
    search_kwargs = _build_search_kwargs(
        k=k,
        fetch_k=fetch_k,
        lambda_mult=lambda_mult,
        qdrant_filter=qdrant_filter,
    )
    base_retriever = vectorstore.as_retriever(
        search_type="mmr",
        search_kwargs=search_kwargs,
    )

    return base_retriever
