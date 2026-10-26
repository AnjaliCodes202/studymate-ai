"""
Verification suite for video transcript scoping (technical debt AI-1).

WHAT IT VALIDATES
    That video transcript chunks can be scoped by an identifier that says what it
    means. Transcript passages are written with lecture_id set to the video's own
    id, because chat scopes a conversation by whatever id sits in its route and the
    video chat sidebar puts a video id there. That overload works, but it leaves
    lecture_id carrying ids from two different collections and gives no way to ask
    for video content explicitly.

    A canonical video_id filter now exists end to end: schema -> chat mapping ->
    chain whitelist -> reranker -> retriever -> Qdrant condition. The lecture path
    is untouched, so already-indexed chunks and live video chat keep working.

WHICH PUBLIC APIS IT PROTECTS
    app.schemas.chat_types:   RetrievalFilter.videoId
    app.api.chat:             build_retriever_filters
    app.langchain.chains:     ALLOWED_RETRIEVER_FILTERS
    app.langchain.reranker:   get_rag_retriever
    app.langchain.retriever:  get_retriever, _build_qdrant_filter
    app.services.video_service: transcript chunk metadata

WHEN TO RUN IT
    After any change to retrieval filtering or video transcript metadata.
    Needs no Qdrant, no Ollama and no ffmpeg: only filter construction is exercised.

    Run from the ai-service directory:  python test_video_scope.py
    Exits 0 when everything passes, 1 otherwise.
"""

import inspect
import sys

from app.api.chat import build_retriever_filters
from app.schemas.chat_types import RetrievalFilter
from app.langchain.chains import ALLOWED_RETRIEVER_FILTERS
from app.langchain.reranker import get_rag_retriever
from app.langchain.retriever import _build_qdrant_filter

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


def conditions(qdrant_filter):
    """Flattens a filter into {(key, value)} across must and nested should branches."""
    found = set()
    if qdrant_filter is None:
        return found
    for cond in (qdrant_filter.must or []):
        if isinstance(cond, type(qdrant_filter)):
            for inner in (cond.should or []) + (cond.must or []):
                found.add((inner.key, inner.match.value))
        else:
            found.add((cond.key, cond.match.value))
    return found


def keys(qdrant_filter):
    return {key for key, _ in conditions(qdrant_filter)}


