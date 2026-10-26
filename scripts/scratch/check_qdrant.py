import requests
import json

base_url = "http://localhost:6333/collections/studymate_knowledge_base_v2"

print("All Qdrant Payloads:")
r2 = requests.post(f"{base_url}/points/scroll", json={"limit": 10, "with_payload": True})
if r2.status_code == 200:
    pts = r2.json().get('result', {}).get('points', [])
    for p in pts:
        print(json.dumps(p['payload'], indent=2))
