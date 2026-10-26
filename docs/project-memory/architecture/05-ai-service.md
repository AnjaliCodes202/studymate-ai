# AI Service

## Status

**Implemented and operational.** The AI service carries every model-dependent capability in the system: extraction, transcription, indexing, retrieval, and all generation.

It is the most carefully constructed component in the repository. Its layering is consistent, its configuration is genuinely centralized, its shared resources are thread-safe singletons, and its retrieval pipeline degrades under failure rather than breaking. Where the backend has two implementations of most concerns, the AI service has one.

Two exceptions to that consistency exist and are documented at the end: a dead LLM wrapper superseded by direct framework use, and an unused reranking parameter on the base retrieval factory.

For the service's boundaries and what it deliberately does not own, see [01 — System Architecture](01-system-architecture.md#fastapi-ai-service). For the ingestion and retrieval pipeline in detail, see [08 — AI Pipeline](08-ai-pipeline.md).

Last verified against the repository: 2026-08-04.

---

# Responsibilities

| Owns | Does not own |
|---|---|
| Text extraction from documents | User accounts, sessions, or authorization decisions |
| Audio extraction and transcription | Any connection to the primary database |
| Chunking, cleaning, metadata enrichment | Any write to a domain record |
| Embedding generation | Knowledge of what a semester or subject means |
| Vector storage and search | The decision that a user may access a lecture |
| Retrieval, filtering, reranking | Persistence of anything it generates |
| Prompt construction and versioning | |
| Generation and streaming | |

The service is deliberately powerless. It holds no credentials for the system of record, cannot widen its own access, and initiates nothing. Ownership arrives as a request parameter and is applied as a filter — the authorization decision was already made by the gateway.

Its one enforcement is a **fail-closed refusal**: chat retrieval is rejected outright when no owner is supplied. This prevents an unscoped query rather than making an authorization judgement. Because a missing owner filter would silently widen a search across every user's material rather than produce a visible error, failing closed converts a data leak into a loud failure.

---

# Internal Structure

Four layers, each depending only inward.

| Layer | Responsibility |
|---|---|
| **API** | HTTP boundary. One module per capability. Translates requests into service calls, shapes responses, converts exceptions into status codes. No pipeline logic. |
| **Services** | Capability orchestration. Sequences the steps a capability requires and assembles its result. |
| **LangChain layer** | The engine. Embedding, vector store access, retrieval, reranking, ingestion, prompts, and chain composition. |
| **Configuration** | A single settings object holding every tunable value. |

Supporting: **schemas** define typed request and response contracts at the HTTP boundary; **loaders** handle document loading and extraction.

The layering rule that matters: the API layer never touches the LangChain layer directly, and the LangChain layer never knows it is being called over HTTP. A capability can be exercised without a request, which is how the ad-hoc verification scripts work.

---

# Service Surface

Eight routers mounted under a versioned path prefix, plus health and readiness endpoints.

**`/health` and `/ready` answer different questions, and the difference is load-bearing** (`AI-7`, closed 2026-08-25). `/health` reports only that the process is serving and consults nothing — it is the container healthcheck, and one that failed because a *peer* was down would restart a healthy process and fix nothing. `/ready` probes **Qdrant**, the one dependency without which the service cannot work, and answers 503 when it is unreachable.

The LLM and the embedding model are reported but never probed. Ollama is not in the deployed stack and is needed only for generation, so requiring it would mark a working deployment unready; the embedding model is a lazy singleton costing hundreds of megabytes to load, so a probe that loaded it would be a denial of service against itself. Both were static literals until `AI-7`.

| Capability | Nature | Caller |
|---|---|---|
| Chat | Streaming, retrieval-augmented | Gateway, proxied to the browser |
| Summary | Synchronous, structured output | Gateway |
| Quiz | Synchronous, structured output | Gateway |
| Flashcards | Synchronous, structured output | Gateway |
| Assignment extraction | Synchronous, structured output | Background worker |
| Lecture processing | Synchronous, long-running | Background worker |
| Video processing | Synchronous, long-running | Background worker |
| Retrieval test | Diagnostic | Development only |

