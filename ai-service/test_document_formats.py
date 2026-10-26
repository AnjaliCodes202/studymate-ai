"""
Verification suite for format-aware document extraction (technical debt AI-3).

WHAT IT VALIDATES
  That a document is extracted by a loader that can actually read it, that a
  PPTX arrives carrying slide provenance, and that an unsupported format is
  refused with an error naming the format.

  Before AI-3 the gateway accepted five formats and every download was written
  to a temporary file with a hardcoded ".pdf" suffix and opened with PyMuPDF.

  The damage was structural rather than total, and this is worth stating
  precisely because the register described it as outright failure. PyMuPDF 1.27
  does read OOXML, so a real DOCX or PPTX yielded its text -- but a three-slide
  deck came back as ONE flattened page with no slide boundaries and no
  slide_number metadata. Legacy DOC and PPT, which are OLE2 containers rather
  than OOXML, are the formats PyMuPDF genuinely refuses.

  So the slide-boundary chunking strategy in langchain/ingestion.py was
  unreachable not because extraction failed, but because nothing ever produced
  slide-structured input. Classroom makes this matter: Google Slides export as
  .pptx, so every imported deck was being chunked as flat prose.

HOW IT IS ASSERTED
  Behaviourally, against real DOCX, PPTX and PDF files built in a temporary
  directory, extracted through the real loaders. Nothing here matches the source
  text of the code under test.

  Each fixture carries a unique marker, and the assertions require that marker in
  the extracted output. That is what makes the mutations fail: restoring the
  unconditional PDF loader, or the hardcoded ".pdf" suffix, makes the DOCX and
  PPTX extractions raise instead of returning the marker.

  The network is not touched. `download_to_temp` is substituted with a local file
  copy, so the loaders run exactly as they do in production minus the HTTP fetch,
  which SEC-2 covers and `test_upload_access.js` guards.

WHAT IT DELIBERATELY DOES NOT CHECK
  That Qdrant receives the chunks. Ingestion is guarded by the existing
  ai-service suites and needs a vector store; this one stops at the loader
  boundary.

WHICH PUBLIC APIS IT PROTECTS
  app.loaders.load_document      -> routing by detected format
  app.loaders.detect_format      -> what is supported, and what is refused
  app.loaders.office_loader      -> DOCX/PPTX text and slide provenance
  the promise that an accepted upload can actually be read

WHEN TO RUN IT
  After changing anything under app/loaders/, and after changing which formats
  the gateway accepts.

  Run from the ai-service directory:  python test_document_formats.py
  Exits 0 when everything passes, 1 otherwise.

  python-docx and python-pptx are used HERE ONLY, to build fixtures. They ship
  with docling. Production code never imports them -- Docling is the abstraction.
"""

import asyncio
import os
import shutil
import sys
import tempfile

import docx
import pptx

from langchain_core.documents import Document

import app.loaders as loaders
from app.loaders import detect_format, load_document
from app.loaders.formats import SUPPORTED_FORMATS, UnsupportedDocumentFormat
# The real ingestion internals, so section 7 asserts against production
# behaviour rather than against values the test supplied to itself (AI-2).
from app.langchain.ingestion import (
    IngestionSession,
    _adaptive_chunk_documents,
    _normalize_and_enrich_metadata,
)
from app.services import document_service

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + ("" if cond or not extra else "  [%s]" % extra))
    if not cond:
        FAILS.append(name)


DOCX_MARKER = "ZQX_DOCX_MARKER_7413"
PPTX_MARKERS = ["ZQX_SLIDE_ONE_8821", "ZQX_SLIDE_TWO_8822", "ZQX_SLIDE_THREE_8823"]
PDF_MARKER = "ZQX_PDF_MARKER_5150"

scratch = tempfile.mkdtemp(prefix="studymate-formats-")


