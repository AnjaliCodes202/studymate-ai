# Feature 07 — Flashcards

## Status

**Implemented and operational for lectures.** Generation, deduplication, retention, and deck review work end to end.

Flashcards use a **hybrid generation strategy** — deterministic cards derived directly from the structured summary, augmented by model-generated ones. This makes it the only generation feature in the system that produces useful output even when the AI service is unavailable, and the clearest example of graceful degradation outside the retrieval pipeline.

Like quizzes, decks derive from a lecture's structured summary. See [Feature 05 — Summary](05-summary.md#downstream-dependencies).

Last verified against the repository: 2026-08-04.

---

# Purpose

Support repetitive recall of terminology and concepts.

Because cards derive from the same structured summary that backs quizzes, the terminology a student is drilled on is the terminology the lecture actually introduced, rather than terms drawn from general knowledge.

---

# User-Facing Behavior

A student opens the flashcard deck for a lecture. The first request generates it; subsequent requests return the same deck. Cards are presented with a front and a back, grouped by category, and reviewed one at a time.

The response reports the deck identifier, generation timestamp, source type, and card count alongside the cards themselves.

---

# Generation Strategy

Three stages, in order.

```mermaid
graph TD
    A[Student opens deck] --> B{Deck already stored?}
    B -->|Yes| C[Return stored deck]
    B -->|No| D{Structured summary present?}
    D -->|No| E[Not-found error]
    D -->|Yes| F[Stage 1: Deterministic extraction]
    F --> G[Stage 2: AI enrichment]
    G -->|Success| H[Merge]
    G -->|Failure| I[Continue with deterministic only]
    H --> J[Stage 3: Deduplicate by front]
    I --> J
    J --> K[Store and return]
```

## Stage 1 — Deterministic Extraction

Cards are built directly from the summary's structure, with no model involvement. Three sections map to three card categories:

| Summary section | Card front | Card back | Category |
|---|---|---|---|
| Terminology | The term | Its definition | Terminology |
| Key concepts | The concept title | Its description | The concept's own category, or a default |
| Exam topics | The topic | Its importance and historical appearance | Exam Topic |

Entries missing either half are skipped, so a malformed summary yields fewer cards rather than broken ones.

This stage is pure transformation. It cannot fail for model-related reasons and produces a usable deck on its own.

## Stage 2 — AI Enrichment

The full summary is sent to the AI service, which generates additional conceptual cards — the schema asks for five to ten — intended to cover material the structural mapping would miss.

**This stage is optional by design.** Both a non-success response and a thrown error are caught, logged, and swallowed, and generation proceeds with the deterministic cards alone. The failure is invisible to the student, who receives a smaller deck rather than an error.

This is the feature's most important property: the model improves the deck but is not required for one.

## Stage 3 — Deduplication

Cards are deduplicated on their front text, compared case-insensitively and trimmed. The first occurrence wins.

Order matters here: deterministic cards are added before enriched ones, so a model-generated card duplicating a term already extracted from the summary is discarded in favour of the authoritative definition. The model can add, but cannot overwrite.

---

# Card Format

| Field | Required | Contents |
|---|---|---|
| Front | Yes | Term, concept title, or question |
| Back | Yes | Definition, description, or answer |
| Category | Yes | Grouping label |

All three are required by the stored schema. Categories are open strings rather than an enumeration — the deterministic stage produces three fixed values while enrichment may produce others.

---

# Retention

A deck is generated once per lecture and reused, checked by lookup before generation.

As with quizzes, there is **no database-level uniqueness constraint**, so retention rests on an application check with a concurrency gap between the lookup and the write.

There is no regeneration path and no invalidation. A deck generated while the AI service was down — and therefore containing only deterministic cards — is permanent, with no way to enrich it later. This is the cost of the graceful-degradation design: the degraded result is cached as though it were complete.

---

# Review and Scheduling

**No scheduling exists.** There is no spaced repetition, no review interval, no card-level progress, and no record of which cards a student has seen or found difficult.

The deck is a static, ordered collection. Review is presentational only — the client displays cards and the student flips them. Nothing is recorded.

Cards also cannot be edited, added, or removed by the student. There is no user override of generated content.

---

# Access Control

The route requires authentication but **does not verify ownership**. A lecture is loaded by identifier without confirming it belongs to the requesting user, so any authenticated user can generate or retrieve a deck for any lecture.

Decks carry no owner field; establishing ownership would require traversing to the lecture and its uploader. This matches the quiz module and departs from the lecture module. See [04 — Backend Architecture](../architecture/04-backend-architecture.md#authentication-and-authorization).

---

# Failure Handling

| Failure | Behavior |
|---|---|
| Lecture not found, or no structured summary | Not-found error naming both possibilities |
| AI service unreachable | **Swallowed.** Deterministic cards only |
| AI service returns a non-success status | **Swallowed.** Deterministic cards only |
| Enrichment output malformed | Merged only if it is a proper list; otherwise ignored |
| Summary sections missing | Those card categories are simply absent |
| Persistence fails | Server error |

The merge is defensive: enriched cards are appended only when the response contains an actual list, so a malformed shape degrades to the deterministic set rather than corrupting the deck.

---

# API Surface

| Route | Purpose |
|---|---|
| Deck for a lecture | Generate on first call, return stored thereafter |

A single route serves both generation and retrieval. A video route is present as a commented-out placeholder.

Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Three-stage generation, deduplication, retention | `backend/src/modules/flashcard/flashcard.controller.js` |
| Route | `backend/src/modules/flashcard/flashcard.routes.js` |
| Stored shape | `backend/src/modules/flashcard/flashcard.model.js` |
| Enrichment endpoint | `ai-service/app/api/flashcards.py` |
| Enrichment orchestration | `ai-service/app/services/flashcard_service.py` |
| Output contract | `ai-service/app/schemas/flashcard.py` |
| Chain | `ai-service/app/langchain/chains.py` |
| Client surfaces | `frontend/src/features/flashcards/` |

---

# Discrepancies Affecting This Feature

**The route does not verify ownership.** Any authenticated user can retrieve a deck for any lecture by identifier.

**A degraded deck is cached permanently.** If enrichment fails, the deterministic-only deck is stored and returned forever, with no regeneration path. The graceful degradation succeeds at generation time and fails at the lifecycle level.

**Enrichment failure is invisible.** The student receives a smaller deck with no indication that a stage did not run, and the stored metadata records the model as though enrichment had succeeded.

**Video decks cannot be generated.** The deck record defines a video reference and the route exists only as a comment.

**The deck record permits both a lecture and a video reference, requiring neither.**

**No review state is recorded**, precluding spaced repetition or progress tracking.

**The AI service is called with a hardcoded address and no retry**, bypassing the shared client.

**The module holds all logic in its controller** — its service and validator files are empty.

**No database constraint enforces one deck per lecture.**

**The frontend flashcard client is a stub**; the deck page calls the backend directly with a relative path that does not resolve to the API host. See [06 — Frontend](../architecture/06-frontend.md#api-integration).
