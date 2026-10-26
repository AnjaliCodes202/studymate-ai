"""
End-to-end summary pipeline test.
Runs INSIDE the ai-service container to avoid port mapping issues.

Validates:
  1. The AI service returns HTTP 200 with status='success'
  2. The structuredSummary JSON has exactly the keys the Mongoose schema expects
  3. Each nested object has the correct sub-keys
"""

import requests
import json
import sys
import time
import os

AI_SERVICE_URL = "http://localhost:8000"
TOKEN = os.environ.get("GATEWAY_SERVICE_TOKEN", "")
HEADERS = {"Authorization": f"Bearer {TOKEN}"} if TOKEN else {}

# Tiny lecture text - small enough for one LLM call, no map-reduce needed
SAMPLE_TEXT = (
    "Binary Search is a divide-and-conquer algorithm used to find an element "
    "in a sorted array. It works by repeatedly halving the search interval. "
    "Algorithm steps: 1. Compare the target with the middle element. "
    "2. If the target equals the middle element, return its index. "
    "3. If the target is smaller, search the left half. "
    "4. If the target is larger, search the right half. "
    "Time complexity: O(log n). Space complexity: O(1) for iterative, "
    "O(log n) for recursive. "
    "A related concept is Linear Search, which checks every element "
    "sequentially with time complexity O(n)."
)

EXPECTED_TOP_KEYS = {"overview", "keyConcepts", "terminologies", "examTopics"}
EXPECTED_KEY_CONCEPT_KEYS = {"category", "title", "description"}
EXPECTED_TERMINOLOGY_KEYS = {"term", "definition"}
EXPECTED_EXAM_TOPIC_KEYS = {"topic", "importance", "historicalAppearance"}


def main():
    print("=" * 60)
    print("STEP 1: Health check")
    try:
        r = requests.get(f"{AI_SERVICE_URL}/health", timeout=5)
        assert r.status_code == 200, f"Health check failed: {r.status_code}"
        print("  [OK] AI service is healthy")
    except Exception as e:
        print(f"  [FAIL] AI service unreachable: {e}")
        sys.exit(1)

    print()
    print("STEP 2: Calling /api/v1/summary/generate with tiny sample text")
    print(f"  Text length: {len(SAMPLE_TEXT)} chars")
    start = time.time()

    try:
        r = requests.post(
            f"{AI_SERVICE_URL}/api/v1/summary/generate",
            json={"text": SAMPLE_TEXT, "source_type": "lecture"},
            headers=HEADERS,
            timeout=600,
        )
    except Exception as e:
        print(f"  [FAIL] Request failed: {e}")
        sys.exit(1)

    elapsed = time.time() - start
    print(f"  Response received in {elapsed:.1f}s (HTTP {r.status_code})")

    if r.status_code != 200:
        print(f"  [FAIL] Non-200 response: {r.text[:500]}")
        sys.exit(1)
    print("  [OK] HTTP 200 OK")

    print()
    print("STEP 3: Validating response JSON")
    data = r.json()

    if data.get("status") != "success":
        print(f"  [FAIL] status is '{data.get('status')}', expected 'success'")
        print(f"     message: {data.get('message')}")
        sys.exit(1)
    print("  [OK] status = 'success'")

    summary = data.get("structuredSummary")
    if not summary:
        print("  [FAIL] structuredSummary is missing or empty")
        print(f"     Full response: {json.dumps(data, indent=2)[:500]}")
        sys.exit(1)

    actual_keys = set(summary.keys())
    missing = EXPECTED_TOP_KEYS - actual_keys
    extra = actual_keys - EXPECTED_TOP_KEYS
    if missing:
        print(f"  [FAIL] Missing top-level keys: {missing}")
        print(f"     Got keys: {actual_keys}")
        print(f"     Full summary: {json.dumps(summary, indent=2, ensure_ascii=False)[:800]}")
        sys.exit(1)
    print(f"  [OK] Top-level keys present: {sorted(EXPECTED_TOP_KEYS)}")
    if extra:
        print(f"  [WARN] Extra keys (will be dropped by Mongoose): {extra}")

    overview = summary.get("overview", "")
    if not isinstance(overview, str) or len(overview) < 10:
        print(f"  [FAIL] overview is too short or wrong type: {repr(overview)[:200]}")
        sys.exit(1)
    print(f"  [OK] overview: \"{overview[:80]}...\"")

    kc = summary.get("keyConcepts", [])
    if not isinstance(kc, list) or len(kc) == 0:
        print("  [FAIL] keyConcepts is empty or not a list")
        sys.exit(1)
    for i, item in enumerate(kc):
        item_keys = set(item.keys())
        missing_sub = EXPECTED_KEY_CONCEPT_KEYS - item_keys
        if missing_sub:
            print(f"  [FAIL] keyConcepts[{i}] missing keys: {missing_sub} (got {item_keys})")
            sys.exit(1)
    print(f"  [OK] keyConcepts: {len(kc)} items, all have category/title/description")

    terms = summary.get("terminologies", [])
    if not isinstance(terms, list) or len(terms) == 0:
        print("  [FAIL] terminologies is empty or not a list")
        sys.exit(1)
    for i, item in enumerate(terms):
        item_keys = set(item.keys())
        missing_sub = EXPECTED_TERMINOLOGY_KEYS - item_keys
        if missing_sub:
            print(f"  [FAIL] terminologies[{i}] missing keys: {missing_sub} (got {item_keys})")
            sys.exit(1)
    print(f"  [OK] terminologies: {len(terms)} items, all have term/definition")

    et = summary.get("examTopics", [])
    if not isinstance(et, list) or len(et) == 0:
        print("  [FAIL] examTopics is empty or not a list")
        sys.exit(1)
    for i, item in enumerate(et):
        if isinstance(item, str):
            print(f"  [FAIL] examTopics[{i}] is a plain string, expected object with topic/importance/historicalAppearance")
            sys.exit(1)
        item_keys = set(item.keys())
        missing_sub = EXPECTED_EXAM_TOPIC_KEYS - item_keys
        if missing_sub:
            print(f"  [FAIL] examTopics[{i}] missing keys: {missing_sub} (got {item_keys})")
            sys.exit(1)
    print(f"  [OK] examTopics: {len(et)} items, all have topic/importance/historicalAppearance")

    print()
    print("=" * 60)
    print("ALL CHECKS PASSED -- Summary pipeline is working correctly!")
    print(f"   Model: {data.get('model', 'unknown')}")
    print(f"   Time:  {elapsed:.1f}s")
    print("=" * 60)

    print()
    print("Full structured summary:")
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
