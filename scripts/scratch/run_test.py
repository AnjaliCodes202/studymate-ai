import asyncio
import sys
import logging

# Ensure app is in path
sys.path.append('.')

from app.services.document_service import process_document

import tempfile

logging.basicConfig(level=logging.INFO)

async def main():
    import base64
    # A tiny valid PDF base64 string
    pdf_base64 = "JVBERi0xLjcKCjEgMCBvYmogICUgZW50cnkgcG9pbnQKPDwKICAvVHlwZSAvQ2F0YWxvZwogIC9QYWdlcyAyIDAgUgo+PgplbmRvYmoKCjIgMCBvYmoKPDwKICAvVHlwZSAvUGFnZXMKICAvTWVkaWFCb3ggWyAwIDAgMjAwIDIwMCBdCiAgL0NvdW50IDEKICAvS2lkcyBbIDMgMCBSIF0KPj4KZW5kb2JqCgozIDAgb2JqCjw8CiAgL1R5cGUgL1BhZ2UKICAvUGFyZW50IDIgMCBSCiAgL1Jlc291cmNlcyA8PAogICAgL0ZvbnQgPDwKICAgICAgL0YxIDQgMCBSCj4+CiAgPj4KICAvQ29udGVudHMgNSAwIFIKPj4KZW5kb2JqCgo0IDAgb2JqCjw8CiAgL1R5cGUgL0ZvbnQKICAvU3VidHlwZSAvVHlwZTExCiAgL0Jhc2VGb250IC9UaW1lcy1Sb21hbgo+PgplbmRvYmoKCjUgMCBvYmoKPDwKICAvTGVuZ3RoIDM5Cj4+CnN0cmVhbQpCVEQKL0YxIDE4IFRmCjAgNTAgVGQKKEhlbGxvIFdvcmxkKSBUagpFVAplbmRzdHJlYW0KZW5kb2JqCgp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTAgMDAwMDAgbiAKMDAwMDAwMDA2MCAwMDAwMCBuIAowMDAwMDAwMTQ2IDAwMDAwIG4gCjAwMDAwMDAyNjQgMDAwMDAgbiAKMDAwMDAwMDM1MiAwMDAwMCBuIAp0cmFpbGVyCjw8CiAgL1NpemUgNgogIC9Sb290IDEgMCBSCj4+CnN0YXJ0eHJlZgo0NDMKJSVFT0YK"
    
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        tmp.write(base64.b64decode(pdf_base64))
        pdf_path = tmp.name

    metadata = {
        "userId": "user123",
        "lectureId": "lec123",
        "semesterId": "sem123",
        "subjectId": "sub123",
        "title": "Test Lecture"
    }

    # Instead of an actual URL, we pass a fake URL but since requests.get is used, 
    # we need to mock it or use a file URL. Wait, requests.get doesn't support file:// by default.
    # We will temporarily mock requests.get in document_service to just return the file content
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
    
    # Mock vectorstore
    class MockVectorStore:
        def add_documents(self, chunks):
            print("MOCK QDRANT: Successfully inserted chunks into Qdrant collection!")
            pass
            
    import app.langchain.vectorstore
    def mock_get_vectorstore():
        return MockVectorStore()
    app.langchain.ingestion.get_vectorstore = mock_get_vectorstore

    print("Running process_document...")
    result = await process_document("lec123", "http://fakeurl.com/test.pdf", metadata)
    
    print("\n--- TEST RESULTS ---")
    print(f"Number of pages loaded: {result['pages']}")
    print(f"Vectorization Status: {result['vectorizationStatus']}")
    print(f"Chunks created (from result): {result['chunkCount']}")
    print("--------------------")

if __name__ == "__main__":
    asyncio.run(main())
