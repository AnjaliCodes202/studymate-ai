"""
Verification suite for retrieval metrics (technical debt DEP-8).

WHAT IT VALIDATES
    That the numbers the retrieval pipeline measures actually reach the log
    output, and that no observability infrastructure has been added to this
    project without a decision.

    The register recorded DEP-8 as "metrics are emitted for a collector that
    does not exist", and said the instrumentation was already done. Verifying it
    showed something worse: **the metrics were never emitted at all.** They were
    passed only as `extra={...}`, which attaches them to the LogRecord, and
    `app/main.py` configures logging with `logging.basicConfig`, whose default
    format renders `%(levelname)s:%(name)s:%(message)s` and drops every
    attribute. The line that reached the log was:

        INFO:app.langchain.reranker:RAG Retrieval Pipeline Completed

    A collector attached to that stream would have received no measurements. The
    work of timing and counting was done on every retrieval and thrown away.

HOW IT IS ASSERTED
    By calling the real logging helper with a handler attached to the real
    logger, using the same formatter `basicConfig` installs, and reading what
    comes out. If a value is not in the captured text, it did not reach the log
    -- which is exactly the condition that went unnoticed.

    Nothing is mocked except the handler that captures the output.

WHAT IT DELIBERATELY DOES NOT COVER
    Whether reranking produces good results. That is `Phase 4`'s and
    `test_chains.py`'s.

    Whether a collector consumes the lines. There is no collector, by decision,
    and section 3 asserts that decision is still in force rather than assuming
    it.

WHICH PUBLIC APIS IT PROTECTS
    app/langchain/reranker.py -> _log_rerank_metrics

WHEN TO RUN IT
    After changing what retrieval measures or how it logs.

    Run from the ai-service directory:  python test_retrieval_metrics.py
    Exits 0 when everything passes, 1 otherwise.
"""

import io
import logging
import os
import sys

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


# Exactly what app/main.py does, before importing anything that logs.
logging.basicConfig(level=logging.INFO)

import app.langchain.reranker as reranker  # noqa: E402

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def capture(**kwargs):
    """Runs the real helper and returns (rendered line, LogRecord)."""
    buffer = io.StringIO()
    handler = logging.StreamHandler(buffer)
    # The same formatter logging.basicConfig installs. Using a richer one here
    # would prove something about a formatter this project does not configure.
    handler.setFormatter(logging.Formatter(logging.BASIC_FORMAT))

    records = []

    class Capture(logging.Handler):
        def emit(self, record):
            records.append(record)

    capture_handler = Capture()
    reranker.logger.addHandler(handler)
    reranker.logger.addHandler(capture_handler)
    reranker.logger.setLevel(logging.INFO)
    try:
        reranker._log_rerank_metrics(**kwargs)
    finally:
        reranker.logger.removeHandler(handler)
        reranker.logger.removeHandler(capture_handler)

    return buffer.getvalue(), (records[0] if records else None)


SAMPLE = dict(
    query="what is gradient descent",   # 24 characters
    retrieved_count=20,
    reranked_count=5,
    rerank_latency_ms=12.345,
    model_name="cross-encoder/ms-marco-MiniLM-L-6-v2",
    fallback_activated=False,
    total_pipeline_latency_ms=98.765,
)


