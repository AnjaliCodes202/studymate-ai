import sys
import asyncio
sys.path.append(r"C:\Users\KIIT0001\Desktop\project\Study Budy\ai-service\app")

from services.retrieval.retrieval_service import retrieval_service
from api.retrieval import RetrievalRequest

async def test():
    try:
        req = RetrievalRequest(query="What is the test lecture about?", top_k=5, fetch_k=30)
        res = await retrieval_service.retrieve_and_rerank(req)
        print("Success")
    except Exception as e:
        import traceback; traceback.print_exc()

asyncio.run(test())
