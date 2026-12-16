import time
import logging
import os
from langchain_community.document_loaders import PyMuPDFLoader

from app.loaders.formats import download_to_temp
from app.loaders.ocr import extract_ocr_data_by_page

logger = logging.getLogger(__name__)

class PdfLoader:
    def __init__(self):
        pass

    def process_url(self, file_url: str, *, include_images: bool = False):
        """
        Downloads and processes a document from a URL using LangChain's PyMuPDFLoader.
        """
        start_time = time.time()
        logger.info(f"Starting LangChain PyMuPDFLoader extraction from URL: {file_url}")
        
        try:
            # The download and the SEC-2 service-token header live in
            # loaders/formats.py, shared with the office loader so the two paths
            # cannot drift apart. ".pdf" is correct here and only here: AI-3
            # moved the suffix out of the shared helper because it was being
            # applied to DOCX and PPTX downloads too.
            tmp_path = download_to_temp(file_url, ".pdf")

            loader = PyMuPDFLoader(tmp_path)
            documents = loader.load()
            ocr_pages, extracted_images = extract_ocr_data_by_page(
                tmp_path,
                include_images=include_images,
            )
            os.remove(tmp_path)

            if ocr_pages:
                for page_index, combined_text in ocr_pages.items():
                    if 0 <= page_index < len(documents) and combined_text:
                        documents[page_index].page_content = combined_text
            
            raw_text = ""
            for doc in documents:
                raw_text += doc.page_content + "\n\n"
            
            pages = len(documents)
            
            extraction_time_ms = int((time.time() - start_time) * 1000)
            
            return {
                "documents": documents,
                "raw_text": raw_text,
                "pages": pages,
                "metadata": {},
                "extraction_time_ms": extraction_time_ms,
                "extracted_images": extracted_images,
            }
        except Exception as e:
            logger.error(f"LangChain PyMuPDF extraction failed: {str(e)}")
            raise e
