"""
StudyMate AI Document Ingestion & Vectorization Pipeline (Phase 6)

Production-grade ingestion layer implementing:
- Loader abstraction & normalization (PDF, PPTX, TXT, DOCX, Video Transcripts)
- Adaptive chunking (Recursive paragraphs, Slide-boundary, Time-window grouping)
- Canonical snake_case metadata schema & SHA-256 checksumming
- Deterministic UUIDv5 point IDs for idempotent upserts
- Duplicate detection & Purge-and-Replace (overwrite mode)
- Batch embeddings & Qdrant upserting with atomic rollback
- Differentiated retryable vs. non-retryable exception handling
- Structured observability & BullMQ-compatible progress callbacks
"""

import hashlib
import logging
import re
import time
import uuid
from abc import ABC, abstractmethod
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

from pydantic import BaseModel
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter
from qdrant_client.http import models

from app.config.llm_settings import llm_settings
from app.langchain.vectorstore import get_qdrant_client, get_vectorstore

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# 1. Custom Exception Hierarchy (Retryable vs. Non-Retryable)
# ---------------------------------------------------------------------------

class IngestionError(Exception):
    """Base class for all StudyMate document ingestion pipeline errors."""
    pass


class RetryableIngestionError(IngestionError):
    """
    Raised for transient, recoverable errors (e.g., Qdrant network timeouts,
    temporary service unavailability). BullMQ worker SHOULD retry these jobs.
    """
    pass


class NonRetryableIngestionError(IngestionError):
    """
    Raised for permanent errors (e.g., malformed input, invalid metadata,
    unsupported document formats, schema validation failures). BullMQ SHOULD NOT retry.
    """
    pass


# ---------------------------------------------------------------------------
# 2. IngestionStats & IngestionSession Data Models
# ---------------------------------------------------------------------------

class IngestionStats(BaseModel):
    """Encapsulates execution metrics and observability statistics for an ingestion job."""
    raw_character_count: int = 0
    cleaned_character_count: int = 0
    total_chunks: int = 0
    embedded_chunks: int = 0
    upserted_chunks: int = 0
    duplicates_skipped: int = 0
    embedding_latency_ms: float = 0.0
    qdrant_upsert_latency_ms: float = 0.0
    total_ingestion_latency_ms: float = 0.0
    status: str = "pending"


class IngestionSession:
    """
    Encapsulates execution context, user/lecture metadata, overwrite flags,
    observability statistics, and BullMQ-compatible progress reporting.
    """
    def __init__(
        self,
        lecture_id: str = "unknown_lecture",
        subject_id: str = "general",
        source_type: str = "pdf",
        upload_id: Optional[str] = None,
        user_id: Optional[str] = None,
        overwrite: bool = False,
        progress_callback: Optional[Callable[[int, str], None]] = None,
        custom_logger: Optional[logging.Logger] = None,
    ):
        self.lecture_id = str(lecture_id)
        self.subject_id = str(subject_id)
        self.source_type = str(source_type).lower()
        self.upload_id = str(upload_id or uuid.uuid4())
        self.user_id = str(user_id) if user_id else None
        self.overwrite = bool(overwrite)
        self.progress_callback = progress_callback
        self.logger = custom_logger or logger
        self.stats = IngestionStats()

    def report_progress(self, percent: int, message: str) -> None:
        """Emits progress events to both logs and optional BullMQ job callbacks."""
        self.logger.info("Ingestion Progress [%d%%]: %s (lecture_id=%s)", percent, message, self.lecture_id)
        if self.progress_callback:
            try:
                self.progress_callback(percent, message)
            except Exception as e:
                self.logger.warning("Progress callback failed: %s", e)

    def to_log_dict(self) -> Dict[str, Any]:
        """Returns structured dictionary for JSON logging and observability."""
        return {
            "upload_id": self.upload_id,
            "lecture_id": self.lecture_id,
            "subject_id": self.subject_id,
            "source_type": self.source_type,
            "user_id": self.user_id,
            "overwrite": self.overwrite,
            "stats": self.stats.model_dump(),
        }


# ---------------------------------------------------------------------------
# 3. Loader Abstraction Layer
# ---------------------------------------------------------------------------

