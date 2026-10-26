"""
Verification suite for re-indexing in overwrite mode (technical debt AI-4).

WHAT IT VALIDATES
    That a document re-indexed through the lecture path REPLACES its existing
    vectors instead of adding to them, and that clearing a source's content
    removes what it left behind.

    The ingestion pipeline has always supported overwrite: `IngestionSession`
    carries the flag and `_handle_duplicates_and_purge` issues a filtered delete
    for the source's `lecture_id` + `source_type` before inserting. Only
    `POST /api/v1/video/revectorize` ever set it. `process_document` did not, so
    a lecture could be indexed once and never corrected -- and the store could
    not be rebuilt after loss despite being reproducible.

    The register's other note -- that clearing a source to empty leaves its
    passages indexed -- is NOT closed by AI-4, and section 7 asserts why rather
    than leaving it to be rediscovered. It cannot be expressed as "overwrite with
    nothing": both loaders reject an empty input before the pipeline starts, so
    closing it needs a purge-only operation rather than a flag.

HOW IT IS ASSERTED
    Against a fake Qdrant client that records deletes and upserts, substituted at
    the point the ingestion module resolves it. The pipeline itself -- chunking,
    metadata normalization, point-id derivation, the purge decision -- is the
    real one. What is faked is the store, because asserting against a real Qdrant
    would make this suite need infrastructure the runner must not require.

WHAT IT DELIBERATELY DOES NOT COVER
    Whether the gateway queues the re-index and enforces ownership. That is
    `backend/test_lecture_reindex.js`.

    Embedding quality. Vectors are not compared; what is under test is which
    points exist afterwards.

WHICH PUBLIC APIS IT PROTECTS
    app/langchain/ingestion.py     -> overwrite handling, deterministic ids
    app/services/document_service.py -> that the lecture path can request it
    app/api/lecture.py             -> that the route accepts it

WHEN TO RUN IT
    After changing ingestion, the purge rules, or the lecture processing route.

    Run from the ai-service directory:  python test_reindex_overwrite.py
    Exits 0 when everything passes, 1 otherwise.
"""

import inspect
import os
import sys

from langchain_core.documents import Document

import app.langchain.ingestion as ingestion

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


HERE = os.path.dirname(os.path.abspath(__file__))


class FakeQdrant:
    """Records what the pipeline asks the store to do."""

    def __init__(self, existing_ids=None):
        self.deletes = []
        self.existing = set(existing_ids or [])

    def collection_exists(self, collection_name=None):
        return True

    def delete(self, collection_name=None, points_selector=None):
        self.deletes.append(points_selector)

    def retrieve(self, collection_name=None, ids=None, **kwargs):
        class Record:
            def __init__(self, point_id):
                self.id = point_id
        return [Record(i) for i in (ids or []) if i in self.existing]


class FakeVectorStore:
    def __init__(self):
        self.upserted = []

    def add_documents(self, documents=None, ids=None):
        self.upserted.append({"ids": list(ids or []), "count": len(documents or [])})


def run_ingest(chunks, overwrite, existing_ids=None):
    """Runs the real pipeline against a fake store. Returns (client, store)."""
    client = FakeQdrant(existing_ids)
    store = FakeVectorStore()

    real_client = ingestion.get_qdrant_client
    real_store = ingestion.get_vectorstore
    ingestion.get_qdrant_client = lambda: client
    ingestion.get_vectorstore = lambda: store
    try:
        ingestion.ingest_langchain_documents(chunks)
    finally:
        ingestion.get_qdrant_client = real_client
        ingestion.get_vectorstore = real_store
    return client, store


def docs(count, lecture_id="lec-1", overwrite=False, user_id="user-a", text=None):
    return [
        Document(
            page_content=text or f"Passage {i} about gradient descent and optimization theory. " * 4,
            metadata={
                "lecture_id": lecture_id,
                "source_type": "pdf",
                "overwrite": overwrite,
                "user_id": user_id,
                "subject_id": "sub-1",
            },
        )
        for i in range(count)
    ]


def delete_filter_of(selector):
    """The lecture_id / source_type a FilterSelector targets."""
    conditions = getattr(getattr(selector, "filter", None), "must", []) or []
    return {c.key: c.match.value for c in conditions if hasattr(c, "key")}