def build_docx(path):
    document = docx.Document()
    document.add_paragraph(DOCX_MARKER)
    document.add_paragraph("Supporting prose so the document is not a single token.")
    document.save(path)


def build_pptx(path):
    presentation = pptx.Presentation()
    for marker in PPTX_MARKERS:
        slide = presentation.slides.add_slide(presentation.slide_layouts[5])
        slide.shapes.title.text = marker
    presentation.save(path)


def build_pdf(path):
    # Written with PyMuPDF, which is already a declared dependency and is the
    # loader under test for this format.
    import fitz

    document = fitz.open()
    page = document.new_page()
    page.insert_text((72, 72), PDF_MARKER)
    document.save(path)
    document.close()


# The loaders fetch over HTTP in production. Here the "url" is a local path and
# the download is a copy, so routing, suffixing and parsing all run for real.
def local_download(file_url, suffix):
    handle, temp_path = tempfile.mkstemp(suffix=suffix, dir=scratch)
    os.close(handle)
    shutil.copyfile(file_url, temp_path)
    return temp_path


loaders.formats.download_to_temp = local_download
loaders.office_loader.download_to_temp = local_download
loaders.pdf_loader.download_to_temp = local_download

print("\nAI-3 - format-aware document extraction\n")

# ---------------------------------------------------------------------------
print("1. Format detection decides what is supported")

check("pdf is detected", detect_format("http://host/uploads/lecture_1.pdf") == "pdf")
check("docx is detected", detect_format("http://host/uploads/lecture_2.docx") == "docx")
check("pptx is detected", detect_format("http://host/uploads/lecture_3.pptx") == "pptx")
check("detection ignores a query string",
      detect_format("http://host/uploads/a.pptx?token=abc") == "pptx")
check("detection is case-insensitive", detect_format("http://host/a.DOCX") == "docx")

for legacy in ("doc", "ppt"):
    raised = None
    try:
        detect_format(f"http://host/uploads/legacy.{legacy}")
    except BaseException as error:  # noqa: BLE001 - the type is the assertion
        raised = error
    check(f".{legacy} is refused", isinstance(raised, UnsupportedDocumentFormat),
          type(raised).__name__)
    # The whole point of AI-3: the message must name the format, not a temp file.
    check(f"the .{legacy} refusal names the format",
          raised is not None and f"'{legacy}'" in str(raised), str(raised)[:90])
    check(f"the .{legacy} refusal lists what IS supported",
          raised is not None and "PDF, DOCX, PPTX" in str(raised), str(raised)[:90])
    check(f"the .{legacy} refusal does not leak a temporary path",
          raised is not None and "tmp" not in str(raised).lower(), str(raised)[:90])

no_extension = None
try:
    detect_format("http://host/uploads/noextension")
except BaseException as error:  # noqa: BLE001
    no_extension = error
check("a file with no extension is refused",
      isinstance(no_extension, UnsupportedDocumentFormat))

check("exactly three formats are supported", set(SUPPORTED_FORMATS) == {"pdf", "docx", "pptx"},
      str(SUPPORTED_FORMATS))

# ---------------------------------------------------------------------------
print("\n2. DOCX is extracted")

docx_path = os.path.join(scratch, "lecture.docx")
build_docx(docx_path)
check("the DOCX fixture was written", os.path.getsize(docx_path) > 0)

docx_result = load_document(docx_path)
docx_text = docx_result["raw_text"]

check("the DOCX was routed as docx", docx_result["document_format"] == "docx",
      docx_result["document_format"])
check("the DOCX produced text", len(docx_text.strip()) > 0, repr(docx_text[:60]))
check("the DOCX marker survives extraction", DOCX_MARKER in docx_text, repr(docx_text[:80]))
check("the DOCX produced LangChain documents", len(docx_result["documents"]) > 0)
check("the DOCX reports a page count", docx_result["pages"] >= 1, str(docx_result["pages"]))