class BaseDocumentLoader(ABC):
    """Abstract base class for normalizing input sources into LangChain Documents."""
    @abstractmethod
    def load(self) -> Sequence[Document]:
        """Loads and normalizes documents."""
        pass


class DocumentListLoader(BaseDocumentLoader):
    """Loader wrapping an existing sequence of LangChain Document objects."""
    def __init__(self, documents: Sequence[Document]):
        if not documents:
            raise NonRetryableIngestionError("DocumentListLoader received empty documents list.")
        self.documents = documents

    def load(self) -> Sequence[Document]:
        return self.documents


class TranscriptLoader(BaseDocumentLoader):
    """
    Loader wrapping Whisper transcript segment dictionaries:
    [{"start": float, "end": float, "text": str}, ...]
    """
    def __init__(self, transcript: Sequence[dict], default_metadata: Optional[dict] = None):
        if not transcript:
            raise NonRetryableIngestionError("TranscriptLoader received empty transcript list.")
        self.transcript = transcript
        self.default_metadata = default_metadata or {}

    def load(self) -> Sequence[Document]:
        docs = []
        for idx, seg in enumerate(self.transcript):
            text = str(seg.get("text", "")).strip()
            if not text:
                continue
            meta = dict(self.default_metadata)
            meta["start_timestamp"] = float(seg.get("start", 0.0))
            meta["end_timestamp"] = float(seg.get("end", 0.0))
            meta["segment_index"] = idx
            meta.setdefault("source_type", "video")
            docs.append(Document(page_content=text, metadata=meta))
        if not docs:
            raise NonRetryableIngestionError("No valid non-empty transcript segments found.")
        return docs


# ---------------------------------------------------------------------------
# 4. Text Cleaning & Normalization Module
# ---------------------------------------------------------------------------

def clean_text(raw_text: str) -> str:
    """
    Cleans raw document text:
    - Normalizes horizontal whitespace (spaces, tabs)
    - Collapses 3+ consecutive newlines into 2 newlines (paragraph break)
    - Removes empty or whitespace-only lines
    """
    if not raw_text:
        return ""
    # Normalize spaces/tabs
    cleaned = re.sub(r"[ \t]+", " ", raw_text)
    # Collapse 3+ newlines to 2
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    # Trim individual lines and preserve paragraphs
    lines = [line.strip() for line in cleaned.split("\n")]
    return "\n".join(lines).strip()


def _clean_documents(docs: Sequence[Document], session: IngestionSession) -> List[Document]:
    """Applies text cleaning across all documents and updates session character stats."""
    cleaned_docs = []
    raw_chars = 0
    clean_chars = 0

    for doc in docs:
        raw_content = doc.page_content or ""
        raw_chars += len(raw_content)
        cleaned_content = clean_text(raw_content)
        if not cleaned_content:
            continue
        clean_chars += len(cleaned_content)
        cleaned_docs.append(Document(page_content=cleaned_content, metadata=dict(doc.metadata or {})))

    session.stats.raw_character_count = raw_chars
    session.stats.cleaned_character_count = clean_chars
    if not cleaned_docs:
        raise NonRetryableIngestionError("All document content was empty after text cleaning.")
    return cleaned_docs


# ---------------------------------------------------------------------------
# 5. Adaptive Chunking Strategy
# ---------------------------------------------------------------------------

