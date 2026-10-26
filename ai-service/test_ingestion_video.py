"""
Verification suite for the Phase 8B transcript ingestion path.

WHAT IT VALIDATES
    The defects fixed in Phase 8B, so a future change cannot silently undo them:
    canonical metadata (especially user_id) reaching Qdrant, temporal chunking
    with overlap, configuration read from llm_settings, trailing-chunk merging,
    and PDF ingestion staying byte-identical.

WHICH PUBLIC APIS IT PROTECTS
    app.langchain.ingestion:   ingest_transcript, ingest_langchain_documents,
                               TranscriptLoader, IngestionSession
    app.services.video_service: process_video_and_store
    app.api.video:              VideoProcessRequest

WHEN TO RUN IT
    After any change to ingestion.py, video_service.py, video.py or the
    transcript settings in llm_settings.py. Needs no Qdrant, no Ollama and no
    ffmpeg; it stops at the Qdrant boundary.

    Run from the ai-service directory:  python test_ingestion_video.py
    Exits 0 when everything passes, 1 otherwise.
"""
import inspect
import pathlib
import sys

from app.config.llm_settings import llm_settings
from app.langchain import ingestion as I

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


def make_segments(count, words_each=12, seconds_each=5.0):
    return [
        {"start": i * seconds_each, "end": (i + 1) * seconds_each,
         "text": " ".join(f"word{i}x{w}" for w in range(words_each))}
        for i in range(count)
    ]


print("\n== A4. Chunk configuration lives in llm_settings ==")
check("TRANSCRIPT_CHUNK_SIZE = 1800", llm_settings.TRANSCRIPT_CHUNK_SIZE == 1800, str(llm_settings.TRANSCRIPT_CHUNK_SIZE))
check("TRANSCRIPT_CHUNK_OVERLAP = 200", llm_settings.TRANSCRIPT_CHUNK_OVERLAP == 200)
check("TRANSCRIPT_MIN_CHUNK_SIZE = 400", llm_settings.TRANSCRIPT_MIN_CHUNK_SIZE == 400)
check("DOCUMENT_CHUNK_SIZE = 1000", llm_settings.DOCUMENT_CHUNK_SIZE == 1000)
check("SUMMARY_CHUNK_SIZE = 4000", llm_settings.SUMMARY_CHUNK_SIZE == 4000)
src = (pathlib.Path(__file__).resolve().parent / "app" / "langchain" / "ingestion.py").read_text(encoding="utf-8")
check("no hardcoded 1000-char target left in the transcript branch", "target_chars = 1000" not in src)
check("no hardcoded 1000-char target left for document processing", "chunk_size=1000" not in src)

print("\n== A3/A5. Temporal chunking, overlap and trailing merge ==")
session = I.IngestionSession(lecture_id="vid1", subject_id="subj1", source_type="video", user_id="user1")
docs = I.TranscriptLoader(make_segments(60), default_metadata={"lecture_id": "vid1"}).load()
chunks = I._adaptive_chunk_documents(docs, session)
check(f"60 segments -> {len(chunks)} chunks (grouped, not 1 per segment)", 1 < len(chunks) < 60, str(len(chunks)))
check("chunks reach roughly the configured size",
      all(len(c.page_content) >= llm_settings.TRANSCRIPT_MIN_CHUNK_SIZE for c in chunks))

overlap = llm_settings.TRANSCRIPT_CHUNK_OVERLAP
if len(chunks) >= 2:
    tail_of_first = chunks[0].page_content[-overlap:]
    check("chunk 2 begins with the tail of chunk 1 (overlap applied)",
          chunks[1].page_content.startswith(tail_of_first), repr(chunks[1].page_content[:60]))
    check("chunk 1 has no overlap prefix", not chunks[0].page_content.startswith(" "))

check("start_timestamp of first chunk is 0.0", chunks[0].metadata["start_timestamp"] == 0.0,
      str(chunks[0].metadata.get("start_timestamp")))
check("end_timestamp of last chunk is the last segment's end",
      chunks[-1].metadata["end_timestamp"] == 60 * 5.0, str(chunks[-1].metadata.get("end_timestamp")))
check("timestamps advance monotonically across chunks",
      all(chunks[i].metadata["start_timestamp"] <= chunks[i + 1].metadata["start_timestamp"]
          for i in range(len(chunks) - 1)))

# A5: a long transcript plus one tiny trailing segment must not emit a tiny chunk.
tiny_tail = make_segments(40) + [{"start": 999.0, "end": 1000.0, "text": "bye"}]
tail_docs = I.TranscriptLoader(tiny_tail, default_metadata={"lecture_id": "vid1"}).load()
tail_chunks = I._adaptive_chunk_documents(tail_docs, session)
check("tiny trailing segment does not become its own chunk",
      len(tail_chunks[-1].page_content) >= llm_settings.TRANSCRIPT_MIN_CHUNK_SIZE,
      f"last chunk {len(tail_chunks[-1].page_content)} chars")
check("merged tail keeps the final end_timestamp", tail_chunks[-1].metadata["end_timestamp"] == 1000.0,
      str(tail_chunks[-1].metadata.get("end_timestamp")))