# Prose must NOT be routed through slide chunking.
check("a DOCX carries no slide_number",
      not any("slide_number" in d.metadata for d in docx_result["documents"]))

# ---------------------------------------------------------------------------
print("\n3. PPTX is extracted with slide provenance")

pptx_path = os.path.join(scratch, "deck.pptx")
build_pptx(pptx_path)
check("the PPTX fixture was written", os.path.getsize(pptx_path) > 0)

pptx_result = load_document(pptx_path)
pptx_text = pptx_result["raw_text"]
pptx_documents = pptx_result["documents"]

check("the PPTX was routed as pptx", pptx_result["document_format"] == "pptx",
      pptx_result["document_format"])
for marker in PPTX_MARKERS:
    check(f"slide marker {marker[-4:]} survives extraction", marker in pptx_text)

check("one document per slide", len(pptx_documents) == len(PPTX_MARKERS),
      f"{len(pptx_documents)} documents for {len(PPTX_MARKERS)} slides")

slide_numbers = sorted(d.metadata.get("slide_number") for d in pptx_documents)
check("every slide carries a slide_number",
      all(d.metadata.get("slide_number") is not None for d in pptx_documents))
check("slide numbers are 1-based and sequential", slide_numbers == [1, 2, 3], str(slide_numbers))

# Provenance is only useful if it matches the slide it came from.
by_slide = {d.metadata["slide_number"]: d.page_content for d in pptx_documents}
check("slide 1 holds slide 1's content", PPTX_MARKERS[0] in by_slide.get(1, ""))
check("slide 3 holds slide 3's content", PPTX_MARKERS[2] in by_slide.get(3, ""))
check("slide 1 does NOT hold slide 3's content", PPTX_MARKERS[2] not in by_slide.get(1, ""))

check("page metadata is 0-based, matching the PDF loader",
      sorted(d.metadata.get("page") for d in pptx_documents) == [0, 1, 2])

# This is the metadata langchain/ingestion.py keys on for slide-boundary
# chunking. Without it that branch stays the dead code AI-3 found.
check("slide_number is the key ingestion routes on",
      any("slide_number" in d.metadata for d in pptx_documents))

# ---------------------------------------------------------------------------
print("\n4. PDF still uses the existing PyMuPDF path")

pdf_path = os.path.join(scratch, "lecture.pdf")
build_pdf(pdf_path)
check("the PDF fixture was written", os.path.getsize(pdf_path) > 0)

pdf_result = load_document(pdf_path)
check("the PDF was routed as pdf", pdf_result["document_format"] == "pdf",
      pdf_result["document_format"])
check("the PDF marker survives extraction", PDF_MARKER in pdf_result["raw_text"],
      repr(pdf_result["raw_text"][:80]))
check("the PDF produced documents", len(pdf_result["documents"]) > 0)
# PyMuPDFLoader stamps total_pages; Docling's output does not. If a PDF ever
# started coming back without it, the PDF had been rerouted to the office loader.
check("the PDF went through PyMuPDF, not Docling",
      "total_pages" in pdf_result["documents"][0].metadata and
      "slide_number" not in pdf_result["documents"][0].metadata,
      str(pdf_result["documents"][0].metadata)[:90])

# ---------------------------------------------------------------------------
print("\n5. Routing follows the document, not the caller")

# The decisive test, and the one that shows what AI-3 actually fixes.
#
# PyMuPDF 1.27 reads OOXML, so the same PPTX bytes stored under a .pdf name do
# NOT fail -- they extract as a single flattened page with no slide boundaries.
# That is the real defect: not lost text, lost STRUCTURE. Routing by extension
# is what recovers it, so the assertion compares the two results rather than
# expecting an exception.
misnamed = os.path.join(scratch, "actually_a_pptx.pdf")
shutil.copyfile(pptx_path, misnamed)
flattened = load_document(misnamed)

check("the same bytes named .pdf go to the PDF loader",
      flattened["document_format"] == "pdf", flattened["document_format"])
