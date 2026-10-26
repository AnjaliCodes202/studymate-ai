# Future Roadmap

## Status

**Sparse by necessity.** This document records forward-looking intent, and the repository contains little that is genuinely forward-looking.

Two superseded status files in `docs/` carry roadmap sections, but both are stale — several items they list as upcoming are already built. Where an item on those lists is still unbuilt, it is recorded below with that provenance stated.

Everything else here is **evidence of intent left in the code**: extension points, unused parameters, schema fields nothing writes, and capabilities built but never exposed. These indicate a direction someone had in mind. They are not commitments.

**Nothing in this document describes current behavior.** For what exists, see [00 — Project Overview](../architecture/00-project-overview.md#current-project-status).

Last verified against the repository: 2026-08-04.

---

# Distinguishing Roadmap from Debt

Two categories are easy to confuse and are kept apart deliberately.

**Unfinished work** — something started and left incomplete: a route returning an empty response, an endpoint with an empty body, a stub client. These are defects in the current system and belong in [`technical-debt.md`](technical-debt.md), not here.

**Unstarted intent** — something never begun, evidenced only by a parameter, a field, or a comment anticipating it. That is roadmap.

The distinction matters because the two demand opposite responses. Unfinished work should be finished or removed. Unstarted intent should be evaluated before being started.

Several items below sit near the boundary and are marked where they do.

---

# Evidenced in the Code

Each item here is inferred from something concrete in the repository. The evidence is stated so a reader can judge how firm the intent was.

## Hybrid Retrieval

**Evidence:** An explicit extension point in the reranking layer, annotated for keyword-based retrieval fusion. Also the highest-priority remaining item on the older status document's list.

Retrieval is currently meaning-based only. Combining it with keyword matching would help with exact terms, identifiers, and notation — precisely where semantic similarity is weakest, and precisely what a student searching for a specific formula or term needs.

The extension point is placed where such a stage would attach.

## Query Expansion

**Evidence:** An extension point annotated for multi-query rewriting, immediately before base retrieval.

Rewriting or expanding a question into several variants before retrieval improves recall for poorly-phrased questions. The hook exists; nothing occupies it.

## Metadata Boosting and Relevance Thresholds

**Evidence:** Two further annotated extension points in the reranking layer — one for recency or importance weighting, one for a minimum relevance cutoff.

A threshold in particular would let retrieval return nothing rather than return weak passages, which matters for a system committed to grounding.

## Cross-Lecture and Cross-Subject Retrieval

**Evidence:** The retrieval layer fully supports filtering by subject and semester, and the chat request schema exposes both. No caller supplies either.

The capability exists and is unused. Extending chat beyond a single lecture would require a client surface and a scoping decision, not pipeline work. This is the largest capability gap between what the pipeline can do and what the product does.

Named as a long-term goal in [00 — Project Overview](../architecture/00-project-overview.md#long-term-goals).

## Assignment Solving with Citations

**Evidence:** A fully specified but never-written schema — an answer, an explanation, source citations with chunk references, and retrieval metadata including chunk count and average score. Plus two unreachable status values and a registered endpoint with an empty body.

The schema reveals the intended design precisely: solutions produced through retrieval against the student's own material, with citations back to it.

This sits at the boundary. The endpoint is unfinished work; the capability behind it was never started.

It also collides with a stated non-goal — the product does not complete assignments on a student's behalf. If pursued, it should be as **guidance** rather than answers, and the non-goal should be revisited explicitly rather than quietly.

## Notes Generation

**Evidence:** A complete chain, a registered prompt, and a pinned active version — with no endpoint.

The capability is built and unreachable. Exposing it would require a route and a storage decision, not generation work.

Near the boundary: built-but-unexposed is closer to unfinished than unstarted.

## Video Study Material

**Evidence:** Video records define a structured summary field, the summary endpoint accepts a source-type parameter, and quiz and flashcard records both define a video reference. The flashcard module carries a commented-out video route.

Nothing generates study material from a video. The data model anticipates it throughout.

## Telemetry and Evaluation

**Evidence:** Retrieval emits document counts, latencies, model identity and fallback activation as `key=value` fields on one log line, plus an annotated extension point for tracing. No collector exists, and `DEP-8` closed by making the measurements readable rather than by adding one.

The instrumentation was written for infrastructure that was never attached. A retrieval evaluation pipeline also appears on the older status document's list.

---

# Named in Superseded Status Documents

Items from the two stale `docs/` files that remain unbuilt. Their presence indicates they were once planned; their staleness means the plan may no longer hold.

| Item | Notes |
|---|---|
| Hybrid retrieval | Also evidenced in code, above |
| Vector store indexing optimization | The collection is created with default indexing |
| Caching | No request-level cache exists anywhere |
| Monitoring | See telemetry, above |
| Evaluation pipeline | No fixed evaluation set exists, so retrieval quality cannot be compared across changes |

The same documents also list several items as upcoming that are **already implemented** — lecture-scoped chat, assignment extraction, flashcards, quizzes, summaries, and citations. Those lists should not be treated as a roadmap.

---

# Stated Long-Term Goals

From [00 — Project Overview](../architecture/00-project-overview.md#long-term-goals), which is the authoritative statement of direction:

- Extend from single-lecture answering to reasoning across a subject or semester
- Give students visibility into their own progress and comprehension over time
- Provide guided assistance on assignments that supports understanding rather than substituting for it
- Reach a deployable, operable state with automated testing and monitoring

The second has no foundation in the current system: there is no progress data. Quiz attempts are not persisted, flashcard review is not recorded, and the analytics client is a stub with no backend. Any progress feature begins with recording data that is currently discarded.

---

# Explicitly Out of Scope

Recorded so these are not relitigated. From [00 — Project Overview](../architecture/00-project-overview.md#non-goals):

- **LMS replacement** — the system consumes Classroom, it does not replace it
- **Video conferencing or live sessions** — recorded material only
- **General-purpose chatbot** — answers stay grounded in the student's material
- **Course authoring** — no curriculum creation
- **Instructor or institutional tooling** — the system models one student
- **Completing assignments** — understanding what is asked, not producing submittable answers
- **Collaboration between students** — no sharing or shared workspaces
- **Storage as a product** — material is stored because processing requires it

The Classroom integration is additionally constrained by a self-imposed rule: it is strictly read-only and never writes back, and it restricts itself to Drive files reached through a Classroom material despite holding broader access.

---

# Open Questions

Unresolved decisions a future contributor will have to make. Recorded as questions, not answers.

**Should assignment support extend to guidance?** The schema anticipates it, a non-goal excludes producing answers, and the middle ground — explaining what a question asks, pointing at relevant material — is neither built nor ruled out.

**How should video content become reachable from chat?** Transcripts are indexed under the video's identifier in the field chat filters on, so lecture-scoped chat cannot reach them. Fixing this requires deciding whether video is a kind of lecture, a sibling of it, or something the retrieval scope should span.

**What is the unit of retrieval scope?** The pipeline supports lecture, subject, and semester. The product uses only lecture. Widening it changes what a "conversation" is about and requires a client surface that does not exist.

**Should degraded generated material be regenerable?** A flashcard deck produced while enrichment failed is cached permanently, and a poor summary cannot be replaced. There is no regeneration path anywhere.

**Should the vector store be rebuildable?** It is derived data and the pipeline is designed to rebuild it safely — deterministic identity, overwrite mode, atomic rollback — but no command exposes any of that.

**Does the storage layer need to become real before anything else?** Object storage is configured and bypassed; everything lives on the gateway's disk. This constrains deployment more than any other single fact about the system, and several roadmap items are downstream of it.
