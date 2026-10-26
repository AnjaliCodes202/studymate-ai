# Feature 05 — Summary Generation

## Status

**Implemented and operational for lectures.**

Structured summaries are the **load-bearing artifact** of the study-material features: quiz and flashcard generation both read from a lecture's stored summary rather than from its source text. A lecture without a summary cannot produce either. This makes summary generation a prerequisite, not an optional output.

Video records define the same summary field, but **no path generates a summary for a video** — the endpoint is on the lecture module only.

Last verified against the repository: 2026-08-04.

---

# Purpose

Condense a lecture into a structured, reviewable form.

The design decision that distinguishes this feature is that summaries are **structured rather than prose**. A block of text would serve a student reading it and nothing else. A defined structure serves two purposes at once: it is a revision artifact, and it is machine-readable input that quiz and flashcard generation can consume without re-reading the source.

---

# Output Structure

Four sections, each with a defined shape:

| Section | Contents |
|---|---|
| **Overview** | A prose summary of the material |
| **Key concepts** | Each with a category, title, and description |
| **Terminology** | Each with a term and its definition |
| **Exam topics** | Each with a topic, an importance rating, and a note on historical appearance |

Generation metadata is stored alongside — the timestamp, the source type, and the model that produced it — so a summary can be attributed to a particular model version.

The exam-topics section is the most opinionated part of the structure. It reflects the product's stance that a student revising under time pressure needs prioritization, not just condensation.

---

# Generation Flow

```mermaid
graph TD
    A[Student requests summary] --> B[Load lecture, verify ownership]
    B --> C{Summary already stored?}
    C -->|Yes| D[Return stored summary]
    C -->|No| E{Extracted text available?}
    E -->|No| F[Client error]
    E -->|Yes| G[Send text to AI service]
    G --> H[Split into chunks]
    H --> I[Map: summarize each chunk]
    I --> J[Reduce: combine into one structure]
    J --> K[Parse structured output]
    K --> L[Attach metadata, store on lecture]
    L --> M[Return summary]
```

Generation is **synchronous** — it happens within the request rather than through a queue, unlike upload and video processing. A long lecture therefore holds the request open for the duration of generation.

---

# Handling Long Content

A lecture routinely exceeds the model's context window, so summarization runs in two stages.

The text is split into overlapping chunks. Each is summarized independently, then the intermediate results are combined into a single structured output. Two prompt versions exist for this reason: one for the per-chunk stage and one for the combining stage.

Chunk size here is smaller than the ingestion pipeline uses and is set inline rather than in configuration. The stated reason is memory safety rather than context fitting.

The AI service additionally enforces a character budget derived from the configured token limit, truncating content that exceeds it and grouping long inputs into batches sized to that limit.

---

# Caching

A stored summary is returned rather than regenerated. The check is specific — it verifies that a summary exists **and** that its overview is populated, so a partially-written record does not count as a cache hit.

There is no invalidation. A summary generated before a lecture's text changed is still returned. Since no path updates a lecture's extracted text after processing, this is currently latent rather than active.

There is also no regeneration path. A poor summary cannot be replaced through the API.

---

# Structured Output Reliability

Requesting structured output from a small local model is unreliable in predictable ways, and the pipeline accounts for it in two places.

**A repair step** strips code fences and trailing separators before parsing, because models frequently wrap structured output in formatting that makes it unparseable. Correcting a recoverable formatting error is preferable to failing on it.

**A parse failure is reported, not raised.** The service returns an error status with the raw output logged, rather than throwing. The gateway converts that into a server error.

The prompt for this capability runs a later version than its predecessor, which is retained in the registry — the earlier version emitted prose where the current one emits structured output. This is the clearest example of the prompt-versioning mechanism described in [05 — AI Service](../architecture/05-ai-service.md#prompt-management).

---

# Access Control

Ownership is verified before generation, through the same lecture-loading path used elsewhere in the module. A request for another user's lecture is refused.

This is one of the modules where ownership checking is applied consistently.

---

# Failure Handling

| Failure | Behavior |
|---|---|
| Lecture not found | Not-found error |
| Lecture belongs to another user | Forbidden |
| Text not yet extracted | Client error explaining the text is unavailable |
| AI service unreachable | The request fails; no retry |
| Generation fails | Error status returned; server error surfaced |
| Structured output unparseable | Error status; raw output logged |

The dependency on extracted text is the practical constraint. A lecture must have completed processing before it can be summarized, which chains it to the upload pipeline described in [Feature 02 — Lecture Upload](02-lecture-upload.md).

---

# Downstream Dependencies

```
Lecture upload → text extraction → summary → quiz
                                          → flashcards
```

Both [Feature 06 — Quiz](06-quiz.md) and [Feature 07 — Flashcards](07-flashcards.md) read the stored summary and fail with a not-found error if it is absent. Neither generates one on demand.

This means a student must visit the summary surface before either study aid becomes available — an ordering the API enforces but does not communicate.

---

# API Surface

| Route | Purpose |
|---|---|
| Lecture summary | Generate on first call, return the stored summary thereafter |

A single route serves both generation and retrieval. There is no separate fetch, no regeneration, and no video equivalent.

Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Route handler, caching, persistence | `backend/src/modules/lecture/lecture.controller.js` |
| Endpoint and response shape | `ai-service/app/api/summary.py` |
| Chunking and map-reduce orchestration | `ai-service/app/services/summary_service.py` |
| Chain and parser | `ai-service/app/langchain/chains.py` |
| Prompt versions | `ai-service/app/langchain/prompts.py` |
| Stored shape | `backend/src/modules/lecture/lecture.model.js` |
| Client surface | `frontend/src/features/lecture/pages/LectureSummaryPage.jsx` |

---

# Discrepancies Affecting This Feature

**Video summaries cannot be generated.** The video record defines the same structured summary field and the AI service accepts a source type parameter, but no route generates one. The field is permanently empty.

**The generating model is recorded as a hardcoded string.** The gateway writes a fixed model name into the summary's metadata rather than reporting what the AI service actually used. If the configured model changes, stored metadata will be wrong.

**The AI service is called with a hardcoded address and no retry**, bypassing the shared client that centralizes both. See [04 — Backend Architecture](../architecture/04-backend-architecture.md#outbound-integration).

**Summarization chunk size is set inline** rather than in the central settings object, unlike the ingestion pipeline's transcript chunking.

**There is no regeneration or invalidation path.** A stored summary is permanent for the life of the lecture.

**Video records define free-text summary and notes fields that nothing writes**, separate from the structured field.

**A notes-generation capability exists in the AI service with a prompt and chain but no endpoint**, and is unreachable.