def _adaptive_chunk_documents(docs: Sequence[Document], session: IngestionSession) -> List[Document]:
    """
    Applies adaptive chunking tailored to the document source type:
    - PPTX / Slides: Slide-boundary preserving chunking
    - Video / Transcript: Time-window grouping (30-60s coherent blocks)
    - PDF / DOCX / TXT: RecursiveCharacterTextSplitter
    """
    source_type = session.source_type

    # A. Slide-boundary chunking for PPTX / Slides
    if source_type in ("ppt", "pptx", "slides") or any("slide_number" in d.metadata for d in docs):
        chunks: List[Document] = []
        for doc in docs:
            content = doc.page_content
            # Keep individual slide if under 1200 chars
            if len(content) <= 1200:
                chunks.append(Document(page_content=content, metadata=dict(doc.metadata)))
            else:
                splitter = RecursiveCharacterTextSplitter(
                    chunk_size=llm_settings.SLIDE_CHUNK_SIZE,
                    chunk_overlap=llm_settings.SLIDE_CHUNK_OVERLAP,
                    separators=["\n\n", "\n", ". ", " ", ""],
                )
                sub_docs = splitter.split_documents([doc])
                chunks.extend(sub_docs)
        return chunks

    # B. Time-window grouping for Video Transcripts
    if source_type in ("video", "transcript") or any("start_timestamp" in d.metadata for d in docs):
        target_chars = llm_settings.TRANSCRIPT_CHUNK_SIZE
        overlap_chars = llm_settings.TRANSCRIPT_CHUNK_OVERLAP
        minimum_chars = llm_settings.TRANSCRIPT_MIN_CHUNK_SIZE

        # 1. Group adjacent segments into windows of roughly target_chars, keeping
        #    the start time of the first segment and the end time of the last.
        groups: List[Dict[str, Any]] = []
        current_group: Optional[Dict[str, Any]] = None

        for doc in docs:
            if current_group is None:
                current_group = {"meta": dict(doc.metadata), "texts": [], "chars": 0}
                current_group["meta"]["start_timestamp"] = doc.metadata.get("start_timestamp", 0.0)

            current_group["texts"].append(doc.page_content)
            current_group["chars"] += len(doc.page_content)
            current_group["meta"]["end_timestamp"] = doc.metadata.get(
                "end_timestamp", current_group["meta"].get("start_timestamp", 0.0)
            )

            if current_group["chars"] >= target_chars:
                groups.append(current_group)
                current_group = None

        if current_group is not None:
            groups.append(current_group)

        # 2. A very short trailing group says little on its own and would produce a
        #    near-meaningless vector, so fold it back into the group before it.
        if len(groups) > 1 and groups[-1]["chars"] < minimum_chars:
            tail_group = groups.pop()
            groups[-1]["texts"].extend(tail_group["texts"])
            groups[-1]["chars"] += tail_group["chars"]
            groups[-1]["meta"]["end_timestamp"] = tail_group["meta"]["end_timestamp"]

        # 3. Build the chunks, repeating the tail of the previous chunk so a sentence
        #    spoken across a boundary still appears whole in one of them. Timestamps
        #    stay those of the chunk's own segments, so video seeking remains exact.
        chunks = []
        previous_text = ""
        for group in groups:
            text = " ".join(group["texts"])
            if previous_text and overlap_chars:
                text = previous_text[-overlap_chars:] + " " + text
            chunks.append(Document(page_content=text, metadata=dict(group["meta"])))
            previous_text = text

        return chunks

    # C. Default Recursive Character Splitting for PDF / DOCX / TXT
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=llm_settings.DOCUMENT_CHUNK_SIZE,
        chunk_overlap=llm_settings.DOCUMENT_CHUNK_OVERLAP,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    return splitter.split_documents(docs)


# ---------------------------------------------------------------------------
# 6. Metadata Normalizer & Deterministic UUIDv5 Point ID Generation
# ---------------------------------------------------------------------------

def _normalize_and_enrich_metadata(
    chunks: Sequence[Document],
    session: IngestionSession,
) -> List[Tuple[Document, str]]:
    """
    Enforces canonical snake_case metadata schema on every chunk, calculates SHA-256
    content checksums, and generates deterministic UUIDv5 point IDs.
    Returns list of (Document, point_id) tuples.
    """
    total = len(chunks)
    enriched_pairs: List[Tuple[Document, str]] = []

    for idx, doc in enumerate(chunks):
        raw_meta = doc.metadata or {}
        content = doc.page_content.strip()
        checksum = hashlib.sha256(content.encode("utf-8")).hexdigest()

        # The chunk's own metadata wins over the session default, so a caller can
        # supply user_id per document even when the session was built without one.
        resolved_user_id = raw_meta.get("user_id", session.user_id)

        canonical_meta = {
            "subject_id": str(raw_meta.get("subject_id", raw_meta.get("subjectId", session.subject_id))),
            "source_type": str(raw_meta.get("source_type", session.source_type)).lower(),
            "page_number": raw_meta.get("page_number", raw_meta.get("page", None)),
            "slide_number": raw_meta.get("slide_number", raw_meta.get("slide", None)),
            "start_timestamp": raw_meta.get("start_timestamp", raw_meta.get("start", None)),
            "end_timestamp": raw_meta.get("end_timestamp", raw_meta.get("end", None)),
            "upload_id": str(raw_meta.get("upload_id", session.upload_id)),
            "user_id": str(resolved_user_id) if resolved_user_id else None,
            "checksum": checksum,
            "chunk_index": idx,
            "total_chunks": total,
        }

        # AI-1: Video transcripts should not carry a lecture_id.
        is_video = canonical_meta["source_type"] == "video"
        if not is_video:
            canonical_meta["lecture_id"] = str(raw_meta.get("lecture_id", raw_meta.get("lectureId", session.lecture_id)))

        # Video-only identifiers. Added only when present so PDF chunk payloads stay
        # exactly as they were.
        for video_key in ("video_id", "document_type", "content_type"):
            if raw_meta.get(video_key) is not None:
                canonical_meta[video_key] = str(raw_meta[video_key])

        # Deterministic UUIDv5 based on canonical composite key
        parent_id = canonical_meta.get("video_id") if is_video else canonical_meta.get("lecture_id", session.lecture_id)
        canonical_key = f"{parent_id}:{canonical_meta['source_type']}:{idx}:{checksum}"
        point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, canonical_key))

        canonical_meta["_point_id"] = point_id
        enriched_doc = Document(page_content=content, metadata=canonical_meta)
        enriched_pairs.append((enriched_doc, point_id))

    session.stats.total_chunks = total
    return enriched_pairs


