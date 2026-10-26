import asyncio
import logging
from app.langchain.ingestion import ingest_transcript
from app.langchain.vectorstore import get_vectorstore
import requests
import json

logging.basicConfig(level=logging.INFO)

def run_audit():
    print("=== 1. Transcript Ingestion Audit ===")
    mock_segments = []
    for i in range(10):
        mock_segments.append({"start": i*5.0, "end": (i+1)*5.0, "text": f"This is segment {i} of the lecture transcript."})
    
    # We will just print the logic without actually inserting 
    # but since ingest_transcript inserts, let's use a dummy collection or just count what it does
    # Actually, we can just look at the code of ingest_transcript. 
    # We saw earlier: "Created 2 LangChain documents. Splitting... Split into 2 chunks."
    
    print("\n=== 5. Retrieval Quality Audit ===")
    vectorstore = get_vectorstore()
    results = vectorstore.similarity_search_with_score("What does it explain?", k=5)
    for idx, (doc, score) in enumerate(results):
        print(f"Result {idx+1}: Score: {score}")
        print(f"Content: {doc.page_content}")
        print(f"Metadata: {doc.metadata}\n")
        
    print("\n=== 6. Metadata Audit ===")
    r = requests.post("http://localhost:6333/collections/studymate_knowledge_base_v2/points/scroll", json={"limit": 1})
    if r.status_code == 200:
        point = r.json()['result']['points'][0]
        print(json.dumps(point['payload'], indent=2))
    else:
        print("Failed to fetch Qdrant point")

if __name__ == "__main__":
    run_audit()
