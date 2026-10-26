"""
DOCX and PPTX extraction via Docling (technical debt AI-3).

WHY DOCLING
  It was already a declared dependency and imported by nothing -- DEP-2 kept it
  pinned as "declared but not currently reached". It reads DOCX and PPTX with no
  external converter, so AI-3 needed no new dependency and introduced no new
  deployment prerequisite. LibreOffice was rejected for exactly that reason.

  PDF deliberately stays on PyMuPDF. Docling can read PDFs too, but it runs
  layout models over them and is far slower for a format that already worked.

WHY THE IMPORT IS LAZY
  Importing Docling costs roughly 18 seconds warm and over 100 cold. At module
  scope that would be paid on every AI service start, including the runs that
  never touch a document. It is imported on first use instead and the converter
  is reused, matching how video_service loads Whisper.

SLIDE PROVENANCE
  Docling reports a page number per item, and for a PPTX that page number IS the
  slide number. One Document is emitted per slide carrying `slide_number`, which
  is what makes the slide-boundary chunking in langchain/ingestion.py reachable
  -- it had been dead code, because nothing ever produced slide-structured input.
"""

import logging
import os
import time

from langchain_core.documents import Document

from app.loaders.formats import download_to_temp

logger = logging.getLogger(__name__)

_converter = None


def _get_converter():
    """The shared Docling converter, built on first use.

    Deliberately not created at import: see the module docstring.
    """
    global _converter
    if _converter is None:
        logger.info("Loading Docling document converter (first use)...")
        started = time.time()
        from docling.document_converter import DocumentConverter

        _converter = DocumentConverter()
        logger.info(f"Docling loaded in {time.time() - started:.2f}s.")
    return _converter


def _page_of(item) -> int:
    """The 1-based page -- for a PPTX, the slide -- an item sits on."""
    for provenance in getattr(item, "prov", None) or []:
        page_no = getattr(provenance, "page_no", None)
        if page_no:
            return int(page_no)
    # A DOCX has no pagination, so everything lands on one page by design.
    return 1


def _documents_from_docling(docling_document, document_format: str, file_url: str):
    """Groups Docling's items into one LangChain Document per page or slide."""
    text_by_page = {}
    for item, _level in docling_document.iterate_items():
        text = getattr(item, "text", None)
        if not text or not text.strip():
            continue
        text_by_page.setdefault(_page_of(item), []).append(text.strip())

    documents = []
    total_pages = len(text_by_page)
    for page_no in sorted(text_by_page):
        metadata = {
            "source": file_url,
            # 0-based, matching what PyMuPDFLoader puts on a PDF page.
            "page": page_no - 1,
            "total_pages": total_pages,
        }
        # Only slides carry a slide number. Setting it on a DOCX would route
        # prose through slide-boundary chunking.
        if document_format == "pptx":
            metadata["slide_number"] = page_no

        documents.append(
            Document(page_content="\n".join(text_by_page[page_no]), metadata=metadata)
        )
    return documents


class OfficeLoader:
    """Extracts DOCX and PPTX into the same shape PdfLoader returns."""

    def process_url(self, file_url: str, document_format: str) -> dict:
        start_time = time.time()
        logger.info(f"Starting Docling {document_format} extraction from URL: {file_url}")

        tmp_path = download_to_temp(file_url, f".{document_format}")
        try:
            result = _get_converter().convert(tmp_path)
            documents = _documents_from_docling(result.document, document_format, file_url)
        finally:
            os.remove(tmp_path)

        # An extraction that yields nothing would otherwise index nothing and
        # report success -- the silent failure AI-3 exists to remove.
        if not documents:
            raise ValueError(
                f"No text could be extracted from this {document_format.upper()} file. "
                "It may contain only images or be empty."
            )

        raw_text = "\n\n".join(doc.page_content for doc in documents)

        return {
            "documents": documents,
            "raw_text": raw_text,
            "pages": len(documents),
            "metadata": {},
            "extraction_time_ms": int((time.time() - start_time) * 1000),
        }