# ---------------------------------------------------------------------------
# 7. Duplicate Detection & Purge-and-Replace (Overwrite Mode)
# ---------------------------------------------------------------------------

def _handle_duplicates_and_purge(
    pairs: Sequence[Tuple[Document, str]],
    session: IngestionSession,
) -> List[Tuple[Document, str]]:
    """
    Handles overwrite and deduplication logic:
    - Overwrite Mode (True): Purges existing points in Qdrant matching lecture_id + source_type
    - Deduplication Mode (False): Queries Qdrant to skip already existing point IDs
    """
    client = get_qdrant_client()
    collection_name = llm_settings.QDRANT_COLLECTION

    # Ensure collection exists before querying/deleting
    if not client.collection_exists(collection_name=collection_name):
        return list(pairs)

    if session.overwrite:
        # Purge-and-Replace: Delete all existing vectors for this lecture_id + source_type
        session.logger.info(
            "Overwrite=True: Purging existing vectors for lecture_id='%s', source_type='%s'",
            session.lecture_id,
            session.source_type,
        )
        try:
            # 1. Purge legacy chunks (or document chunks) that use lecture_id
            client.delete(
                collection_name=collection_name,
                points_selector=models.FilterSelector(
                    filter=models.Filter(
                        must=[
                            models.FieldCondition(
                                key="metadata.lecture_id",
                                match=models.MatchValue(value=session.lecture_id),
                            ),
                            models.FieldCondition(
                                key="metadata.source_type",
                                match=models.MatchValue(value=session.source_type),
                            ),
                        ]
                    )
                ),
            )
            
            # 2. AI-1: Purge new video chunks that use video_id instead of lecture_id
            if session.source_type == "video":
                client.delete(
                    collection_name=collection_name,
                    points_selector=models.FilterSelector(
                        filter=models.Filter(
                            must=[
                                models.FieldCondition(
                                    key="metadata.video_id",
                                    match=models.MatchValue(value=session.lecture_id),
                                ),
                                models.FieldCondition(
                                    key="metadata.source_type",
                                    match=models.MatchValue(value=session.source_type),
                                ),
                            ]
                        )
                    ),
                )
        except Exception as e:
            session.logger.warning("Purge-and-Replace filter delete encountered warning: %s", e)
        return list(pairs)

    if not pairs:
        return []

    # Overwrite=False: Check existing point IDs in Qdrant
    point_ids = [p_id for _, p_id in pairs]
    existing_ids: Set[str] = set()

    try:
        # Qdrant client.retrieve returns matching records
        retrieved = client.retrieve(
            collection_name=collection_name,
            ids=point_ids,
            with_payload=False,
            with_vectors=False,
        )
        existing_ids = {str(rec.id) for rec in retrieved}
    except Exception as e:
        session.logger.warning("Duplicate check retrieve query failed (%s); proceeding with upsert.", e)
        return list(pairs)

    non_duplicates = []
    skipped = 0
    for doc, p_id in pairs:
        if p_id in existing_ids:
            skipped += 1
        else:
            non_duplicates.append((doc, p_id))

    session.stats.duplicates_skipped = skipped
    if skipped > 0:
        session.logger.info("Duplicate detection: Skipped %d existing chunks in Qdrant.", skipped)
    return non_duplicates