check("the PDF loader flattens the deck, losing slide boundaries",
      len(flattened["documents"]) < len(PPTX_MARKERS),
      f"{len(flattened['documents'])} documents vs {len(pptx_documents)} via routing")
check("the flattened result carries NO slide provenance",
      not any("slide_number" in d.metadata for d in flattened["documents"]))
check("routing by extension recovers the per-slide structure",
      len(pptx_documents) > len(flattened["documents"]) and
      all("slide_number" in d.metadata for d in pptx_documents))

check("a DOCX still extracts correctly through its own route",
      DOCX_MARKER in load_document(docx_path)["raw_text"])

renamed_pptx = os.path.join(scratch, "renamed.pptx")
shutil.copyfile(pptx_path, renamed_pptx)
check("routing is by extension, so a second .pptx also gets slide metadata",
      any("slide_number" in d.metadata for d in load_document(renamed_pptx)["documents"]))

unsupported = None
try:
    load_document(os.path.join(scratch, "whatever.doc"))
except BaseException as error:  # noqa: BLE001
    unsupported = error
check("load_document refuses an unsupported format before any download",
      isinstance(unsupported, UnsupportedDocumentFormat), type(unsupported).__name__)

# ---------------------------------------------------------------------------
print("\n6. Empty extraction cannot pass as success")

empty_pptx = os.path.join(scratch, "empty.pptx")
presentation = pptx.Presentation()
presentation.slides.add_slide(presentation.slide_layouts[6])  # blank, no text
presentation.save(empty_pptx)

empty_error = None
try:
    load_document(empty_pptx)
except BaseException as error:  # noqa: BLE001
    empty_error = error
check("a document yielding no text is an error, not a silent success",
      empty_error is not None)
check("the empty-extraction error explains itself",
      empty_error is not None and "no text" in str(empty_error).lower(), str(empty_error)[:90])

# ---------------------------------------------------------------------------
print("\n7. The detected type reaches the indexed metadata (AI-2)")

# AI-2 was "indexed document type is recorded as a constant": document_service
# detected the real type, then wrote a fixed "pdf" into the metadata retrieval
# filters on. AI-3 corrected it as a side effect, because slide chunking keys off
# source_type -- but nothing guarded it, and reverting the fix left all 23 suites
# green. These assertions are that guard.
#
# They run the REAL normalizer and the same IngestionSession construction
# ingest_langchain_documents uses, rather than asserting against a value the test
# itself supplied.


def session_as_ingestion_would(documents):
    """Reproduces ingest_langchain_documents' no-session branch exactly."""
    meta = dict(documents[0].metadata or {})
    return IngestionSession(
        lecture_id=meta.get("lecture_id", "unknown_lecture"),
        subject_id=meta.get("subject_id", "general"),
        source_type=meta.get("source_type", "pdf"),
        upload_id=meta.get("upload_id"),
        user_id=meta.get("user_id"),
    )


# The documents are produced by the REAL process_document, which is where the
# constant lived. Only the Qdrant write is replaced, so the metadata under test
# is the metadata production builds.
captured_documents = {}


def capture_ingestion(documents, session_or_metadata=None):
    captured_documents["documents"] = list(documents)
    return []


document_service.ingest_langchain_documents = capture_ingestion

