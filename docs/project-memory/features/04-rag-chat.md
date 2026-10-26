# Feature 04 — RAG Chat

## Status

**Implemented and operational.** Streaming, lecture-scoped, retrieval-augmented question answering with source attribution and persisted conversation history.

This is the system's central feature — the capability the entire ingestion pipeline exists to serve. It is fully wired end to end: the frontend consumes a real stream, the gateway proxies and persists it, and the AI service retrieves, reranks, and generates.

Last verified against the repository: 2026-08-04.

---

# Purpose

Answer a student's questions using their own course material, with the sources attached.

The design commitment is that answers are **grounded and verifiable**. The model is not the source of factual content — it composes an answer from passages retrieved out of the student's material, and those passages are returned so the student can check the answer against them. A plausible-sounding invention is worse than a refusal, because the student cannot tell the difference.

---

# User-Facing Behavior

A student opens a lecture's chat and asks a question. The answer appears **progressively**, token by token, rather than after a pause. Source passages arrive alongside it and are attached to the completed message.

Conversations persist. Returning to a lecture restores the previous exchange, including the citations attached to each earlier answer.

Chat is scoped to a single lecture. There is no cross-lecture or cross-subject conversation surface.

---

# Request Flow

```mermaid
graph TD
    A[Student sends question] --> B[Gateway authenticates]
    B --> C[Load or create conversation]
    C --> D[Append question, persist]
    D --> E[Open stream to AI service<br/>query + userId + lectureId + sessionId]
    E --> F{userId present?}
    F -->|No| G[Reject: 400]
    F -->|Yes| H[Build filters]
    H --> I[Retrieve with ownership scope]
    I --> J[Rerank, fallback on failure]
    J --> K[Assemble context]
    K --> L[Generate]
    L --> M[Emit token events]
    L --> N[Emit sources event]
    M --> O[Gateway relays and captures]
    N --> O
    O --> P[Browser renders incrementally]
    O --> Q[On stream end: persist answer + citations]
```

---

# Scoping and Access Control

Isolation rests on two independent mechanisms.

**The gateway supplies ownership.** The user identifier comes from the authenticated session — never from the request body. The client cannot influence which user's material is searched. The route comment states this directly: no request may reach the handler without it.

**The AI service fails closed.** A retrieval request without an owner is rejected with a client error rather than proceeding. This is deliberate: all material occupies one vector collection, so an omitted owner filter would silently widen the search across every user's content rather than produce a visible error. Failing closed converts a data leak into a loud failure.

This is the strongest access-control guarantee in the system, and the only place where the AI service enforces rather than merely applies a constraint.

Both the user and the lecture are passed as retrieval filters, so a query is bounded to one student's material within one lecture.

---

# Session Isolation

Chat history is held in the AI service process, keyed by a session identifier the caller supplies.

The gateway sends the **conversation's own identifier**, which is unique per user and lecture. Two students discussing the same lecture therefore have separate histories, and one cannot read the other's turns.

A request supplying no session identifier receives a freshly generated unique one rather than joining a shared default — which would otherwise let unrelated requests read each other's conversation.