print("\n== A2. Metadata propagation (the highest-priority fix) ==")
video_meta = {
    "video_id": "vid1", "lecture_id": "vid1", "subject_id": "subj1", "user_id": "user1",
    "source_type": "video", "document_type": "video", "content_type": "lecture",
}
docs2 = I.TranscriptLoader(make_segments(30), default_metadata=video_meta).load()
chunks2 = I._adaptive_chunk_documents(docs2, session)
pairs = I._normalize_and_enrich_metadata(chunks2, session)
meta = pairs[0][0].metadata
for field in ["user_id", "subject_id", "upload_id", "video_id",
              "source_type", "document_type", "content_type"]:
    check(f"chunk carries {field}", meta.get(field) not in (None, "None"), repr(meta.get(field)))
check("chunk NO LONGER carries lecture_id (AI-1 fix)", meta.get("lecture_id") in (None, "None"), repr(meta.get("lecture_id")))
check("user_id value is correct", meta["user_id"] == "user1", repr(meta.get("user_id")))
check("source_type is video", meta["source_type"] == "video")
check("timestamps survive normalization",
      meta.get("start_timestamp") is not None and meta.get("end_timestamp") is not None)
check("every chunk carries user_id", all(d.metadata.get("user_id") == "user1" for d, _ in pairs))

# The old bug: user_id was dropped whenever the session had none, even if the
# document itself carried one.
session_no_user = I.IngestionSession(lecture_id="vid2", source_type="video")
docs3 = I.TranscriptLoader(make_segments(20), default_metadata={"user_id": "user9"}).load()
pairs3 = I._normalize_and_enrich_metadata(I._adaptive_chunk_documents(docs3, session_no_user), session_no_user)
check("per-document user_id survives a session without one",
      pairs3[0][0].metadata.get("user_id") == "user9", repr(pairs3[0][0].metadata.get("user_id")))

print("\n== PDF ingestion unaffected ==")
from langchain_core.documents import Document
pdf_session = I.IngestionSession(lecture_id="lec1", subject_id="subj1", source_type="pdf", user_id="user1")
pdf_docs = [Document(page_content="Some lecture text. " * 200, metadata={"page_number": 1})]
pdf_chunks = I._adaptive_chunk_documents(pdf_docs, pdf_session)
pdf_pairs = I._normalize_and_enrich_metadata(pdf_chunks, pdf_session)
pdf_meta = pdf_pairs[0][0].metadata
check("PDF still uses the recursive splitter (multiple chunks)", len(pdf_chunks) > 1, str(len(pdf_chunks)))
check("PDF payload gains no video-only keys",
      not any(k in pdf_meta for k in ("video_id", "document_type", "content_type")),
      str([k for k in ("video_id", "document_type", "content_type") if k in pdf_meta]))
expected_pdf_keys = {"lecture_id", "subject_id", "source_type", "page_number", "slide_number",
                     "start_timestamp", "end_timestamp", "upload_id", "user_id", "checksum",
                     "chunk_index", "total_chunks", "_point_id"}
check("PDF metadata schema unchanged", set(pdf_meta) == expected_pdf_keys,
      str(set(pdf_meta) ^ expected_pdf_keys))
check("PDF user_id still populated", pdf_meta["user_id"] == "user1")

print("\n== Public APIs unchanged ==")
check("ingest_transcript signature unchanged",
      list(inspect.signature(I.ingest_transcript).parameters) == ["transcript", "metadata", "session_or_metadata"],
      str(list(inspect.signature(I.ingest_transcript).parameters)))
check("ingest_langchain_documents still exported", hasattr(I, "ingest_langchain_documents"))
from app.services.video_service import process_video_and_store
video_params = inspect.signature(process_video_and_store).parameters
# ARCH-3 renamed the second parameter: it is a gateway URL now, not a path on
# this host. The name is asserted rather than ignored because it IS the contract
# -- a caller passing a filesystem path would be the defect returning.
check("process_video_and_store takes a video URL, not a filesystem path",
      list(video_params)[:2] == ["video_id", "video_url"], str(list(video_params)))
check("new video params are optional (old 2-arg calls still valid)",
      all(video_params[p].default is None for p in ["user_id", "subject_id"]))
from app.api.video import VideoProcessRequest
req = VideoProcessRequest(videoId="v", videoUrl="u")
check("VideoProcessRequest still accepts the old 2-field payload",
      req.userId is None and req.subjectId is None)
check("VideoProcessRequest accepts the new fields",
      VideoProcessRequest(videoId="v", videoUrl="u", userId="u1", subjectId="s1").userId == "u1")

print("\n== End-to-end ingestion path (up to the Qdrant boundary) ==")
captured = []
e2e_session = I.IngestionSession(lecture_id="vid3", subject_id="subj1", source_type="video",
                                 user_id="user1", progress_callback=lambda p, m: captured.append((p, m)))
e2e_docs = I.TranscriptLoader(make_segments(50), default_metadata=video_meta).load()
e2e_clean = I._clean_documents(e2e_docs, e2e_session)
e2e_chunks = I._adaptive_chunk_documents(e2e_clean, e2e_session)
e2e_pairs = I._normalize_and_enrich_metadata(e2e_chunks, e2e_session)
check("loader -> cleaner -> chunker -> normalizer produces chunks", len(e2e_pairs) > 0, str(len(e2e_pairs)))
check("every chunk has a deterministic point id", all(pid for _, pid in e2e_pairs))
check("point ids are unique", len({pid for _, pid in e2e_pairs}) == len(e2e_pairs))
e2e_session.report_progress(50, "halfway")
check("progress_callback mechanism reaches the caller", captured and captured[-1] == (50, "halfway"), str(captured))

print("\n" + "=" * 60)
print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
sys.exit(1 if FAILS else 0)
