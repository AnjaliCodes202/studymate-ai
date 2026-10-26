"""
Verification suite for retrieval accuracy (technical debt TEST-4).

WHAT IT VALIDATES
    That the retriever accurately retrieves documents directly against a fixed query/document pair.
    The AI service evaluates answers but MMR and Qdrant filtering can fetch the wrong chunks. 
    This test verifies that the retrieval itself (using real embeddings and an in-memory vector store)
    returns the logically correct chunk over irrelevant ones.

WHICH PUBLIC APIS IT PROTECTS
    app.langchain.retriever: get_retriever
    app.langchain.ingestion: ingest_langchain_documents

WHEN TO RUN IT
    After changing retrieval logic, embedding models, or MMR configuration.
    Runs from the ai-service directory: python test_retrieval_accuracy.py
    Exits 0 when everything passes, 1 otherwise.
"""
import os
import sys

# Must force memory store before app imports happen
os.environ["QDRANT_URL"] = ":memory:"

from langchain_core.documents import Document
from app.langchain.ingestion import ingest_langchain_documents
from app.langchain.retriever import get_retriever
import app.langchain.vectorstore as vectorstore

FAILS = []

def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)

def main():
    print("\nTEST-4 - Retrieval accuracy directly against fixed pairs\n")
    
    # Ingest documents
    docs = [
        Document(
            page_content="Gradient descent is a first-order iterative optimization algorithm for finding a local minimum of a differentiable function.",
            metadata={"lecture_id": "lec_math", "user_id": "u1"}
        ),
        Document(
            page_content="Photosynthesis is a process used by plants and other organisms to convert light energy into chemical energy.",
            metadata={"lecture_id": "lec_math", "user_id": "u1"}
        ),
        Document(
            page_content="The history of the Roman Empire covers the political and social events of the Roman state.",
            metadata={"lecture_id": "lec_math", "user_id": "u1"}
        ),
    ]
    
    print("Ingesting fixed documents into memory store...")
    ingest_langchain_documents(docs)
    
    print("\nRetrieving against a fixed query...")
    retriever = get_retriever(lecture_id="lec_math", user_id="u1", k=1)
    query = "How does gradient descent find a local minimum?"
    
    results = retriever.invoke(query)
    
    check("retriever returned results", len(results) > 0, str(len(results)))
    
    if results:
        top_content = results[0].page_content.lower()
        check("top result is about gradient descent", "gradient descent" in top_content, top_content)
        
        # Verify it fetches the relevant doc over irrelevant ones
        found_math = sum(1 for r in results if "gradient" in r.page_content.lower())
        check("retriever fetches relevant docs over irrelevant ones", found_math == 1, f"Found {found_math} math docs. Results: {[r.page_content for r in results]}")

    # Verify filtering
    print("\nVerifying filtering...")
    retriever_wrong_user = get_retriever(lecture_id="lec_math", user_id="u2")
    empty_results = retriever_wrong_user.invoke(query)
    check("retriever obeys user filter", len(empty_results) == 0, str(len(empty_results)))
    
    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0

if __name__ == "__main__":
    sys.exit(main())