History is bounded twice: each session retains only its most recent turns so the prompt stays small, and the store holds a fixed number of sessions, evicting least-recently-used ones. See [05 — AI Service](../architecture/05-ai-service.md#conversation-memory).

**This memory is process-local and ephemeral.** It does not survive a restart and is not the durable record — the gateway persists conversations separately in the database. The two serve different purposes: one supplies conversational context to the model, the other is what the student sees when they return.

---

# Retrieval

Chat is one of only two features that retrieve; summaries, quizzes, and flashcards read stored content directly.

The pipeline is described fully in [08 — AI Pipeline](../architecture/08-ai-pipeline.md#retrieval). In outline: filters are built from the supplied scope, a candidate pool is fetched with diversity-aware selection so near-identical adjacent passages do not crowd out other material, candidates are rescored by a cross-encoder evaluating each passage against the question directly, and the top passages are assembled into context.

Reranking **fails soft** — if the model cannot load or fails, unranked results are returned and the fallback is logged. Degraded ordering beats no answer.

Retrieval returning nothing yields an empty context rather than an error. Grounding is not abandoned to produce an answer.

---

# Streaming

Streaming runs end to end, with three participants.

**The AI service** emits events as the model produces them: content tokens, a sources event carrying retrieved passages, an error event if generation fails, and a completion marker. Everything is wrapped so that a generation failure closes the stream cleanly rather than breaking the connection.

**The gateway** does something more interesting than proxying. It writes each chunk straight to the client while simultaneously parsing it, accumulating the answer text and capturing the sources. When the stream ends, it persists the complete message with its citations.

This is why the student sees output immediately while history is written exactly once, at completion — the database write is off the interactive path entirely.

**The browser** reads the response body as a stream, decodes incrementally, and dispatches on event type, rendering the answer as it arrives.

Chat is the only surface in the frontend implemented with native fetch rather than the shared HTTP client, because that client cannot consume a streamed response in the browser.

---

# Citations

Retrieved passages are emitted as a distinct event, each carrying its text and its metadata — which includes the lecture, source type, and, for transcript-derived content, timestamps.

Citations are **persisted with the message**, not merely displayed. The evidence for an answer survives alongside the answer, so a student returning to an old conversation can still see what it was based on.

---

# Failure Handling

| Failure | Behavior |
|---|---|
| Not authenticated | Rejected before the handler |
| Empty message | Client error |
| No owner supplied | AI service rejects with a client error |
| AI service unreachable | Gateway returns a bad-gateway error before headers are sent |
| AI service drops mid-stream | An error event is written into the stream, then it closes |
| Reranking fails | Falls back to unranked results |
| Retrieval returns nothing | Empty context; no ungrounded answer |
| Generation fails | Error event emitted, stream closed cleanly |
| Persistence fails after streaming | Logged; the stream still closes normally |

The gateway distinguishes failures before and after headers are sent — an early failure produces a proper status code, a late one produces an in-stream error event. Getting this wrong would leave the browser waiting on a stream that never closes.

---

# API Surface

| Route | Purpose |
|---|---|
| History | Fetch or create the conversation for a lecture |
| Stream | Send a question and receive a streamed answer |

Both are authenticated. The history route creates an empty conversation if none exists, so the client never has to handle a missing one.

Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Routes and handlers | `backend/src/modules/chat/chat.routes.js`, `chat.controller.js` |
| Stream proxying and persistence | `backend/src/modules/chat/chat.service.js` |
| Conversation record | `backend/src/modules/chat/chat.model.js` |
| Endpoint, fail-closed check, event emission | `ai-service/app/api/chat.py` |
| Chain composition and history | `ai-service/app/langchain/chains.py` |
| Retrieval and reranking | `ai-service/app/langchain/retriever.py`, `reranker.py` |
| Streaming client | `frontend/src/services/chat.service.js` |
| Chat interface | `frontend/src/features/lecture/components/chat/` |

---

# Discrepancies Affecting This Feature

**Video content is unreachable from lecture chat.** Transcript passages are indexed with the *video* identifier in the field chat filters on. A lecture-scoped query never returns video content, and there is no working surface that queries by video — the video chat route is a stub returning an empty response. Recorded lectures are indexed and, in practice, unsearchable through the chat interface. See [Feature 03 — Video Processing](03-video-processing.md#discrepancies-affecting-this-feature).

**Two chat clients exist in the frontend.** The working streaming client, and a stub returning a fixed reply string. The stub is imported by nothing but is the more discoverable of the two by name.

**The retrieval schema accepts semester, subject, and content-type filters that no caller supplies.** Cross-lecture and cross-subject retrieval is supported by the pipeline and unused by the application.

**The chat module has no validator.** The message field is checked ad hoc in the handler.

**A superseded copy of the chat endpoint remains** in the AI service alongside the live one and is not imported.

**Conversation lookup has no compound index** for the lecture-and-user pair every query uses, though both fields are indexed individually.
