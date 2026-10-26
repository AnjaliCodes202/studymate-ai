# AI Pipeline

## Status

**Implemented and operational**, covering both ingestion and retrieval end to end.

This is the most rigorously engineered subsystem in the repository. It applies deterministic identity, content checksums, source-aware chunking, transactional rollback, duplicate detection, and graceful fallback — properties that are unusual at this stage of a project and that most of the rest of the codebase does not exhibit.

This document describes the pipeline **as one system**. The AI service that hosts it is described in [05 — AI Service](05-ai-service.md); the features that consume it are described in [`features/`](../features/).

Last verified against the repository: 2026-08-15 (source-type and re-indexing claims only; the remaining discrepancies below were last checked on 2026-08-04).

---

# Pipeline Overview

Two directions of flow, sharing one vector collection.

**Ingestion** turns source material into retrievable passages: load → clean → chunk → enrich → deduplicate → embed → store.

**Retrieval** turns a question into a grounded answer: filter → search → rerank → assemble → generate.

```mermaid
graph TD
    Doc[Document] --> Load[Load and extract]
    Vid[Video transcript] --> Load
    Load --> Clean[Clean and normalize]
    Clean --> Chunk[Adaptive chunking<br/>by source type]
    Chunk --> Enrich[Normalize metadata<br/>checksum + deterministic ID]
    Enrich --> Dedupe[Deduplicate or purge]
    Dedupe --> Embed[Batch embed]
    Embed --> Store[(Vector collection)]

    Q[Question] --> Filter[Build ownership<br/>and scope filter]
    Filter --> Search[Similarity search<br/>with diversity]
    Store --> Search
    Search --> Rank[Cross-encoder rerank<br/>fallback on failure]
    Rank --> Ctx[Assemble context]
    Ctx --> Gen[Generate]
    Gen --> Out[Streamed answer<br/>plus sources]
```

---

# Ingestion

Ingestion runs as a session — a single object carrying the scope, ownership, mode, and accumulated statistics for one run. Every stage reads and updates it, which is what makes a run reportable as a unit rather than as a sequence of unrelated steps.

Failures are classified into **retryable** and **non-retryable** types. This distinction is the pipeline's core error contract: a transient infrastructure failure should be attempted again, while empty content or an unusable document should not be. Retrying the latter wastes work and delays the inevitable.

## Stage 1 — Loading

Two loaders share one interface, so every downstream stage is source-agnostic.

The **document loader** accepts already-extracted content. The **transcript loader** accepts timestamped speech segments, discarding empty ones and stamping each with its start time, end time, and position. Both reject empty input as non-retryable.

This is the only stage that knows the difference between a document and a recording. Everything after it operates on a uniform representation.

## Stage 2 — Cleaning

Horizontal whitespace is collapsed, runs of blank lines are reduced to a single paragraph break, and lines are trimmed while paragraph structure is preserved. Content that becomes empty is dropped, and a run where everything becomes empty fails as non-retryable.

Character counts before and after are recorded, giving a measure of how much of the source was formatting rather than content.

## Stage 3 — Adaptive Chunking

The pipeline's most consequential design decision: **chunking strategy is chosen by source type**, because different material has different natural boundaries.

| Source | Strategy | Rationale |
|---|---|---|
| Slides | Preserve slide boundaries; split only slides that are too large | A slide is already a coherent unit; splitting it destroys the grouping the author intended |
| Video transcript | Group adjacent segments into time windows | Speech has no paragraph structure to split on |
| Documents | Recursive splitting on paragraph, line, sentence, then word boundaries | Prose has a natural hierarchy of break points |

Selection is by declared source type **or** by inspecting metadata — the presence of slide numbers or timestamps is enough to route content correctly even when the type was not declared.

### Transcript chunking in detail

Transcript handling is the most carefully constructed path, and three decisions distinguish it:

**Timestamps span the window.** A chunk keeps the start time of its first segment and the end time of its last, so a retrieved passage remains locatable in the recording.

**A short trailing chunk is folded back.** A final group below the minimum size is merged into its predecessor, because a fragment of speech says little on its own and would embed into a near-meaningless vector.

**Overlap repeats text without corrupting timestamps.** The tail of the previous chunk is prepended to the next, so a sentence spoken across a boundary appears whole in at least one chunk — but the timestamps remain those of the chunk's own segments, keeping video seeking exact.

## Stage 4 — Metadata Normalization and Identity

Every chunk is rewritten to a canonical metadata schema, and two identifiers are computed.

