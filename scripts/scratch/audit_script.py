import sys
import os
sys.path.append(os.path.join(os.path.dirname(__file__), "app"))

import logging
logging.basicConfig(level=logging.INFO)

from app.langchain.vectorstore import get_vectorstore
from app.langchain.reranker import get_reranker
from app.langchain.ingestion import ingest_document

def run_audit():
    print("=== STARTING LANGCHAIN AUDIT ===")
    
    print("\n--- 1. INGESTING TEST DATA FOR LECTURE A AND B ---")
    ingest_document("This chunk is explicitly from lecture A. It discusses the sun.", {"lecture_id": "lecture_a"})
    ingest_document("This chunk is explicitly from lecture B. It discusses the moon.", {"lecture_id": "lecture_b"})
    
    vectorstore = get_vectorstore()
    
    print("\n--- 2. RAW RETRIEVAL (BEFORE RERANKING) ---")
    query = "What does the text say about the sun and the moon?"
    # Using base retriever
    base_retriever = vectorstore.as_retriever(search_kwargs={"k": 5})
    raw_docs = base_retriever.invoke(query)
    print(f"Query: {query}")
    print(f"Raw retrieved documents count: {len(raw_docs)}")
    for i, d in enumerate(raw_docs):
        print(f"  Doc {i+1}: {d.page_content} | Metadata: {d.metadata}")
        
    print("\n--- 3. RERANKED RETRIEVAL (AFTER RERANKING) ---")
    from langchain.retrievers import ContextualCompressionRetriever
    reranker = get_reranker()
    compression_retriever = ContextualCompressionRetriever(
        base_compressor=reranker,
        base_retriever=base_retriever
    )
    reranked_docs = compression_retriever.invoke(query)
    print(f"Reranked retrieved documents count: {len(reranked_docs)}")
    for i, d in enumerate(reranked_docs):
        print(f"  Doc {i+1}: {d.page_content[:150]} | Metadata: {d.metadata}")
        
    print("\n--- 4. METADATA FILTERING VERIFICATION ---")
    query_filter = "moon"
    filter_kwargs = {"lecture_id": "lecture_a"}
    
    from qdrant_client.http import models
    must_conditions = [
        models.FieldCondition(
            key="metadata.lecture_id",
            match=models.MatchValue(value="lecture_a")
        )
    ]
    filter_retriever = vectorstore.as_retriever(
        search_kwargs={
            "k": 5,
            "filter": models.Filter(must=must_conditions)
        }
    )
    filtered_docs = filter_retriever.invoke("What does the text say about the sun and the moon?")
    print(f"Querying with lecture_id=lecture_a. Expected only lecture_a chunks.")
    print(f"Retrieved documents count: {len(filtered_docs)}")
    
    for i, d in enumerate(filtered_docs):
        print(f"  Doc {i+1}: {d.page_content} | Metadata: {d.metadata}")
        if d.metadata.get("lecture_id") == "lecture_b":
            print("  [ERROR] Found a chunk from lecture_b!")
            
    print("\n=== AUDIT COMPLETE ===")

if __name__ == "__main__":
    run_audit()
