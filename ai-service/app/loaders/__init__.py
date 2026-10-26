"""
Document loading, routed by format (technical debt AI-3).

`load_document` is the entry point every caller should use. It detects the
format from the stored filename and hands the file to the loader that can read
it -- PyMuPDF for PDF, Docling for DOCX and PPTX -- and refuses anything else
with a message naming the format.

Before AI-3 both callers invoked the PDF loader unconditionally, so a DOCX or
PPTX failed with an operating-system error about a temporary file. Routing lives
here rather than in either service so the lecture and assignment paths cannot
drift apart.
"""

from app.loaders.formats import (
    SUPPORTED_FORMATS,
    SUPPORTED_FORMATS_LABEL,
    UnsupportedDocumentFormat,
    detect_format,
)
from app.loaders.office_loader import OfficeLoader
from app.loaders.pdf_loader import PdfLoader

_pdf_loader = PdfLoader()
_office_loader = OfficeLoader()


def load_document(file_url: str) -> dict:
    """Extracts a stored document, choosing the loader by detected format.

    Returns the loader result dict -- documents, raw_text, pages, metadata,
    extraction_time_ms -- plus `document_format`, so callers can record what was
    actually read rather than assuming.

    Raises UnsupportedDocumentFormat for anything outside SUPPORTED_FORMATS.
    """
    document_format = detect_format(file_url)

    if document_format == "pdf":
        result = _pdf_loader.process_url(file_url)
    else:
        result = _office_loader.process_url(file_url, document_format)

    result["document_format"] = document_format
    return result


__all__ = [
    "SUPPORTED_FORMATS",
    "SUPPORTED_FORMATS_LABEL",
    "UnsupportedDocumentFormat",
    "detect_format",
    "load_document",
]