The canonical schema is snake_case throughout: lecture, subject, user, upload, source type, page, slide, start and end timestamps, chunk index, and total chunk count. Legacy camelCase keys are accepted on read and normalized on write — the mechanism that keeps previously-indexed content findable. Chunk-level metadata takes precedence over the session default, so a caller can supply ownership per document.

**A content checksum** is computed over the chunk's text.

**A deterministic identifier** is derived from lecture, source type, chunk position, and checksum. This is the property that makes ingestion idempotent: re-ingesting unchanged content produces the same identifiers, so it collides with what is already stored rather than duplicating it. Changed content produces different identifiers and is treated as new.

Video-specific identifiers are attached only when present, so document payloads keep their existing shape — a deliberate backward-compatibility measure.

## Stage 5 — Duplicate Handling

Two modes, selected per run.

**Overwrite** deletes every existing passage matching the lecture and source type, then writes the new set. This is the correct behavior when a document has genuinely changed, since stale passages would otherwise remain retrievable alongside the new ones.

**Deduplicate** — the default — queries which identifiers already exist and writes only the remainder, recording how many were skipped.

Both are defensive: if the collection does not exist, everything proceeds as new; if the duplicate query fails, the run proceeds rather than aborting, accepting possible duplication over guaranteed failure.

## Stage 6 — Embedding and Storage

Chunks are embedded and written in batches.

The distinguishing property is **atomic rollback**: if any batch fails, identifiers written by earlier batches are deleted. Without this, a failure midway would leave a lecture partially indexed — retrievable, but silently missing content, which is worse than being absent entirely because the gap is invisible.

---

# Retrieval

## Stage 1 — Filter Construction

Filters translate scope into vector-store conditions across five dimensions: user, semester, subject, lecture, and source type, plus arbitrary metadata conditions.

Each identity condition matches either the canonical snake_case key or its legacy camelCase form, so content indexed under either scheme is found. All conditions combine as requirements — a filtered search narrows rather than widens.

**The user filter is the isolation mechanism.** All material occupies one collection, so a query without an ownership condition searches every user's content. This is why the chat endpoint rejects a request that supplies no owner rather than proceeding: an omitted filter produces a silent data leak, not a visible error.

## Stage 2 — Search

Similarity search with **diversity-aware selection**: a larger candidate pool is fetched, then a subset is chosen balancing relevance against dissimilarity to what is already selected.

The reason is specific. Straight similarity search over chunked material tends to return several near-identical passages — adjacent chunks covering the same point — crowding out other material that would have contributed. Diversity-aware selection trades a little relevance for coverage.

The pool size is validated and raised if it is too small relative to the requested result count, since diversity selection needs candidates to choose between.

## Stage 3 — Reranking

Retrieved candidates are rescored by a cross-encoder that evaluates each passage against the question directly, rather than comparing precomputed vectors. This is more accurate and more expensive, which is why it runs on a capped candidate set rather than the whole collection.

**Reranking fails soft.** If the model cannot be loaded or fails during scoring, the pipeline logs the fallback and returns the top unranked results. Degraded ordering is preferable to no answer.

Batch size is computed per request and applied through a per-request wrapper rather than by mutating the shared model, so concurrent requests cannot interfere.

Every retrieval emits one log line carrying candidate count, final count, reranking latency, total latency, model identity, and whether fallback activated as `key=value` pairs. No collector consumes them, by decision (`DEP-8`).

## Stage 4 — Context Assembly and Generation

Retrieved passages are formatted into context, bounded by a character budget derived from the configured token limit. Content exceeding it is truncated; long inputs are grouped into batches sized to the limit, which is what allows material longer than the context window to be summarized in stages.

Generation runs through composed chains built fresh per call. For chat, output streams as tokens are produced, and retrieved passages are emitted as a separate event so the answer can be attributed.

---

# Shared and Feature-Specific Stages

| Stage | Shared by | Feature-specific |
|---|---|---|
| Loading | — | Documents and transcripts use different loaders |
| Cleaning | All ingestion | — |
| Chunking | — | Strategy differs by source type |
| Metadata, identity, dedup, embedding, storage | All ingestion | — |
| Filtering, search, reranking | All retrieval | Scope differs by caller |
| Generation | — | Each capability has its own prompt and chain |

The pattern: **the middle of the pipeline is uniform, the ends are not.** Everything between cleaning and storage treats all content identically, and everything between filtering and reranking treats all queries identically. Variation is confined to how content enters and how output is shaped.

One capability diverges structurally. Summaries, quizzes, and flashcards do **not** retrieve — they read stored content directly, because they operate over a whole lecture rather than answering a targeted question. Only chat and assignment extraction use the retrieval path.

---

