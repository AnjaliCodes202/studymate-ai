"""
Verification suite for liveness and readiness (technical debt AI-7).

WHAT IT VALIDATES
    That `/health` reports whether the process is up, that `/ready` reports
    whether the service can actually work, and that these are not the same
    question answered twice.

    Before AI-7 both returned a static literal. `/ready` claimed the service
    was ready whether or not Qdrant was reachable -- and Qdrant is the one
    dependency without which it cannot work at all, since every retrieval and
    every ingestion path goes through the vector store.

HOW IT IS ASSERTED
    Through FastAPI's TestClient against the real application, with the Qdrant
    client class replaced at the point `health.py` uses it. That is the only
    thing faked: the routing, the dependency wiring, the status codes and the
    response bodies are all the real ones.

    Substituting the client rather than the report function is deliberate. A
    fake `readiness_report` would let the endpoint stop calling it and still
    pass, which is the mistake this suite exists to catch.

WHAT IT DELIBERATELY DOES NOT COVER
    Whether Qdrant itself behaves. That is Qdrant's problem, and the Docker-
    level check in `tests/e2e/` proves the real wiring against a real container.

    Ollama. It is not in the deployed stack, is needed only for generation, and
    must never make readiness fail -- which is asserted here as a property.

WHICH PUBLIC APIS IT PROTECTS
    app/health.py  -> readiness_report
    app/main.py    -> GET /health, GET /ready

WHEN TO RUN IT
    After changing either endpoint or the dependency classification.

    Run from the ai-service directory:  python test_health_readiness.py
    Exits 0 when everything passes, 1 otherwise.
"""

import sys

from fastapi.testclient import TestClient

import app.health as health_module
from app.config.llm_settings import llm_settings
from app.main import app

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


class _Collection:
    def __init__(self, name):
        self.name = name


class _Collections:
    def __init__(self, names):
        self.collections = [_Collection(n) for n in names]


def fake_qdrant(names=None, error=None, record=None):
    """A stand-in for QdrantClient that either answers or raises."""
    class Fake:
        def __init__(self, *args, **kwargs):
            if record is not None:
                record.append(kwargs)

        def get_collections(self):
            if error is not None:
                raise error
            return _Collections(names or [])
    return Fake


client = TestClient(app)