# ---------------------------------------------------------------------------
# 8. Batch Embeddings & Qdrant Upserts with Atomic Rollback
# ---------------------------------------------------------------------------

def _batch_embed_and_upsert(
    pairs: Sequence[Tuple[Document, str]],
    session: IngestionSession,
    batch_size: int = 64,
) -> None:
    """
    Executes batch embedding and upserting into Qdrant VectorStore.
    If any error occurs during batch processing, performs an atomic rollback
    by deleting all point IDs that were inserted in prior batches.
    """
    if not pairs:
        session.logger.info("No new chunks to upsert (all skipped or empty).")
        session.stats.status = "completed"
        return

    vectorstore = get_vectorstore()
    client = get_qdrant_client()
    collection_name = llm_settings.QDRANT_COLLECTION

    inserted_point_ids: List[str] = []
    total_to_insert = len(pairs)
    start_time = time.time()

    try:
        for idx in range(0, total_to_insert, batch_size):
            batch_pairs = pairs[idx : idx + batch_size]
            batch_docs = [doc for doc, _ in batch_pairs]
            batch_ids = [p_id for _, p_id in batch_pairs]

            batch_start = time.time()
            # QdrantVectorStore.add_documents generates embeddings and upserts points
            vectorstore.add_documents(documents=batch_docs, ids=batch_ids)
            batch_elapsed = (time.time() - batch_start) * 1000.0

            inserted_point_ids.extend(batch_ids)
            session.stats.embedded_chunks += len(batch_docs)
            session.stats.upserted_chunks += len(batch_docs)
            session.stats.qdrant_upsert_latency_ms += batch_elapsed

            percent = min(95, int(60 + (len(inserted_point_ids) / total_to_insert) * 35))
            session.report_progress(
                percent,
                f"Upserted batch {idx // batch_size + 1} ({len(inserted_point_ids)}/{total_to_insert} chunks)",
            )

        session.stats.total_ingestion_latency_ms = (time.time() - start_time) * 1000.0
        session.stats.status = "success"
        session.logger.info(
            "Batch upsert completed successfully. Indexed %d chunks in %.2f ms.",
            len(inserted_point_ids),
            session.stats.total_ingestion_latency_ms,
        )

    except Exception as e:
        session.logger.error("Ingestion batch failed: %s. Initiating atomic rollback...", e)
        session.stats.status = "failed"
        if inserted_point_ids:
            try:
                client.delete(
                    collection_name=collection_name,
                    points_selector=models.PointIdsList(points=inserted_point_ids),
                )
                session.logger.info("Atomic rollback: Successfully deleted %d partial points.", len(inserted_point_ids))
            except Exception as rollback_err:
                session.logger.error("Atomic rollback failed to delete partial points: %s", rollback_err)

        err_str = str(e).lower()
        if any(term in err_str for term in ("timeout", "connection", "503", "502", "reset", "refused")):
            raise RetryableIngestionError(f"Transient Qdrant/network failure during batch upsert: {e}") from e
        raise NonRetryableIngestionError(f"Permanent ingestion error during batch upsert: {e}") from e


# ---------------------------------------------------------------------------
# 9. Pipeline Orchestrator & Canonical Public APIs
# ---------------------------------------------------------------------------