# Orchestration and Ordering

Ingestion is triggered by background workers, never by a user request. The ordering is a strict dependency chain:

```
Upload → extract text → chunk → embed → index
                ↓
         summary → quiz
                 → flashcards
```

Two consequences follow. **Indexing must complete before a lecture is answerable** — chat against an unindexed lecture retrieves nothing. **The structured summary is a hard prerequisite** for quiz and flashcard generation, which read it rather than the source text.

Ingestion runs synchronously within its worker call. There is no separate indexing queue.

---

# Idempotency and Reprocessing

Idempotency is achieved through deterministic identity, and it holds at two levels.

**Within the pipeline**, re-ingesting unchanged content produces identical identifiers, so duplicate detection skips it. Changed content produces new identifiers and is stored as new — though under the default mode the superseded passages remain unless overwrite is used.

**Above the pipeline**, sparse unique database indexes prevent Classroom synchronization from creating duplicate records, so repeated syncs do not re-enter the pipeline at all.

**Reprocessing exists since `AI-4` closed on 2026-08-25.** `POST /lectures/:id/reindex` re-indexes one lecture in place — ownership-checked, queued on the existing lecture queue — and `backend/scripts/reindex.mjs` rebuilds the whole store from MongoDB and `backend/uploads/`. Re-indexing runs in overwrite mode, so it purges the source's existing points before inserting rather than adding beside them.

---

# Caching

The pipeline caches nothing at request level. There is no cache in front of embedding, retrieval, or generation, and identical questions are answered from scratch each time.

What exists instead is **reuse of stored results**: a generated quiz is returned rather than regenerated, and duplicate detection avoids re-embedding unchanged content. Models are loaded once per process and shared, making model loading a startup cost.

---

# Failure Behavior

| Failure | Behavior |
|---|---|
| Empty input, or all content empty after cleaning | Non-retryable failure |
| Duplicate check fails | Proceed, accepting possible duplication |
| Batch write fails | **Roll back all prior batches**, then fail |
| Indexing fails during document processing | Extraction still succeeds; text returned, indexing marked failed |
| Indexing fails during video processing | Transcript still stored; recording readable but unsearchable |
| Reranking fails | Fall back to unranked results |
| Retrieval returns nothing | Return empty; no ungrounded answer |
| Generation fails mid-stream | Emit an error event, close the stream cleanly |
| No owner supplied | **Reject.** The one fail-closed path |

The principle throughout: an enhancing stage that fails costs quality, not availability — with two exceptions. Partial indexing is rolled back rather than left inconsistent, and missing ownership is refused rather than widened.

---

# Performance and Cost

**Bounded at every stage.** Retrieval fetches a fixed candidate pool, reranks a capped subset, and passes a fixed number of passages to the model. The cost of answering one question does not grow with corpus size. Metadata filtering narrows the search space before similarity is computed, so a single-lecture query does not pay for the whole collection.

**Ingestion cost is linear** in content length, dominated by embedding. Batching amortizes the per-call overhead.

**Everything runs locally**, so there is no per-token cost — but throughput is bounded by the host. The embedding and reranking models run on CPU; thread limits are constrained at import to prevent over-allocation. Generation is bounded by a configured output limit, and the context budget is set below the model's window to leave room for output.

The unbounded cost is video: transcription time scales with recording length and dominates every other stage.

---

# Discrepancies Affecting Pipeline Understanding

Recorded because each would mislead someone reading the code. Not fixed here.

**Chunk sizes are split between configuration and code.** Transcript chunking reads its window, overlap, and minimum size from configuration. Document and slide chunking use values written inline. The centralized-configuration principle holds for one path and not the other.

**The base retrieval factory accepts a reranking flag that does nothing.** It logs and returns the unmodified retriever; reranking is applied by the wrapping layer. Passing the flag at the base level has no effect.

**Documents and video transcripts can both be re-indexed** since `AI-4` closed on 2026-08-25. A transcript correction sets a staleness flag the video worker consumes; a lecture is re-indexed through `POST /lectures/:id/reindex`, and both run the same pipeline in overwrite mode. Passages indexed before a change to extraction or metadata — documents ingested before `AI-2` and `AI-3` still carry the constant source type those items corrected — can now be brought up to date with `backend/scripts/reindex.mjs` rather than by re-uploading.

One gap remains: clearing a source to *empty* leaves its passages indexed, because both loaders reject empty input before the purge can run. That is `AI-9`.

**Default ingestion mode leaves superseded passages in place.** Overwrite is supported but not used by the standard processing paths, so re-ingesting changed content adds new passages without removing the ones they replace.