def main():
    print("\nAI-7 - liveness and readiness report the truth\n")

    real_client = health_module.QdrantClient
    try:
        # -------------------------------------------------------------------
        print("1. Liveness is cheap and consults nothing")

        # Qdrant is broken for the whole of this section. Liveness must not care.
        health_module.QdrantClient = fake_qdrant(error=ConnectionError("qdrant is down"))

        response = client.get("/health")
        check("GET /health answers 200 while a dependency is down",
              response.status_code == 200, str(response.status_code))
        check("it reports healthy", response.json() == {"status": "healthy"},
              str(response.json()))
        check("it does not report on dependencies",
              "required" not in response.json() and "optional" not in response.json(),
              str(response.json()))

        # -------------------------------------------------------------------
        print("\n2. Readiness fails when Qdrant is unreachable")

        response = client.get("/ready")
        body = response.json()
        check("GET /ready answers 503", response.status_code == 503, str(response.status_code))
        check("it does NOT claim to be ready", body.get("status") != "ready", str(body.get("status")))
        check("it says not_ready", body.get("status") == "not_ready", str(body.get("status")))
        check("the ready flag is false", body.get("ready") is False, str(body.get("ready")))
        check("it names qdrant as the failing dependency",
              body.get("required", {}).get("qdrant", {}).get("ok") is False,
              str(body.get("required")))
        check("it reports why", "error" in body.get("required", {}).get("qdrant", {}),
              str(body.get("required")))
        check("the reason names the exception",
              "ConnectionError" in str(body.get("required", {}).get("qdrant", {}).get("error")),
              str(body.get("required", {}).get("qdrant", {}).get("error")))

        # -------------------------------------------------------------------
        print("\n3. Readiness succeeds when Qdrant answers")

        recorded = []
        health_module.QdrantClient = fake_qdrant(
            names=[llm_settings.QDRANT_COLLECTION, "other"], record=recorded)

        response = client.get("/ready")
        body = response.json()
        check("GET /ready answers 200", response.status_code == 200, str(response.status_code))
        check("it reports ready", body.get("status") == "ready", str(body.get("status")))
        check("the ready flag is true", body.get("ready") is True, str(body.get("ready")))
        check("qdrant is reported ok",
              body.get("required", {}).get("qdrant", {}).get("ok") is True,
              str(body.get("required")))
        check("it reports how many collections were seen",
              body.get("required", {}).get("qdrant", {}).get("collections") == 2,
              str(body.get("required")))
        check("it reports whether the expected collection exists",
              body.get("required", {}).get("qdrant", {}).get("expected_collection_present") is True,
              str(body.get("required")))

        # The probe must not reuse the process-wide cached client, which would
        # report a stale success long after Qdrant went away.
        check("the probe builds a client with a short timeout",
              recorded and recorded[0].get("timeout") == health_module.PROBE_TIMEOUT_SECONDS,
              str(recorded))
        check("the timeout is genuinely short",
              0 < health_module.PROBE_TIMEOUT_SECONDS <= 10,
              str(health_module.PROBE_TIMEOUT_SECONDS))

        # -------------------------------------------------------------------
        print("\n4. A missing collection is reported, not treated as failure")

        health_module.QdrantClient = fake_qdrant(names=["something-else"])
        response = client.get("/ready")
        body = response.json()
        check("Qdrant answering is enough to be ready", response.status_code == 200,
              str(response.status_code))
        check("but the missing collection is reported honestly",
              body["required"]["qdrant"]["expected_collection_present"] is False,
              str(body["required"]["qdrant"]))

        # -------------------------------------------------------------------
        print("\n5. Optional dependencies can never make the service unready")

        health_module.QdrantClient = fake_qdrant(names=[llm_settings.QDRANT_COLLECTION])

        # Ollama is not in the deployed stack. Pointing the LLM at an address
        # nothing is listening on must change nothing about readiness.
        original_llm_url = llm_settings.QWEN_BASE_URL
        llm_settings.QWEN_BASE_URL = "http://127.0.0.1:9/v1"
        try:
            response = client.get("/ready")
            body = response.json()
            check("an unreachable LLM does not make the service unready",
                  response.status_code == 200 and body["ready"] is True,
                  f"{response.status_code} {body.get('ready')}")
            check("the LLM is reported as optional and unprobed",
                  body["optional"]["llm"]["probed"] is False, str(body["optional"]["llm"]))
            check("its configured address is reported",
                  body["optional"]["llm"]["configured_base_url"] == "http://127.0.0.1:9/v1",
                  str(body["optional"]["llm"]))
        finally:
            llm_settings.QWEN_BASE_URL = original_llm_url

        # The expensive one. A probe that loaded the embedding model would cost
        # hundreds of megabytes and seconds per call.
        import app.langchain.embeddings as embeddings_module
        was_loaded = embeddings_module._embeddings
        embeddings_module._embeddings = None
        try:
            response = client.get("/ready")
            check("the embedding model is reported as not loaded",
                  response.json()["optional"]["embedding_model"]["state"] == "not_loaded",
                  str(response.json()["optional"]["embedding_model"]))
            check("and the probe did NOT load it",
                  embeddings_module._embeddings is None,
                  "a readiness probe loaded the embedding model")
        finally:
            embeddings_module._embeddings = was_loaded

        # -------------------------------------------------------------------
        print("\n6. The endpoints are deterministic and unauthenticated")

        health_module.QdrantClient = fake_qdrant(names=[llm_settings.QDRANT_COLLECTION])
        first = client.get("/ready")
        second = client.get("/ready")
        check("two consecutive readiness calls agree",
              first.status_code == second.status_code
              and first.json()["ready"] == second.json()["ready"],
              f"{first.status_code} then {second.status_code}")

        health_module.QdrantClient = fake_qdrant(error=TimeoutError("timed out"))
        down = client.get("/ready")
        check("readiness flips when the dependency does",
              down.status_code == 503 and first.status_code == 200,
              f"up={first.status_code} down={down.status_code}")

        # SEC-10 protects /api/v1/*; the probes are deliberately outside it, so
        # that probing liveness does not require the shared secret.
        health_module.QdrantClient = fake_qdrant(names=[llm_settings.QDRANT_COLLECTION])
        check("liveness needs no token", client.get("/health").status_code == 200)
        check("readiness needs no token", client.get("/ready").status_code == 200)
        check("a protected route still does",
              client.post("/api/v1/quiz/generate", json={}).status_code == 401,
              str(client.post("/api/v1/quiz/generate", json={}).status_code))

        # -------------------------------------------------------------------
        print("\n7. Neither endpoint is static any more")

        # The regression this suite exists for: a static implementation cannot
        # satisfy both of these at once.
        health_module.QdrantClient = fake_qdrant(names=[llm_settings.QDRANT_COLLECTION])
        up_status = client.get("/ready").status_code
        health_module.QdrantClient = fake_qdrant(error=ConnectionError("down"))
        down_status = client.get("/ready").status_code
        check("readiness returns different statuses for different dependency states",
              up_status == 200 and down_status == 503,
              f"{up_status} vs {down_status}")

    finally:
        health_module.QdrantClient = real_client

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
