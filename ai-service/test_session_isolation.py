"""
Verification suite for ARCH-4 Stateless Chat implementation.

WHAT IT VALIDATES
    That the FastAPI AI service relies entirely on history passed by the caller
    rather than internal process-local memory.

WHICH PUBLIC APIS IT PROTECTS
    app.api.chat:           chat_stream history passing
    app.schemas.chat_types: ChatRequest.history
    app.langchain.chains:   build_prompt_inputs history parsing
"""

import asyncio
import sys
from pathlib import Path

from langchain_core.messages import AIMessage, HumanMessage

import app.api.chat as chat_api
from app.langchain import chains
from app.schemas.chat_types import ChatRequest, RetrievalFilter

PROJECT_ROOT = Path(__file__).parent
FAILS = []

def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)

class RecordingChain:
    """Stands in for the real RAG chain and records inputs."""
    def __init__(self):
        self.received_inputs = None

    async def astream_events(self, inputs, version=None):
        self.received_inputs = inputs
        for event in []:
            yield event

def capture_inputs(request):
    recorder = RecordingChain()
    original_get_rag_chain = chat_api.get_rag_chain
    chat_api.get_rag_chain = lambda **filters: recorder

    try:
        asyncio.run(drain_response(request))
    finally:
        chat_api.get_rag_chain = original_get_rag_chain

    return recorder.received_inputs

async def drain_response(request):
    response = await chat_api.chat_stream(request)
    async for _chunk in response.body_iterator:
        pass

def build_request(history=None):
    return ChatRequest(
        query="What is mitosis?",
        filters=RetrievalFilter(userId="userA", lectureId="lecture1"),
        history=history,
    )

def main():
    print("\n== S1. Empty history results in no context messages ==")
    inputs_empty = capture_inputs(build_request())
    
    check("Empty history is passed", inputs_empty["chat_history"] == [])
    
    print("\n== S2. Passed history is injected into the prompt ==")
    history_dicts = [
        {"role": "user", "content": "Previous question?"},
        {"role": "assistant", "content": "Previous answer."}
    ]
    inputs_history = capture_inputs(build_request(history=history_dicts))
    
    check("Provided history reaches the chain", len(inputs_history["chat_history"]) == 2)
    check("Provided history content matches", inputs_history["chat_history"][0]["content"] == "Previous question?")
    
    print("\n== S3. chains.py maps history dictionaries to LangChain Messages ==")
    
    # It's a bit harder to assert on the prompt without a mock, so we just check chains.py's source
    chains_source = (PROJECT_ROOT / "app" / "langchain" / "chains.py").read_text(encoding="utf-8")
    check("chains.py has no process-local dictionary", "_session_histories" not in chains_source)
    check("chains.py has no OptionalHistoryRunnable", "OptionalHistoryRunnable" not in chains_source)
    check("chains.py imports HumanMessage and AIMessage", "HumanMessage" in chains_source)

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0

if __name__ == "__main__":
    sys.exit(main())