Health and readiness endpoints exist but report static values — they confirm the process is running, not that its dependencies are reachable.

One endpoint is registered with an empty body: assignment guidance. It is routed and callable but does nothing. See [00 — Project Overview](00-project-overview.md#current-project-status).

---

# Models

Three models participate, with different execution locations.

| Model | Role | Location |
|---|---|---|
| Embedding model | Text to vector, 768 dimensions | In-process, loaded once |
| Cross-encoder | Relevance scoring for reranking | In-process, loaded once |
| Language model | Generation | External, via a local Ollama instance |

The first two are **not network dependencies**. They are loaded into the service process on first use and shared across all subsequent requests. Loading is therefore a startup cost rather than a per-request one.

All three are configuration values, not architectural commitments. The language model is reached through an OpenAI-compatible interface, which is what makes the specific model replaceable without structural change.

## Shared Resource Management

Every expensive shared resource — the embedding model, the vector store client, the vector store handle, and the cross-encoder — follows the same pattern: a lazily initialized singleton behind a double-checked lock. They are created on first use, never recreated, and safe to touch from concurrent requests.

The cross-encoder additionally uses a per-request wrapper for batch sizing rather than mutating the shared model, so concurrent requests with different batch sizes cannot interfere with each other.

Thread limits are constrained at import time to prevent the numerical libraries from over-allocating thread stacks.

---

# Prompt Management

The most developed subsystem in the service, and the one with the strongest conventions.

Prompts are **registered specifications, not inline strings**. Each carries an identifier, a version, and a template. A universal system header — establishing the assistant's role as an academic tutor — is composed into every prompt rather than repeated.

**Versioning is explicit.** Configuration pins an active version per prompt identifier. Superseded versions are retained in the registry rather than deleted, so a version can be pinned explicitly for comparison or rollback. One prompt currently runs a later version than its predecessor, which is retained for backward compatibility — the earlier version emitted prose where the current one emits structured output.

Eight prompt identifiers are registered: chat, summary, a map-stage summary variant, flashcards, quiz, notes, concept explanation, and assignment extraction. Two of these — notes and explanation — have chains and prompts but **no endpoint**, and are unreachable from the application.

A validation utility exists that checks every registered specification against its pinned version, intended as a startup check.

---

# Chain Composition

Chains are built by **stateless factory functions**. Each call constructs a fresh chain; nothing is cached or shared between calls, so concurrent requests cannot interfere.

The module wires together components it does not own: prompts come from the prompt registry, retrieval comes from the reranking layer. This separation is why retrieval behavior can change without touching generation, and vice versa.

Seven chains exist — chat, summary, quiz, flashcards, assignment extraction, notes, and explanation — plus a lookup that resolves a chain by name.

## Structured Output Handling

Several capabilities require structured rather than prose output. Because language models frequently wrap structured output in code fences or emit trailing separators that make it unparseable, the service includes a **repair step** that strips fencing and removes trailing separators before parsing.

This is a pragmatic acknowledgement that structured output from a small local model is unreliable in predictable ways, and that failing on a recoverable formatting error would be worse than correcting it.

## Context Budgeting

Context limits are enforced by character count derived from the configured token budget. Content exceeding the limit is truncated, and long inputs are grouped into batches sized to the limit — which is what allows a document longer than the context window to be summarized in stages.

---

# Conversation Memory

Chat history is held **in the service process**, not in the primary database.

Two bounds are applied. Each session retains only the most recent turns, so the prompt stays small as a conversation grows. The store itself holds a fixed number of sessions, evicting least-recently-used ones — without which a long-running process would accumulate every conversation it had ever seen.

Sessions are keyed by an identifier supplied by the caller. The gateway supplies the conversation's own identifier, which is unique per user and lecture, so one user's history cannot be read by another. A request supplying no identifier receives a fresh unique one rather than joining a shared default — which would otherwise let unrelated requests read each other's turns.

**This memory is process-local and ephemeral.** It does not survive a restart, and it is not the durable conversation record — the gateway persists that separately. It also means a second service instance would not share history, which the code notes explicitly as requiring a shared store before horizontal scaling.

---

# Failure Behavior

The service applies graceful degradation consistently, with one deliberate exception.

| Failure | Behavior |
|---|---|
| Reranking model unavailable or failing | Falls back to unranked retrieval results, logs the fallback, returns documents |
| Indexing fails during document processing | Extraction still succeeds; text is returned with indexing marked failed |
| Indexing fails during video processing | Transcript is still returned; the recording remains readable but unsearchable |
| Retrieval returns nothing | Returns an empty result rather than erroring |
| Generation fails mid-stream | An error event is emitted into the stream and the stream is closed cleanly |
| No owner supplied for chat retrieval | **Rejected outright.** The one place the service fails closed rather than degrading |

The pattern is that an enhancing stage costs quality when it fails, not availability. The exception is scoping: degradation never extends to widening a search or answering ungrounded.

Retrieval emits document counts, latencies, model identity and whether fallback activated as `key=value` fields on a single log line. The query text is never logged — only its length. No collector is configured (`DEP-8`).

---

# Configuration

Configuration is genuinely centralized. A single settings object holds every tunable value with an explicit default, loaded from the environment where present.

| Group | Covers |
|---|---|
| Language model | Address, credentials, model name, temperature, context and output token budgets |
| Vector store | Address, credentials, collection name, vector size, distance metric |
| Retrieval | Result count, candidate pool size, diversity trade-off |
| Reranking | Enabled flag, model, result count, candidate cap, device, batch size |
| Transcript chunking | Chunk size, overlap, minimum trailing chunk size |
| Prompting | System header, context document limit, citation toggle, response style, per-capability temperatures, active prompt versions |

No model identity, service address, or tuning parameter appears inline at a call site. This is what makes the language model, embedding model, and reranker replaceable by configuration alone, and it is the clearest realization of the centralized-configuration principle in the repository.

**There is no environment template.** Every value has a default, so the service starts unconfigured, but the set of overridable variables is documented nowhere outside the settings object.

---

# Backward Compatibility

Three mechanisms preserve compatibility across independently-changing services:

- **Metadata naming.** The canonical form is snake_case; retrieval accepts the older camelCase form alongside it, so content indexed under the earlier scheme remains findable.
- **Optional ownership fields.** Request schemas mark ownership optional to tolerate an older caller, while the paths that require it fail closed rather than proceeding unscoped. The schema is permissive; the behavior is not.
- **Prompt version retention.** Superseded versions stay in the registry and can be pinned explicitly.

---

# Discrepancies Affecting AI Service Understanding

Recorded because each would mislead someone reading the code. Not fixed here.

**A dedicated language-model wrapper exists but is never used.** A service class wrapping the model with streaming and error handling is defined and instantiated at import, but nothing imports it. Generation goes through the framework's chat model directly. A developer looking for the generation path will find the wrong file first.

**The base retrieval factory accepts a reranking flag that does nothing.** It logs that reranking was requested and returns the unmodified retriever. Reranking is applied one layer up, by the function that wraps base retrieval. Passing the flag to the base factory has no effect.

**Two capabilities have prompts and chains but no endpoint.** Notes generation and concept explanation are fully built in the LangChain layer and unreachable from the application.

**One registered endpoint has an empty body.** Assignment guidance is routed and callable but performs no work and returns nothing.

**Health and readiness endpoints report static values.** They confirm the process is running, not that the vector store, the language model, or the models loaded successfully. A ready response does not imply a working service.

**Three superseded module files remain alongside their live counterparts** — `api/chat.py.bak`, `api/video.py.bak`, and `services/video_service.py.bak`. They are not imported.

**Four package directories are empty** — their names suggest embeddings, prompts, LLM, and vector-store code lives in them, while all four responsibilities are implemented in the LangChain layer.
