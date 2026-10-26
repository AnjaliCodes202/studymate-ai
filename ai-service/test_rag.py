import asyncio
import logging
import psutil
from app.langchain.ingestion import ingest_transcript
from app.langchain.retriever import get_retriever
from app.langchain.vectorstore import get_vectorstore

logging.basicConfig(level=logging.INFO)

def main():
    print("=== 4. Chunk counts before and after splitting ===")
    print("Ingesting Lecture A...")
    ingest_transcript(
        transcript_segments=[
            {"start": 0.0, "end": 5.0, "text": "This is lecture A part one."},
            {"start": 5.0, "end": 10.0, "text": "Lecture A continues with more content about astrophysics."}
        ],
        metadata={"lecture_id": "lecture_a", "video_id": "vid_a"}
    )
    
    print("\nIngesting Lecture B...")
    ingest_transcript(
        transcript_segments=[
            {"start": 0.0, "end": 5.0, "text": "This is lecture B part one."},
            {"start": 5.0, "end": 10.0, "text": "Lecture B continues with completely different content about biology."}
        ],
        metadata={"lecture_id": "lecture_b", "video_id": "vid_b"}
    )
    
    print("\n=== 2. One retrieval result before reranking (BASE MMR) ===")
    vectorstore = get_vectorstore()
    from qdrant_client.http import models
    # We will just use the base vectorstore to show before reranking
    base_retriever = vectorstore.as_retriever(
        search_type="mmr", 
        search_kwargs={"k": 5, "fetch_k": 20, "lambda_mult": 0.5, "filter": models.Filter(must=[models.FieldCondition(key="metadata.lecture_id", match=models.MatchValue(value="lecture_a"))])}
    )
    base_docs = base_retriever.invoke("astrophysics")
    for idx, doc in enumerate(base_docs):
        print(f"Base Result {idx+1}: {doc.page_content} (lecture_id: {doc.metadata.get('lecture_id')})")
        
    print("\n=== 3. One retrieval result after reranking (AND RAM CONSUMPTION) ===")
    ram_before = psutil.virtual_memory().available / (1024 * 1024)
    print(f"RAM Before Reranker load: {ram_before:.2f} MB")
    
    retriever = get_retriever(lecture_id="lecture_a")
    docs = retriever.invoke("astrophysics")
    
    ram_after = psutil.virtual_memory().available / (1024 * 1024)
    print(f"RAM After Reranker load: {ram_after:.2f} MB")
    
    for idx, doc in enumerate(docs):
        print(f"Reranked Result {idx+1}: {doc.page_content} (lecture_id: {doc.metadata.get('lecture_id')}, timestamps: {doc.metadata.get('start_timestamp')} - {doc.metadata.get('end_timestamp')})")

    print("\n=== 1. One stored Qdrant payload ===")
    import requests, json
    r = requests.post("http://localhost:6333/collections/studymate_knowledge_base_v2/points/scroll", json={"limit": 1})
    if r.status_code == 200:
        point = r.json()['result']['points'][0]
        print(json.dumps(point['payload'], indent=2))
        
if __name__ == "__main__":
    main()
