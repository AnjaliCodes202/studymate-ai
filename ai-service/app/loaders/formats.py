"""
Identifying and fetching a stored document (technical debt AI-3).

WHY THIS EXISTS
  Before AI-3 the extractor accepted five upload formats and could read one.
  Every download was written to a temporary file with a hardcoded ".pdf" suffix
  and opened with a PDF-only loader, so a DOCX or PPTX failed with
  `FileDataError: Failed to open file '/tmp/xyz.pdf'` -- an error naming neither
  the real format nor the reason.

  This module answers the two questions a loader needs before it can do anything:
  what format is this, and where is it on local disk. Routing lives in
  __init__.load_document; the loaders themselves only read files.

  The suffix is a parameter rather than a constant because both loaders depend on
  it being truthful: PyMuPDF rejects a file whose contents are not a PDF, and
  Docling routes on the extension it is handed.
"""

import logging
import os
import tempfile
from urllib.parse import urlsplit

import requests

from app.config.llm_settings import llm_settings

logger = logging.getLogger(__name__)

# The formats StudyMate can actually extract. The gateway's upload filter
# accepts exactly these three; DOC and PPT are refused there because they are
# legacy OLE2 containers that nothing in the dependency graph can read, and
# supporting them would mean shipping an external converter (see AI-3).
SUPPORTED_FORMATS = ("pdf", "docx", "pptx")

SUPPORTED_FORMATS_LABEL = "PDF, DOCX, PPTX"


class UnsupportedDocumentFormat(ValueError):
    """Raised for a document this pipeline deliberately cannot process.

    Deliberate and application-level: the message is what reaches the operator
    and the lecture record, so it names the format rather than a temporary path.
    """


def detect_format(file_url: str) -> str:
    """The document's format, from the stored filename's extension.

    The extension is authoritative because it is what storage recorded. Since
    AI-3 the gateway preserves the real extension at upload time, and Classroom
    sync already did -- Google Docs are exported as .docx and Slides as .pptx.
    """
    extension = os.path.splitext(urlsplit(file_url).path)[1].lower().lstrip(".")

    if extension in SUPPORTED_FORMATS:
        return extension

    if not extension:
        raise UnsupportedDocumentFormat(
            "Could not determine the document format: the stored filename has no "
            f"extension. Supported formats: {SUPPORTED_FORMATS_LABEL}."
        )

    raise UnsupportedDocumentFormat(
        f"Unsupported format '{extension}'. Supported formats: {SUPPORTED_FORMATS_LABEL}."
    )


def download_to_temp(file_url: str, suffix: str) -> str:
    """Downloads a stored document to a temporary file and returns its path.

    The caller deletes the file.

    SEC-2: the gateway authenticates /uploads, so this service presents the
    shared service token. This is the only place a stored document is fetched,
    which is what keeps the lecture and assignment paths from drifting apart.
    """
    headers = {}
    if llm_settings.GATEWAY_SERVICE_TOKEN:
        headers["X-Service-Token"] = llm_settings.GATEWAY_SERVICE_TOKEN

    response = requests.get(file_url, headers=headers)
    response.raise_for_status()

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(response.content)
        return tmp.name