indexed_types = {}
for document_format, fixture_path in (
    ("pdf", pdf_path),
    ("docx", docx_path),
    ("pptx", pptx_path),
):
    captured_documents.clear()
    asyncio.run(document_service.process_document(
        "lecture-ai2",
        fixture_path,
        {"userId": "user-ai2", "subjectId": "subject-ai2", "title": "AI-2"},
    ))

    produced = captured_documents.get("documents") or []
    check(f"{document_format}: process_document produced documents to index", len(produced) > 0)

    session = session_as_ingestion_would(produced)
    normalized = [pair[0].metadata for pair in _normalize_and_enrich_metadata(produced, session)]
    canonical = normalized[0]
    indexed_types[document_format] = canonical["source_type"]

    check(f"{document_format}: the session carries the detected type",
          session.source_type == document_format, session.source_type)
    check(f"{document_format}: the INDEXED source_type is the detected type",
          canonical["source_type"] == document_format, canonical["source_type"])

    if document_format == "pptx":
        slide_numbers = sorted(meta["slide_number"] for meta in normalized)
        check("pptx: every slide's number survives into indexed metadata",
              slide_numbers == [1, 2, 3], str(slide_numbers))
    else:
        # A slide number invented for prose would route it through slide chunking.
        check(f"{document_format}: no slide_number is invented",
              all(meta["slide_number"] is None for meta in normalized),
              str([meta["slide_number"] for meta in normalized]))

# The assertion that fails if the constant returns. Three formats must give three
# distinct indexed values; `"source_type": "pdf"` collapses them to one.
check("the three formats produce three DISTINCT indexed source_types",
      len(set(indexed_types.values())) == 3, str(indexed_types))
check("no format is indexed as a value it is not",
      all(fmt == value for fmt, value in indexed_types.items()), str(indexed_types))

# Chunking must follow the type, not just record it. A document of 1100 characters
# separates the two branches: slide chunking keeps anything under 1200 whole,
# while prose chunking always splits at 1000.
long_content = "Attention is a mechanism that weights inputs. " * 25
check("the chunking fixture is in the band that separates the two branches",
      1000 < len(long_content) <= 1200, f"{len(long_content)} chars")

# The sessions come from the metadata process_document produced, so the routing
# below is driven by production's source_type rather than a literal typed here.
# Only the content is synthetic, because the branch boundary is a length.
def long_document_in(session_source_type, extra_metadata):
    metadata = {"lecture_id": "lecture-ai2", "source_type": session_source_type}
    metadata.update(extra_metadata)
    return Document(page_content=long_content, metadata=metadata)


slide_document = long_document_in(indexed_types["pptx"], {"page": 0, "slide_number": 1})
slide_chunks = _adaptive_chunk_documents(
    [slide_document], session_as_ingestion_would([slide_document]))
check("pptx reaches slide-aware chunking, which keeps the slide whole",
      len(slide_chunks) == 1, f"{len(slide_chunks)} chunks")
check("the slide keeps its slide_number through chunking",
      slide_chunks[0].metadata.get("slide_number") == 1)

prose_document = long_document_in(indexed_types["docx"], {"page": 0})
prose_chunks = _adaptive_chunk_documents(
    [prose_document], session_as_ingestion_would([prose_document]))
check("docx does NOT enter slide chunking — the same text is split as prose",
      len(prose_chunks) > 1, f"{len(prose_chunks)} chunks")

# ---------------------------------------------------------------------------
print("\n8. Anti-vacuity: the fixtures are real")

check("the markers are distinct", len(set(PPTX_MARKERS)) == len(PPTX_MARKERS))
check("no marker appears in an unrelated extraction", DOCX_MARKER not in pptx_text)
check("the PDF marker is absent from the DOCX extraction", PDF_MARKER not in docx_text)
check("extractions returned substantive text",
      len(docx_text) > 20 and len(pptx_text) > 20,
      f"docx={len(docx_text)} pptx={len(pptx_text)}")
check("the three fixtures are genuinely different files",
      len({os.path.getsize(p) for p in (docx_path, pptx_path, pdf_path)}) == 3)

shutil.rmtree(scratch, ignore_errors=True)
check("the suite cleaned up its temporary directory", not os.path.exists(scratch))

# ---------------------------------------------------------------------------
print("")
if FAILS:
    print("FAILED - %d assertion(s):" % len(FAILS))
    for failure in FAILS:
        print("  - %s" % failure)
    sys.exit(1)
print("All assertions passed.")
sys.exit(0)
