"""Liveness and readiness reporting (technical debt AI-7).

WHY THIS EXISTS
    `/health` and `/ready` both returned a static literal. `/ready` in
    particular claimed the service could work regardless of whether Qdrant was
    reachable, which is the one dependency without which it cannot: every
    retrieval and every ingestion path goes through the vector store.

    A probe that always answers "ready" is worse than no probe. It is trusted.

THE DISTINCTION THIS DRAWS
    liveness   the process is up and serving. Nothing else.
    readiness  the service can actually do its work right now.

    Liveness deliberately does NOT consult a dependency. It is what the
    container healthcheck uses, and a healthcheck that fails because a *peer*
    is down would restart a perfectly healthy process and fix nothing.

WHAT READINESS CHECKS, AND WHAT IT REFUSES TO
    Qdrant is probed, because it is required. The check is a `get_collections()`
    against a client built with a short timeout -- the cheapest call that proves
    the service is actually answering rather than merely accepting a socket.

    The **embedding model is never loaded by a probe**. It is a lazy singleton
    and loading it costs hundreds of megabytes and several seconds; a readiness
    endpoint that did that would be a denial of service against itself. Its
    state is reported if it happens to be loaded already, and never waited for.

    **Ollama is not probed and can never fail readiness.** It is not part of the
    deployed stack at all -- it runs on the host with its own lifecycle -- and
    only generation needs it. Retrieval, ingestion, extraction and indexing all
    work without it. Reporting it as a hard requirement would mark a working
    deployment unready.

    Redis is not checked because this service does not use it. The package is
    declared in requirements.txt and imported by nothing under app/.
"""

import logging
from typing import Any, Dict

from qdrant_client import QdrantClient

from app.config.llm_settings import llm_settings

logger = logging.getLogger(__name__)

# Short on purpose. A readiness probe must answer quickly enough to be polled;
# a dependency that has not responded in this long is not ready by any useful
# definition, whatever it might do given longer.
PROBE_TIMEOUT_SECONDS = 3


def _probe_qdrant() -> Dict[str, Any]:
    """Probes the configured vector backend (Qdrant or Upstash Vector). Never raises."""
    if (llm_settings.VECTOR_PROVIDER or "qdrant").strip().lower() == "upstash":
        try:
            from app.langchain.upstash_vector import UpstashVectorClient

            if not llm_settings.UPSTASH_VECTOR_REST_URL or not llm_settings.UPSTASH_VECTOR_REST_TOKEN:
                return {"ok": False, "error": "ConfigurationError: UPSTASH_VECTOR_REST_URL or TOKEN missing"}
            client = UpstashVectorClient(
                rest_url=llm_settings.UPSTASH_VECTOR_REST_URL,
                rest_token=llm_settings.UPSTASH_VECTOR_REST_TOKEN,
                collection_name=llm_settings.QDRANT_COLLECTION,
                timeout=PROBE_TIMEOUT_SECONDS,
            )
            info = client.info(timeout=PROBE_TIMEOUT_SECONDS)
            return {
                "ok": True,
                "provider": "upstash",
                "vector_count": info.get("vectorCount", 0),
                "dimension": info.get("dimension"),
            }
        except Exception as error:
            logger.warning("Readiness probe: Upstash Vector unreachable (%s)", error)
            return {"ok": False, "provider": "upstash", "error": f"{type(error).__name__}: {error}"}

    url = llm_settings.QDRANT_URL
    try:
        # A dedicated short-timeout client rather than the shared singleton from
        # vectorstore.py. That one is cached for the life of the process, so a
        # probe reusing it would report a stale success long after Qdrant went
        # away -- exactly the failure this item exists to remove.
        if url == ":memory:" or not url.startswith("http"):
            client = QdrantClient(location=url, api_key=llm_settings.QDRANT_API_KEY,
                                  timeout=PROBE_TIMEOUT_SECONDS)
        else:
            client = QdrantClient(url=url, api_key=llm_settings.QDRANT_API_KEY,
                                  timeout=PROBE_TIMEOUT_SECONDS)

        collections = client.get_collections()
        names = [c.name for c in collections.collections]
        return {
            "ok": True,
            "collections": len(names),
            "expected_collection_present": llm_settings.QDRANT_COLLECTION in names,
        }
    except Exception as error:
        # The type and message are useful to an operator and disclose nothing a
        # caller could not already infer from the 503.
        logger.warning("Readiness probe: Qdrant unreachable at %s (%s)", url, error)
        return {"ok": False, "error": f"{type(error).__name__}: {error}"}


def _embeddings_state() -> str:
    """Whether the embedding model is already resident. Never loads it."""
    try:
        from app.langchain import embeddings as embeddings_module
        return "loaded" if embeddings_module._embeddings is not None else "not_loaded"
    except Exception:
        return "unknown"


def readiness_report() -> Dict[str, Any]:
    """The readiness payload, and whether the service is ready.

    Ready means every REQUIRED dependency answered. Optional dependencies are
    reported so an operator can see them, and cannot make the service unready.
    """
    qdrant = _probe_qdrant()

    return {
        "ready": bool(qdrant["ok"]),
        "required": {
            "qdrant": qdrant,
        },
        "optional": {
            # Configured address only. Constructing the client performs no
            # network I/O, so there is nothing here that could be verified
            # without an outbound request this probe deliberately does not make.
            "llm": {
                "configured_base_url": llm_settings.QWEN_BASE_URL,
                "model": llm_settings.QWEN_MODEL_NAME,
                "probed": False,
                "note": "generation only; not required for retrieval or ingestion",
            },
            "embedding_model": {
                "state": _embeddings_state(),
                "note": "lazy-loaded on first use; never loaded by this probe",
            },
        },
    }