def main():
    print("\nDEP-8 - the numbers retrieval measures actually reach the log\n")

    # -----------------------------------------------------------------------
    print("1. Every measured value appears in the emitted line")

    line, record = capture(**SAMPLE)
    check("a line was emitted", bool(line.strip()), repr(line))
    check("it still identifies the event",
          "RAG Retrieval Pipeline Completed" in line, line.strip())

    # The regression this exists for. Each of these was computed and discarded.
    for label, fragment in [
        ("the retrieved count", "retrieved_documents=20"),
        ("the reranked count", "reranked_documents=5"),
        ("the rerank latency", "rerank_latency_ms=12.35"),
        ("the model identity", "model_name=cross-encoder/ms-marco-MiniLM-L-6-v2"),
        ("whether fallback activated", "fallback_activated=False"),
        ("the total pipeline latency", "total_pipeline_latency_ms=98.77"),
        ("the query length", "query_length=24"),
    ]:
        check(f"{label} reaches the log", fragment in line, line.strip())

    # -----------------------------------------------------------------------
    print("\n2. The values are the measurements, not placeholders")

    other, _ = capture(**{**SAMPLE, "retrieved_count": 7, "reranked_count": 3,
                          "fallback_activated": True})
    check("a different retrieved count produces a different line",
          "retrieved_documents=7" in other and "retrieved_documents=20" not in other,
          other.strip())
    check("fallback activation is reported when it happens",
          "fallback_activated=True" in other, other.strip())
    check("the two lines differ", line.strip() != other.strip())

    # Latency is rounded to 2dp, which is what the caller's `round` intends.
    rounded, _ = capture(**{**SAMPLE, "rerank_latency_ms": 1.239, "total_pipeline_latency_ms": 2.341})
    check("latencies are rounded to two decimals",
          "rerank_latency_ms=1.24" in rounded and "total_pipeline_latency_ms=2.34" in rounded,
          rounded.strip())

    # A long query must not be logged verbatim -- only its length is recorded,
    # and a student's question is their content.
    private, _ = capture(**{**SAMPLE, "query": "what did professor Smith say about my failing grade"})
    check("the query text itself is never logged",
          "professor Smith" not in private and "failing grade" not in private, private.strip())
    check("only its length is recorded", "query_length=51" in private, private.strip())

    # -----------------------------------------------------------------------
    print("\n3. The fields are still on the record for a structured handler")

    check("the record carries the fields as attributes",
          record is not None and getattr(record, "retrieved_documents", None) == 20,
          str(getattr(record, "retrieved_documents", None)))
    check("as typed values, not strings",
          record is not None and isinstance(getattr(record, "retrieved_documents", None), int)
          and isinstance(getattr(record, "fallback_activated", None), bool),
          f"{type(getattr(record, 'retrieved_documents', None))}")
    check("the model identity is on the record too",
          record is not None and getattr(record, "model_name", None) == SAMPLE["model_name"])

    # -----------------------------------------------------------------------
    print("\n4. No observability stack has appeared without a decision")

    # DEP-8 was closed by making the existing measurements usable, NOT by adding
    # Prometheus or Grafana. Monitoring is deferred by decision (07-deployment.md),
    # and this asserts nobody has quietly reversed that.
    def read(*parts):
        path = os.path.join(PROJECT_ROOT, *parts)
        return open(path, encoding="utf-8").read() if os.path.exists(path) else ""

    compose = read("docker-compose.yml")
    check("the deployment file was found", len(compose) > 500, str(len(compose)))
    for absent in ["prometheus", "grafana", "prom/", "scrape_configs"]:
        check(f"the deployment declares no {absent}", absent not in compose.lower())

    requirements = read("ai-service", "requirements.txt")
    check("the requirements file was found", len(requirements) > 100, str(len(requirements)))
    check("no prometheus client is declared", "prometheus" not in requirements.lower(), requirements[:120])

    package = read("backend", "package.json")
    check("the gateway manifest was found", len(package) > 100, str(len(package)))
    check("no prom-client is declared", "prom-client" not in package, package[:120])

    for config in ["prometheus.yml", "prometheus.yaml", "grafana"]:
        check(f"no {config} configuration exists",
              not os.path.exists(os.path.join(PROJECT_ROOT, config)))

    # -----------------------------------------------------------------------
    print("\n5. The source no longer claims a collector consumes this")

    source = open(os.path.join(PROJECT_ROOT, "ai-service", "app", "langchain", "reranker.py"),
                  encoding="utf-8").read()
    check("the helper builds the message from the fields",
          'f"{key}={value}"' in source, "the fields are not rendered into the message")
    check("it still passes them as extra as well",
          "extra=fields" in source, "the record attributes were dropped")

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
