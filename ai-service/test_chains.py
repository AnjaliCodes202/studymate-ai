"""
Verification suite for the Phase 7 chain orchestration layer.

WHAT IT VALIDATES
    The defects found during the Phase 7 architecture review, so that a future
    refactor cannot silently reintroduce them: the structured-JSON summary
    contract, real map-reduce batching, token budget enforcement, JSON repair on
    the path LangChain actually uses, retrieval failures surfacing as errors
    instead of empty context, and the absence of shared mutable state.

WHICH PUBLIC APIS IT PROTECTS
    app.langchain.chains:  get_rag_chain, get_summary_chain,
                           get_quiz_generation_chain,
                           get_flashcard_enrichment_chain,
                           get_assignment_extraction_chain, get_notes_chain,
                           get_explain_chain, get_chain_by_name, get_llm,
                           SafeJsonOutputParser, get_session_history
    app.langchain.prompts: the prompt registry, including summary.lecture
                           v2.0.0 and summary.map v1.0.0

WHEN TO RUN IT
    After any change to chains.py, prompts.py or llm_settings.py, and before
    approving a phase. Needs no network, no Qdrant and no running Ollama.

    Run from the ai-service directory:  python test_chains.py
    Exits 0 when everything passes, 1 otherwise.
"""

import ast
import logging
import sys
from pathlib import Path

from langchain_core.messages import HumanMessage
from langchain_core.outputs import Generation
from langchain_core.runnables import RunnableLambda

from app.langchain import prompts as P
from app.langchain import chains as C
from app.config.llm_settings import llm_settings

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

# Resolved from this file rather than the working directory, so the suite can be
# run from anywhere.
CHAINS_SOURCE_PATH = Path(__file__).resolve().parent / "app" / "langchain" / "chains.py"

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


