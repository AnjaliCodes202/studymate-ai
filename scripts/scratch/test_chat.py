import requests
import json

url = "http://localhost:8000/api/v1/chat/stream"

payload = {
    "query": "What topics are discussed in this lecture?",
    "filters": {
        "lectureId": "lecture_a"
    },
    "stream": True
}

print("=== REQUEST PAYLOAD ===")
print(json.dumps(payload, indent=2))

print("\n=== RESPONSE STREAM ===")
try:
    with requests.post(url, json=payload, stream=True) as r:
        for line in r.iter_lines():
            if line:
                decoded = line.decode('utf-8')
                data = json.loads(decoded)
                if data.get("type") == "sources":
                    print("\n--- RETRIEVED SOURCES (CHUNKS) ---")
                    for i, source in enumerate(data.get("data", [])):
                        print(f"Doc {i+1}:")
                        print(f"Text: {source['text'][:150]}...")
                        print(f"Metadata: {source['metadata']}\n")
                elif data.get("type") == "chunk":
                    print(data.get("content", ""), end="", flush=True)
                elif data.get("type") == "done":
                    print("\n[STREAM COMPLETE]")
except Exception as e:
    print(f"Error: {e}")