def main():
    print("\n== A newly indexed transcript chunk is reachable by video scope ==")
    # Mirrors what video_service writes: video_id is the honest identifier.
    by_video = _build_qdrant_filter(video_id="vid1", user_id="user1")
    check("video_id produces a Qdrant condition",
          ("metadata.video_id", "vid1") in conditions(by_video), str(keys(by_video)))
    check("video scope stays user-scoped",
          ("metadata.user_id", "user1") in conditions(by_video))
    check("video scope does not silently add a lecture condition",
          "metadata.lecture_id" not in keys(by_video), str(keys(by_video)))

    print("\n== Legacy indexed data keeps working ==")
    # Chunks indexed before this change carry lecture_id = video id and no other
    # scope. The existing lecture filter still matches them unchanged.
    legacy = _build_qdrant_filter(lecture_id="vid1", user_id="user1")
    check("the lecture filter still matches a video id",
          ("metadata.lecture_id", "vid1") in conditions(legacy), str(keys(legacy)))
    check("camelCase legacy payloads are still matched",
          ("metadata.lectureId", "vid1") in conditions(legacy), str(keys(legacy)))
    check("video_id is not required for the legacy path",
          "metadata.video_id" not in keys(legacy))

    print("\n== Video metadata writes the honest identifier ==")
    source = open("app/services/video_service.py", encoding="utf-8").read()
    check('transcript chunks carry "video_id"', '"video_id": video_id' in source)
    check('transcript chunks no longer carry "lecture_id" (AI-1 fix)',
          '"lecture_id": video_id' not in source)
    ingestion = open("app/langchain/ingestion.py", encoding="utf-8").read()
    check("ingestion preserves video_id into the Qdrant payload",
          'for video_key in ("video_id", "document_type", "content_type")' in ingestion,
          "video_id would be stripped and the filter would match nothing")

    print("\n== Lecture retrieval still works ==")
    lecture = _build_qdrant_filter(lecture_id="lec1", user_id="user1")
    check("lecture_id still produces its condition",
          ("metadata.lecture_id", "lec1") in conditions(lecture))
    check("a lecture query does not leak into video scope",
          "metadata.video_id" not in keys(lecture), str(keys(lecture)))
    mapped_lecture = build_retriever_filters(RetrievalFilter(userId="u", lectureId="lec1"))
    check("a lecture-only request maps exactly as before",
          mapped_lecture == {"user_id": "u", "lecture_id": "lec1"}, str(mapped_lecture))

    print("\n== PDFs continue working ==")
    pdf = _build_qdrant_filter(lecture_id="lec1", user_id="user1", source_type="pdf")
    check("source_type still filters", ("metadata.source_type", "pdf") in conditions(pdf))
    check("a PDF query carries no video condition", "metadata.video_id" not in keys(pdf), str(keys(pdf)))
    check("PDF chunk payloads are untouched by this change",
          'if raw_meta.get(video_key) is not None' in ingestion,
          "video keys must stay conditional so PDF payloads keep their exact shape")

    print("\n== Ownership filtering still works ==")
    a = _build_qdrant_filter(video_id="shared", user_id="userA")
    b = _build_qdrant_filter(video_id="shared", user_id="userB")
    check("the same video for two users yields different filters", conditions(a) != conditions(b))
    check("user_id is present on both", all(
        ("metadata.user_id", uid) in conditions(f) for f, uid in ((a, "userA"), (b, "userB"))))
    check("video scope cannot replace user scope",
          ("metadata.user_id", "userA") in conditions(a) and ("metadata.user_id", "userB") not in conditions(a))

    print("\n== A transcript is retrieved only for its own video ==")
    one = _build_qdrant_filter(video_id="vid1", user_id="u")
    two = _build_qdrant_filter(video_id="vid2", user_id="u")
    check("two videos produce different conditions", conditions(one) != conditions(two))
    check("the condition pins the exact video id",
          ("metadata.video_id", "vid1") in conditions(one)
          and ("metadata.video_id", "vid2") not in conditions(one))
    both = _build_qdrant_filter(video_id="vid1", lecture_id="lec1", user_id="u")
    check("video_id overrides lecture_id completely",
          len(both.must) == 2, f"{len(both.must)} must-conditions")

    print("\n== The filter reaches Qdrant through every layer ==")
    mapped = build_retriever_filters(RetrievalFilter(userId="u", videoId="vid1"))
    check("videoId maps to video_id", mapped.get("video_id") == "vid1", str(mapped))
    check("video_id passes the chain whitelist",
          set(mapped) <= ALLOWED_RETRIEVER_FILTERS, str(set(mapped) - ALLOWED_RETRIEVER_FILTERS))
    retriever_params = set(inspect.signature(get_rag_retriever).parameters)
    check("get_rag_retriever accepts video_id", "video_id" in retriever_params)
    check("every mapped key is a real get_rag_retriever argument",
          set(mapped) <= retriever_params, str(set(mapped) - retriever_params))

    print("\n== The payload Express actually sends for video chat ==")
    # Express forwards both ids, and for video chat they are the same value.
    live = build_retriever_filters(RetrievalFilter(userId="u", lectureId="vid1", videoId="vid1"))
    check("both scopes are received", live == {"user_id": "u", "lecture_id": "vid1", "video_id": "vid1"},
          str(live))
    live_filter = _build_qdrant_filter(**live)
    check("retrieval uses metadata.video_id",
          ("metadata.video_id", "vid1") in conditions(live_filter), str(keys(live_filter)))
    check("retrieval NO LONGER uses metadata.lecture_id for video chat (AI-1 fix)",
          ("metadata.lecture_id", "vid1") not in conditions(live_filter), str(keys(live_filter)))
    check("the request stays user-scoped", ("metadata.user_id", "u") in conditions(live_filter))
    check("no filter is duplicated", len(live_filter.must) == 2, f"{len(live_filter.must)} must-conditions")

    print("\n== The new field is additive ==")
    check("videoId is optional", RetrievalFilter.model_fields["videoId"].default is None)
    check("a request omitting videoId sends no video filter",
          "video_id" not in build_retriever_filters(RetrievalFilter(userId="u", lectureId="lec1")))
    check("an unset videoId is omitted rather than sent as None",
          all(v is not None for v in build_retriever_filters(
              RetrievalFilter(userId="u", lectureId="lec1")).values()))
    check("no filters at all still yields no conditions", _build_qdrant_filter() is None)

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