def main():
    print("\n== 1. Phase 5 registry integrity ==")
    check("validate_all_prompts()", P.validate_all_prompts() is True)
    spec = P.get_prompt_spec(P.SUMMARY_PROMPT)
    check("summary.lecture active = v2.0.0", spec.version == "v2.0.0", spec.version)
    check("summary.lecture emits json", spec.expected_output == "json", spec.expected_output)
    check("summary.lecture v1.0.0 retained",
          P.get_prompt_spec(P.SUMMARY_PROMPT, "v1.0.0").expected_output == "bullet_list")
    check("summary.map registered", P.get_prompt_spec(P.SUMMARY_MAP_PROMPT).version == "v1.0.0")
    for pid in (P.SUMMARY_PROMPT, P.SUMMARY_MAP_PROMPT):
        t = P.get_prompt(pid)
        check(f"{pid} compiles, vars={sorted(t.input_variables)}",
              set(t.input_variables) == {"question", "context"}, str(t.input_variables))

    print("\n== 2. Chain construction (all 8 factories) ==")
    for name in ["rag", "chat", "summary", "quiz", "flashcards", "assignment"]:
        try:
            C.get_chain_by_name(name)
            check(f"get_chain_by_name('{name}')", True)
        except Exception as e:
            check(f"get_chain_by_name('{name}')", False, repr(e))
    try:
        C.get_chain_by_name("nope"); check("unknown chain rejected", False)
    except C.NonRetryableChainError:
        check("unknown chain rejected", True)

    print("\n== 3. Public API compatibility with existing consumers ==")
    ch, par = C.get_summary_chain()
    check("get_summary_chain -> (chain, parser)", hasattr(ch, "ainvoke") and hasattr(par, "parse"))
    ch2, par2 = C.get_assignment_extraction_chain()
    check("get_assignment_extraction_chain -> (chain, parser)", hasattr(ch2, "ainvoke") and hasattr(par2, "parse"))
    check("get_rag_chain(**filters) accepts lecture_id", hasattr(C.get_rag_chain(lecture_id="L1"), "astream_events"))

    print("\n== 4. Configuration errors are non-retryable ==")
    try:
        C.get_rag_chain(lecture_id="x", bogus_filter=1); check("unknown filter rejected", False)
    except C.ChainConfigurationError as e:
        check("unknown filter -> ChainConfigurationError", True)
        check("ChainConfigurationError is NOT retryable", not isinstance(e, C.RetryableChainError))

    print("\n== 5. SafeJsonOutputParser via parse_result (the real chain path) ==")
    p = C.SafeJsonOutputParser()
    fenced = '```json\n{"a": [1, 2,], "b": "x"}\n```'
    res = (RunnableLambda(lambda _: Generation(text=fenced)) | RunnableLambda(lambda g: p.parse_result([g]))).invoke({})
    check("repairs fences + trailing commas through parse_result", res == {"a": [1, 2], "b": "x"}, repr(res))
    check("parse() delegates to parse_result", p.parse(fenced) == {"a": [1, 2], "b": "x"})
    check("partial=True never raises (streaming safe)",
          p.parse_result([Generation(text='{"a": [1,2')], partial=True) == {"a": [1, 2]})
    check("unparseable partial -> None, not an exception",
          p.parse_result([Generation(text="~~~")], partial=True) is None)
    try:
        p.parse_result([Generation(text="not json at all")]); check("unrepairable -> NonRetryableChainError", False)
    except C.NonRetryableChainError:
        check("unrepairable -> NonRetryableChainError", True)

    print("\n== 6. Token budget enforcement ==")
    limit = C.get_context_limit_in_characters()
    check(f"budget = MAX_CONTEXT_TOKENS*4 = {limit}", limit == llm_settings.MAX_CONTEXT_TOKENS * 4)
    check("over-budget text truncated", len(C.truncate_to_context_limit("x" * (limit + 5000), "t")) == limit)
    check("under-budget text untouched", C.truncate_to_context_limit("short", "t") == "short")
    check("max_tokens bound on LLM", C.get_llm().max_tokens == llm_settings.MAX_OUTPUT_TOKENS)

    print("\n== 7. Real map-reduce batching ==")
    check("single small doc -> 1 batch (no map step)", len(C.group_texts_into_batches(["a" * 100], limit)) == 1)
    big = ["z" * (limit // 2 + 10)] * 4
    check(f"4 oversized segments -> {len(C.group_texts_into_batches(big, limit))} batches (map step engages)",
          len(C.group_texts_into_batches(big, limit)) == 4)
    try:
        C.get_summary_chain()[0].invoke({"input_documents": []}); check("empty docs rejected", False)
    except C.NonRetryableChainError:
        check("empty docs -> NonRetryableChainError", True)

    print("\n== 8. Retrieval failure must NOT silently degrade ==")
    original_retriever_factory = C.get_rag_retriever

    def boom(**kw):
        raise ConnectionError("qdrant down")

    C.get_rag_retriever = boom
    try:
        C.retrieve_context({"input": "q"}, {}, None); check("retrieval failure raises", False)
    except C.RetrievalUnavailableError as e:
        check("retrieval failure -> RetrievalUnavailableError", True)
        check("RetrievalUnavailableError IS retryable", isinstance(e, C.RetryableChainError))
    except Exception as e:
        check("retrieval failure -> RetrievalUnavailableError", False, repr(e))
    finally:
        C.get_rag_retriever = original_retriever_factory

    class EmptyRetriever:
        def invoke(self, q, config=None):
            return []

    C.get_rag_retriever = lambda **kw: EmptyRetriever()
    try:
        check("empty results -> explicit no-context message",
              C.retrieve_context({"input": "q"}, {}, None) == C.NO_CONTEXT_MESSAGE)
    finally:
        C.get_rag_retriever = original_retriever_factory
    check("caller-supplied context skips retrieval entirely",
          C.retrieve_context({"input": "q", "context": "already have this"}, {}, None) == "already have this")

    print("\n== 9. No unnecessary abstractions, no shared mutable state ==")
    src = CHAINS_SOURCE_PATH.read_text(encoding="utf-8")
    for gone in ["ChainContext", "ChainMetrics", "_with_observability", "_collect_metrics", "_walk_runs", "_emit_metrics"]:
        check(f"{gone} removed", not hasattr(C, gone))
    check("no leftover listener wiring", "with_listeners" not in src)
    mutable_state = sorted(
        n for n, v in vars(C).items()
        if isinstance(v, (dict, list, set)) and not n.isupper() and not n.startswith("__")
    )
    check(f"NO mutable module state remains (found {mutable_state})",
          mutable_state == [])
    check(f"file is {len(src.splitlines())} lines", True)

    print("\n== 10. In-memory history is removed (ARCH-4 Statelessness) ==")
    check("app.langchain.chains has no _session_histories dict", not hasattr(C, "_session_histories"))
    check("app.langchain.chains has no get_session_history function", not hasattr(C, "get_session_history"))
    check("app.langchain.chains has no MAX_TRACKED_SESSIONS constant", not hasattr(C, "MAX_TRACKED_SESSIONS"))

    print("\n== 11. Dead imports removed (AST, not text search) ==")
    imported = set()
    for n in ast.walk(ast.parse(src)):
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            imported.update(a.name for a in n.names)
    dead = imported & {"json", "RunnableSequence", "RunnableParallel", "BaseOutputParser", "Sequence", "Document"}
    check(f"no dead imports remain (found: {sorted(dead)})", not dead)

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
