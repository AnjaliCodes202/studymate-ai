"""
Verification suite for the Phase 8C user-scoped retrieval path.

WHAT IT VALIDATES
    That chat retrieval is always scoped to one user, and that every filter the
    RetrievalFilter schema declares actually reaches get_rag_retriever. Before
    Phase 8C only lectureId was mapped, so a request could read any user's
    material. This suite exists to stop that regressing.

WHICH PUBLIC APIS IT PROTECTS
    app.api.chat:          build_retriever_filters, chat_stream
    app.schemas.chat_types: RetrievalFilter, ChatRequest
    app.langchain.chains:   get_rag_chain filter validation

WHEN TO RUN IT
    After any change to chat.py, chat_types.py, or the retriever filter list in
    chains.py. Needs no Qdrant and no Ollama.

    Run from the ai-service directory:  python test_chat_filters.py
    Exits 0 when everything passes, 1 otherwise.
"""

import asyncio
import inspect
import sys

from fastapi import HTTPException

from app.api.chat import build_retriever_filters, chat_stream
from app.schemas.chat_types import ChatRequest, RetrievalFilter
from app.langchain.chains import ALLOWED_RETRIEVER_FILTERS, get_rag_chain
from app.langchain.reranker import get_rag_retriever

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


def main():
    print("\n== C1. Retrieval is always user-scoped ==")
    full = RetrievalFilter(userId="user1", lectureId="lec1")
    mapped = build_retriever_filters(full)
    check("userId maps to user_id", mapped.get("user_id") == "user1", str(mapped))
    check("lectureId still maps to lecture_id", mapped.get("lecture_id") == "lec1")

    # Fail closed: a request with no user must be refused, not silently widened.
    for label, request in [
        ("no filters at all", ChatRequest(query="q")),
        ("filters without userId", ChatRequest(query="q", filters=RetrievalFilter(lectureId="lec1"))),
        ("empty userId", ChatRequest(query="q", filters=RetrievalFilter(userId="", lectureId="lec1"))),
    ]:
        try:
            asyncio.run(chat_stream(request))
            check(f"rejected: {label}", False, "no exception raised")
        except HTTPException as e:
            check(f"rejected: {label} -> HTTP {e.status_code}", e.status_code == 400, str(e.status_code))

    accepted = ChatRequest(query="q", filters=RetrievalFilter(userId="user1", lectureId="lec1"))
    try:
        response = asyncio.run(chat_stream(accepted))
        check("a scoped request is accepted", response is not None)
    except HTTPException as e:
        check("a scoped request is accepted", False, f"HTTP {e.status_code}")

    print("\n== C2. Every declared filter is mapped ==")
    every = RetrievalFilter(userId="user1", lectureId="lec1", videoId="vid1", subjectId="sub1",
                            semesterId="sem1", contentType="lecture")
    mapped_all = build_retriever_filters(every)
    check("subjectId -> subject_id", mapped_all.get("subject_id") == "sub1")
    check("videoId -> video_id", mapped_all.get("video_id") == "vid1")
    check("semesterId -> semester_id", mapped_all.get("semester_id") == "sem1")
    check("contentType -> metadata_filter.content_type",
          mapped_all.get("metadata_filter") == {"content_type": "lecture"}, str(mapped_all.get("metadata_filter")))

    declared = set(RetrievalFilter.model_fields)
    check(f"all {len(declared)} declared schema fields are consumed", len(mapped_all) == len(declared),
          f"declared={sorted(declared)} mapped={sorted(mapped_all)}")

    # Anything mapped must be a name get_rag_retriever actually accepts, otherwise
    # the chain raises ChainConfigurationError at request time.
    retriever_params = set(inspect.signature(get_rag_retriever).parameters)
    check("every mapped key is a real get_rag_retriever argument",
          set(mapped_all) <= retriever_params, str(set(mapped_all) - retriever_params))
    check("every mapped key passes the chain's filter whitelist",
          set(mapped_all) <= ALLOWED_RETRIEVER_FILTERS, str(set(mapped_all) - ALLOWED_RETRIEVER_FILTERS))
    try:
        get_rag_chain(**mapped_all)
        check("get_rag_chain accepts the full filter set", True)
    except Exception as e:
        check("get_rag_chain accepts the full filter set", False, repr(e))

    print("\n== Unset filters are omitted, not sent as None ==")
    minimal = build_retriever_filters(RetrievalFilter(userId="user1"))
    check("only user_id is sent when nothing else is set", minimal == {"user_id": "user1"}, str(minimal))
    check("no None values are ever passed", all(v is not None for v in mapped_all.values()))
    check("None filters object yields no filters", build_retriever_filters(None) == {})

    print("\n== Two users produce different retriever scopes ==")
    a = build_retriever_filters(RetrievalFilter(userId="userA", lectureId="shared"))
    b = build_retriever_filters(RetrievalFilter(userId="userB", lectureId="shared"))
    check("same lecture, different user -> different filters", a != b, f"{a} vs {b}")
    check("user scope cannot be overridden by another field",
          a["user_id"] == "userA" and b["user_id"] == "userB")

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
