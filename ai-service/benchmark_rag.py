import asyncio
import time
import httpx
import json

API_URL = "http://localhost:8000/api/v1/chat/stream"

QUERIES = [
    {"query": "What is gradient descent?", "lectureId": "12345"},
    {"query": "Explain theorem 3.4.", "lectureId": "12345"},
    {"query": "Non-existent concept gibberish.", "lectureId": "12345"}
]

async def run_benchmark():
    print("Starting RAG Benchmark Suite...")
    
    total_retrieval_ms = 0
    total_rerank_ms = 0
    total_generation_ms = 0
    successful_runs = 0
    
    async with httpx.AsyncClient() as client:
        for idx, q in enumerate(QUERIES):
            print(f"\n--- Test {idx+1}: '{q['query']}' ---")
            payload = {
                "query": q["query"],
                "filters": {"lectureId": q["lectureId"]}
            }
            
            t0 = time.time()
            try:
                # We use stream=True to process SSE
                async with client.stream("POST", API_URL, json=payload, timeout=30.0) as response:
                    if response.status_code != 200:
                        print(f"Error: Server returned status {response.status_code}")
                        continue
                        
                    full_text = ""
                    sources = []
                    
                    async for line in response.aiter_lines():
                        if line:
                            try:
                                data = json.loads(line)
                                if data["type"] == "chunk":
                                    full_text += data["content"]
                                    print(data["content"], end="", flush=True)
                                elif data["type"] == "sources":
                                    sources = data["data"]
                            except json.JSONDecodeError:
                                pass
                                
                    t1 = time.time()
                    total_time_ms = (t1 - t0) * 1000
                    
                    print("\n\n[Benchmark Results]")
                    print(f"Total Time: {total_time_ms:.2f} ms")
                    print(f"Sources Used: {len(sources)}")
                    
                    # In a real environment with metrics exposed, we'd capture them.
                    # For now, we record the end-to-end time.
                    total_generation_ms += total_time_ms
                    successful_runs += 1
                    
            except Exception as e:
                print(f"Connection failed: {e}. Is the FastAPI server running?")
                return

    if successful_runs > 0:
        avg_time = total_generation_ms / successful_runs
        print(f"\n--- Summary ---")
        print(f"Average End-to-End Latency: {avg_time:.2f} ms")

if __name__ == "__main__":
    asyncio.run(run_benchmark())