def main():
    print("\nAI-4 - re-indexing replaces a source's vectors rather than adding\n")

    # -----------------------------------------------------------------------
    print("1. The lecture path can ask for overwrite at all")

    source = inspect.getsource(ingestion.ingest_langchain_documents)
    check("ingest_langchain_documents reads the overwrite flag",
          "overwrite" in source, source[:200])

    doc_service = open(os.path.join(HERE, "app", "services", "document_service.py"),
                       encoding="utf-8").read()
    check("process_document forwards overwrite into the metadata",
          '"overwrite": bool(metadata.get("overwrite", False))' in doc_service,
          "the lecture path cannot reach overwrite mode")

    route = open(os.path.join(HERE, "app", "api", "lecture.py"), encoding="utf-8").read()
    check("the lecture route accepts overwrite", "overwrite: bool = False" in route, route[:200])
    check("and passes it through", '"overwrite": request.overwrite' in route, route[:200])

    # -----------------------------------------------------------------------
    print("\n2. Overwrite purges the source's existing vectors first")

    client, store = run_ingest(docs(3, overwrite=True), overwrite=True)
    check("a delete was issued", len(client.deletes) == 1, str(len(client.deletes)))

    targeted = delete_filter_of(client.deletes[0]) if client.deletes else {}
    check("it targets this lecture", targeted.get("metadata.lecture_id") == "lec-1", str(targeted))
    check("and only this source type", targeted.get("metadata.source_type") == "pdf", str(targeted))
    # The scoping that keeps one re-index from destroying another lecture.
    check("the delete is scoped, not a wipe",
          len(targeted) == 2 and "metadata.lecture_id" in targeted,
          str(targeted))
    check("the new chunks were then inserted",
          sum(u["count"] for u in store.upserted) == 3,
          str(store.upserted))

    # -----------------------------------------------------------------------
    print("\n3. Without overwrite, nothing is purged")

    client, store = run_ingest(docs(3, overwrite=False), overwrite=False)
    check("no delete was issued", len(client.deletes) == 0, str(len(client.deletes)))
    check("the chunks were still inserted",
          sum(u["count"] for u in store.upserted) == 3, str(store.upserted))

    # -----------------------------------------------------------------------
    print("\n4. Re-indexing does not duplicate identical content")

    # Point ids are a deterministic uuid5 over lecture_id:source_type:index:checksum,
    # so the same content re-ingested lands on the SAME ids and upserts in place.
    first_client, first_store = run_ingest(docs(3, overwrite=True), overwrite=True)
    second_client, second_store = run_ingest(docs(3, overwrite=True), overwrite=True)

    first_ids = [i for u in first_store.upserted for i in u["ids"]]
    second_ids = [i for u in second_store.upserted for i in u["ids"]]
    check("the same content produces the same point ids",
          first_ids == second_ids and len(first_ids) == 3, f"{first_ids} vs {second_ids}")
    check("the ids are unique within a run", len(set(first_ids)) == len(first_ids), str(first_ids))

    # And without overwrite, already-present ids are skipped rather than re-sent.
    dedupe_client, dedupe_store = run_ingest(
        docs(3, overwrite=False), overwrite=False, existing_ids=first_ids)
    resent = sum(u["count"] for u in dedupe_store.upserted)
    check("already-indexed chunks are not re-sent", resent == 0, str(resent))

    # -----------------------------------------------------------------------
    print("\n5. Two lectures never purge each other")

    other_client, _ = run_ingest(docs(2, lecture_id="lec-2", overwrite=True), overwrite=True)
    other_target = delete_filter_of(other_client.deletes[0]) if other_client.deletes else {}
    check("re-indexing lec-2 targets lec-2 only",
          other_target.get("metadata.lecture_id") == "lec-2", str(other_target))
    check("it does not touch lec-1",
          other_target.get("metadata.lecture_id") != "lec-1", str(other_target))

    # Different lectures produce different point ids for identical text, so one
    # cannot overwrite the other's vectors by collision either.
    a_ids = [i for u in run_ingest(docs(2, lecture_id="lec-a", overwrite=True), True)[1].upserted
             for i in u["ids"]]
    b_ids = [i for u in run_ingest(docs(2, lecture_id="lec-b", overwrite=True), True)[1].upserted
             for i in u["ids"]]
    check("identical text in different lectures gets different ids",
          set(a_ids).isdisjoint(set(b_ids)), f"{a_ids} vs {b_ids}")

    # -----------------------------------------------------------------------
    print("\n6. Source metadata survives the re-index")

    class CapturingStore(FakeVectorStore):
        def __init__(self):
            super().__init__()
            self.documents = []

        def add_documents(self, documents=None, ids=None):
            self.documents.extend(documents or [])
            super().add_documents(documents=documents, ids=ids)

    client = FakeQdrant()
    store = CapturingStore()
    real_client, real_store = ingestion.get_qdrant_client, ingestion.get_vectorstore
    ingestion.get_qdrant_client = lambda: client
    ingestion.get_vectorstore = lambda: store
    try:
        ingestion.ingest_langchain_documents(docs(2, overwrite=True, user_id="user-a"))
    finally:
        ingestion.get_qdrant_client, ingestion.get_vectorstore = real_client, real_store

    metas = [d.metadata for d in store.documents]
    check("chunks were captured", len(metas) == 2, str(len(metas)))
    # Without user_id the chunk falls outside every retrieval filter, which is
    # how a re-index would silently make a lecture unsearchable.
    check("the owner survives on every chunk",
          all(m.get("user_id") == "user-a" for m in metas), str(metas[:1]))
    check("the lecture id survives", all(m.get("lecture_id") == "lec-1" for m in metas))
    check("the subject survives", all(m.get("subject_id") == "sub-1" for m in metas))
    check("the source type survives", all(m.get("source_type") == "pdf" for m in metas))
    check("each chunk keeps its position", sorted(m["chunk_index"] for m in metas) == [0, 1],
          str([m.get("chunk_index") for m in metas]))

    # -----------------------------------------------------------------------
    print("\n7. A cleared source can now be purged directly")

    # AI-4 closed re-indexing for lectures and the bulk rebuild. The register's
    # OTHER note -- that clearing a transcript leaves its passages indexed --
    # is now closed via the `purge_source` entry point.
    #
    # A purge cannot be expressed as "overwrite with nothing", because both
    # loaders refuse empty input before the pipeline starts. Closing it needed a
    # purge-only operation.
    for loader_name, call in [
        ("ingest_langchain_documents", lambda: ingestion.ingest_langchain_documents([])),
        ("ingest_transcript", lambda: ingestion.ingest_transcript([], {"lecture_id": "vid-1"})),
    ]:
        raised = None
        try:
            call()
        except Exception as error:
            raised = error
        check(f"{loader_name} refuses empty input",
              isinstance(raised, ingestion.NonRetryableIngestionError),
              type(raised).__name__ if raised else "nothing raised")

    purge_client = FakeQdrant()
    real_client = ingestion.get_qdrant_client
    ingestion.get_qdrant_client = lambda: purge_client
    try:
        ingestion.purge_source({"lecture_id": "vid-1", "source_type": "video"})
    finally:
        ingestion.get_qdrant_client = real_client
        
    check("purge_source triggers two deletes (legacy and new)", len(purge_client.deletes) == 2, str(len(purge_client.deletes)))
    purge_target_legacy = delete_filter_of(purge_client.deletes[0]) if purge_client.deletes else {}
    purge_target_new = delete_filter_of(purge_client.deletes[1]) if len(purge_client.deletes) > 1 else {}
    check("the legacy purge targets the correct lecture_id", purge_target_legacy.get("metadata.lecture_id") == "vid-1", str(purge_target_legacy))
    check("the new purge targets the correct video_id", purge_target_new.get("metadata.video_id") == "vid-1", str(purge_target_new))
    check("the purge targets the correct source type", purge_target_legacy.get("metadata.source_type") == "video", str(purge_target_legacy))

    # What DOES work: a source whose content shrank. Overwrite purges everything
    # for the source and reinserts only what remains, so removed passages go.
    shrunk_client, shrunk_store = run_ingest(docs(1, overwrite=True), overwrite=True)
    check("a shrunk source purges all of its old points",
          len(shrunk_client.deletes) == 1, str(len(shrunk_client.deletes)))
    check("and reinserts only what is left",
          sum(u["count"] for u in shrunk_store.upserted) == 1, str(shrunk_store.upserted))

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