def _run_ingestion_pipeline(
    loader: BaseDocumentLoader,
    session: IngestionSession,
) -> List[Document]:
    """
    Orchestrates the end-to-end ingestion pipeline:
    Loader -> Cleaner -> Adaptive Chunker -> Metadata Normalizer -> Embedding -> Batch Upsert
    """
    start_time = time.time()
    session.report_progress(0, "Starting document ingestion pipeline")

    # 1. Loader
    raw_docs = loader.load()
    session.report_progress(15, f"Loaded {len(raw_docs)} raw document sections")

    # 2. Cleaner
    cleaned_docs = _clean_documents(raw_docs, session=session)
    session.report_progress(30, "Text cleaning and normalization complete")

    # 3. Adaptive Chunker
    chunked_docs = _adaptive_chunk_documents(cleaned_docs, session=session)
    session.report_progress(50, f"Adaptive chunking generated {len(chunked_docs)} chunks")

    # 4. Metadata Normalizer & Checksum/UUIDv5 Generation
    enriched_pairs = _normalize_and_enrich_metadata(chunked_docs, session=session)
    session.report_progress(60, "Canonical metadata schema and UUIDv5 point IDs generated")

    # 5. Duplicate Detection & Overwrite Handling
    to_upsert_pairs = _handle_duplicates_and_purge(enriched_pairs, session=session)
    session.report_progress(70, f"Ready to upsert {len(to_upsert_pairs)} chunks after duplicate check")

    # 6. Batch Embedding & Qdrant Upsert with Rollback
    _batch_embed_and_upsert(to_upsert_pairs, session=session)
    session.report_progress(100, "Ingestion pipeline completed successfully")

    session.stats.total_ingestion_latency_ms = (time.time() - start_time) * 1000.0
    session.logger.info("Ingestion Session Summary:\n%s", session.to_log_dict())

    # Return the enriched Document chunks
    return [doc for doc, _ in enriched_pairs]


def ingest_langchain_documents(
    documents: Sequence[Document],
    session_or_metadata: Optional[Any] = None,
) -> List[Document]:
    """
    Canonical public API for ingesting LangChain Document sequences (PDFs, PPTs, TXT, etc.).
    Backward compatible with existing StudyMate backend calls.
    """
    if isinstance(session_or_metadata, IngestionSession):
        session = session_or_metadata
    else:
        meta_dict = dict(session_or_metadata or {})
        if not meta_dict and documents:
            meta_dict = dict(documents[0].metadata or {})

        session = IngestionSession(
            lecture_id=meta_dict.get("lecture_id", meta_dict.get("lectureId", "unknown_lecture")),
            subject_id=meta_dict.get("subject_id", meta_dict.get("subjectId", "general")),
            source_type=meta_dict.get("source_type", "pdf"),
            upload_id=meta_dict.get("upload_id"),
            user_id=meta_dict.get("user_id"),
            overwrite=meta_dict.get("overwrite", True),
        )

    loader = DocumentListLoader(documents)
    return _run_ingestion_pipeline(loader=loader, session=session)


def ingest_transcript(
    transcript: Sequence[dict],
    metadata: dict,
    session_or_metadata: Optional[Any] = None,
) -> List[Document]:
    """
    Canonical public API for ingesting Whisper video transcript segment arrays.
    Backward compatible with video_service.py.
    """
    if isinstance(session_or_metadata, IngestionSession):
        session = session_or_metadata
    else:
        meta_dict = dict(metadata or {})
        if isinstance(session_or_metadata, dict):
            meta_dict.update(session_or_metadata)

        session = IngestionSession(
            lecture_id=meta_dict.get("lecture_id", meta_dict.get("video_id", "unknown_video")),
            subject_id=meta_dict.get("subject_id", "general"),
            source_type=meta_dict.get("source_type", "video"),
            upload_id=meta_dict.get("upload_id"),
            user_id=meta_dict.get("user_id"),
            overwrite=meta_dict.get("overwrite", True),
        )

    loader = TranscriptLoader(transcript, default_metadata=metadata)
    return _run_ingestion_pipeline(loader=loader, session=session)


def purge_source(session_or_metadata: Optional[Any] = None) -> None:
    """
    Canonical public API for purging a source without indexing anything.
    This safely triggers the overwrite purge logic without processing any chunks.
    """
    if isinstance(session_or_metadata, IngestionSession):
        session = session_or_metadata
    else:
        meta_dict = dict(session_or_metadata or {})
        session = IngestionSession(
            lecture_id=meta_dict.get("lecture_id", meta_dict.get("lectureId", "unknown_lecture")),
            subject_id=meta_dict.get("subject_id", meta_dict.get("subjectId", "general")),
            source_type=meta_dict.get("source_type", "pdf"),
            upload_id=meta_dict.get("upload_id"),
            user_id=meta_dict.get("user_id"),
            overwrite=True,
        )
    session.overwrite = True
    _handle_duplicates_and_purge([], session=session)
