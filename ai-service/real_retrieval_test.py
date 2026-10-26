import asyncio
import os
import sys
import logging
import base64
import tempfile
import json

# Set Qdrant to in-memory mode
os.environ["QDRANT_URL"] = ":memory:"
sys.path.append('.')

from app.services.document_service import process_document
from app.services.video_service import process_video_and_store
from app.langchain.retriever import get_retriever
from app.langchain.vectorstore import get_vectorstore

logging.basicConfig(level=logging.ERROR)
logger = logging.getLogger("test_script")
logger.setLevel(logging.INFO)

async def main():
    logger.info("Setting up real retrieval test for BOTH Video and PDF...")

    # --- 1. MOCK PDF DOWNLOAD ---
    pdf_base64 = "JVBERi0xLjcKCjEgMCBvYmogICUgZW50cnkgcG9pbnQKPDwKICAvVHlwZSAvQ2F0YWxvZwogIC9QYWdlcyAyIDAgUgo+PgplbmRvYmoKCjIgMCBvYmoKPDwKICAvVHlwZSAvUGFnZXMKICAvTWVkaWFCb3ggWyAwIDAgMjAwIDIwMCBdCiAgL0NvdW50IDEKICAvS2lkcyBbIDMgMCBSIF0KPj4KZW5kb2JqCgozIDAgb2JqCjw8CiAgL1R5cGUgL1BhZ2UKICAvUGFyZW50IDIgMCBSCiAgL1Jlc291cmNlcyA8PAogICAgL0ZvbnQgPDwKICAgICAgL0YxIDQgMCBSCj4+CiAgPj4KICAvQ29udGVudHMgNSAwIFIKPj4KZW5kb2JqCgo0IDAgb2JqCjw8CiAgL1R5cGUgL0ZvbnQKICAvU3VidHlwZSAvVHlwZTExCiAgL0Jhc2VGb250IC9UaW1lcy1Sb21hbgo+PgplbmRvYmoKCjUgMCBvYmoKPDwKICAvTGVuZ3RoIDM5Cj4+CnN0cmVhbQpCVEQKL0YxIDE4IFRmCjAgNTAgVGQKKEhlbGxvIFBhdWwpIFRqCkVUCmVuZHN0cmVhbQplbmRvYmoKCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxMCAwMDAwMCBuIAowMDAwMDAwMDYwIDAwMDAwIG4gCjAwMDAwMDAxNDYgMDAwMDAgbiAKMDAwMDAwMDI2NCAwMDAwMCBuIAowMDAwMDAwMzUyIDAwMDAwIG4gCnRyYWlsZXIKPDwKICAvU2l6ZSA2CiAgL1Jvb3QgMSAwIFIKPj4Kc3RhcnR4cmVmCjQ0MwolJUVPRgo="
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        tmp.write(base64.b64decode(pdf_base64))
        pdf_path = tmp.name

    import requests
    original_get = requests.get

    class MockResponse:
        def __init__(self, content):
            self.content = content
        def raise_for_status(self):
            pass

    def mock_get(url):
        with open(pdf_path, 'rb') as f:
            return MockResponse(f.read())
    requests.get = mock_get

    # --- 2. INGEST PDF ---
    pdf_metadata = {
        "userId": "user123",
        "lectureId": "pdf_test_001",
        "semesterId": "sem123",
        "subjectId": "sub123",
        "title": "Test PDF"
    }

    logger.info("Ingesting PDF...")
    await process_document("pdf_test_001", "http://fakeurl.com/test.pdf", pdf_metadata)

    # --- 3. INGEST VIDEO (MOCK FFMPEG & WHISPER) ---
    logger.info("Ingesting Video (with mocked extract_audio and transcribe)...")
    
    import app.services.video_service as vs
    def mock_extract_audio(v_path, a_path):
        with open(a_path, 'w') as f:
            f.write("mock audio")
    vs.extract_audio = mock_extract_audio

    class MockWhisper:
        def transcribe(self, path, **kwargs):
            class Seg:
                def __init__(self, text, start, end):
                    self.text = text
                    self.start = start
                    self.end = end
            return [Seg("Hello Paul this is a mock video", 0.0, 5.0)], None
    vs.get_whisper_model = lambda: MockWhisper()

    await process_video_and_store("vid_test_001", "dummy.mp4")

    # --- 4. VERIFY PAYLOADS ---
    vectorstore = get_vectorstore()
    client = vectorstore.client
    scroll_result = client.scroll(
        collection_name="studymate_knowledge_base_v2", 
        limit=10
    )[0]
    
    pdf_payload = next((p for p in scroll_result if p.payload['metadata']['source_type'] == 'pdf'), None)
    vid_payload = next((p for p in scroll_result if p.payload['metadata']['source_type'] == 'video'), None)

    print("\n\n================ VERIFICATION OUTPUT ================\n")
    print("A. EXACT METADATA PAYLOAD FOR PDF:")
    print(json.dumps(pdf_payload.payload['metadata'] if pdf_payload else {}, indent=2))
    
    print("\nB. EXACT METADATA PAYLOAD FOR VIDEO:")
    print(json.dumps(vid_payload.payload['metadata'] if vid_payload else {}, indent=2))
    
    print("\nC. EXACT FULL QDRANT PAYLOAD (PDF EXAMPLE):")
    print(json.dumps(pdf_payload.payload if pdf_payload else {}, indent=2))

    # --- 5. TEST RETRIEVAL ---
    print("\nE. TESTING RETRIEVAL USING lecture_id = pdf_test_001")
    retriever = get_retriever(lecture_id="pdf_test_001")
    docs = retriever.invoke("Paul")
    
    print(f"\nRetrieved {len(docs)} documents.")
    if docs:
        print("\nD. RETRIEVED LANGCHAIN DOCUMENT:")
        print("Page Content:", docs[0].page_content)
        print("Metadata:", json.dumps(docs[0].metadata, indent=2))
    else:
        print("FAILURE: No documents retrieved!")

if __name__ == "__main__":
    asyncio.run(main())
