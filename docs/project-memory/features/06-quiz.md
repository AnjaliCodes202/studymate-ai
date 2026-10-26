# Feature 06 — Quiz Generation

## Status

**Implemented and operational for lectures.** Generation, retention, answer withholding, and server-side scoring all work end to end. This is one of the few features whose frontend page is genuinely wired to the backend.

Quizzes are generated from a lecture's **structured summary**, not its source text. A lecture without a summary cannot produce a quiz. See [Feature 05 — Summary](05-summary.md#downstream-dependencies).

Last verified against the repository: 2026-08-04.

---

# Purpose

Let a student test recall rather than re-read passively.

The feature's defining design property is that **the student cannot see the answers before attempting**. Correct answers are stored server-side, stripped from every response, and applied only during scoring. This is what separates a quiz from a flashcard deck: the assessment is meaningful because it cannot be trivially inspected.

---

# User-Facing Behavior

A student opens a quiz for a lecture. The first request generates it; subsequent requests return the same questions, so repeated attempts are measured against a consistent set.

Each question presents its text, four options, and a difficulty rating. The student answers all of them and submits, receiving a score, a per-question breakdown of what they chose against what was correct, and an explanation for each.

---

# Generation Flow

```mermaid
graph TD
    A[Student opens quiz] --> B{Quiz already stored?}
    B -->|Yes| C[Return stored quiz, answers stripped]
    B -->|No| D[Load lecture]
    D --> E{Structured summary present?}
    E -->|No| F[Not-found error]
    E -->|Yes| G[Send summary to AI service]
    G --> H[Flatten summary into prompt text]
    H --> I[Generate questions]
    I --> J[Store quiz with answers]
    J --> K[Return quiz, answers stripped]
```

Generation is synchronous, within the request.

---

# Input

The generator receives the lecture's structured summary and flattens it into prompt text, drawing on all four sections: the overview, key concepts with their descriptions, terminology with definitions, and exam topics with their importance ratings.

Working from the summary rather than the source text has a specific consequence. Questions test what the summary captured, which means summary quality bounds quiz quality — a concept the summary missed cannot be tested. It also means the exam-topic prioritization carries through: the material the summary flagged as examination-relevant is the material the quiz emphasizes.

---

# Question Format

| Field | Constraint |
|---|---|
| Question text | Required |
| Options | Exactly four |
| Correct option index | 0–3 |
| Explanation | Why the correct option is right and the others wrong |
| Difficulty | Easy, medium, or hard |

The schema requires **exactly ten questions** with exactly four options each, and the index constrained to the valid range. These constraints are declared in the response schema, which is what shapes the model's output rather than merely validating it.

Explanations are required to cover why the wrong options are wrong, not only why the right one is right — a pedagogical choice rather than a formatting one.

---

# Structured Output Handling

Quiz generation is the most defensive of the generation features, because it demands the most rigid structure from a small local model.

Beyond the shared repair step that strips code fences and trailing separators, the quiz service adds a **recovery pass**: if the expected top-level key is missing from the parsed output, it searches the result for any list and treats that as the question array.

This is an explicit accommodation of a model that produces correct content under an unexpected key. It logs a warning when it activates, so the fallback is observable rather than silent.

---

# Answer Withholding

Every response passes through a transformation that returns the question text, options, and difficulty — and omits the correct index and explanation.

This applies to both generation and retrieval, so there is no request that returns a stored quiz with its answers. Explanations are released only in the scoring response, once an attempt has been made.

---

# Scoring

Scoring is performed by the **gateway**, not the client and not the AI service. Submitted answers are compared positionally against the stored quiz, one point per correct answer.

The response carries the total score, the question count, and a per-question record of the submitted answer, the correct answer, whether it matched, and the explanation.

Two properties follow from scoring server-side: the client never holds the answer key, and the scoring rule cannot be manipulated from the client.

---

# Retention

A quiz is generated once per lecture and reused. The check is a lookup by lecture before generation.

There is **no uniqueness constraint at the database level**, so nothing prevents duplicate quizzes for one lecture beyond this application check. Two concurrent first requests could both find no quiz and both generate.

There is no regeneration path and no invalidation. A quiz is permanent for the life of the lecture.

**Attempts are not recorded.** Scoring returns a result and stores nothing — there is no attempt history, no progress tracking, and no way to compare a second attempt against a first. The score exists only in the response.

---

# Access Control

Both routes require authentication, and both resolve ownership through the parent lecture or video since `SEC-3`.

Quiz generation loads a lecture by identifier without checking that it belongs to the requesting user, and submission loads a quiz by identifier without an ownership check at all. Quizzes carry no owner field, and establishing ownership would require traversing to the lecture and its uploader.

This is a departure from the lecture module, which checks ownership consistently. See [04 — Backend Architecture](../architecture/04-backend-architecture.md#authentication-and-authorization).

---

# Failure Handling

| Failure | Behavior |
|---|---|
| Lecture not found, or no structured summary | Not-found error naming both possibilities |
| AI service unreachable or errors | Server error; the request fails with no retry |
| Response missing the expected key | Recovery pass attempts to locate the question list |
| Response unparseable after recovery | Server error |
| Quiz not found on submission | Not-found error |
| Answers missing or not an array | Client error |

The combined lecture-or-summary error message is a small usability weakness: a student whose lecture exists but lacks a summary receives the same response as one whose lecture does not exist.

---

# API Surface

| Route | Purpose |
|---|---|
| Quiz for a lecture | Generate on first call, return stored thereafter — answers stripped |
| Submit | Score an attempt and return the breakdown |

Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Generation, retention, stripping, scoring | `backend/src/modules/quiz/quiz.controller.js` |
| Routes | `backend/src/modules/quiz/quiz.routes.js` |
| Stored shape | `backend/src/modules/quiz/quiz.model.js` |
| Endpoint | `ai-service/app/api/quiz.py` |
| Prompt assembly and recovery pass | `ai-service/app/services/quiz_service.py` |
| Output contract | `ai-service/app/schemas/quiz.py` |
| Chain | `ai-service/app/langchain/chains.py` |
| Client surfaces | `frontend/src/features/quiz/` |

---

# Discrepancies Affecting This Feature

**Neither route verifies ownership.** Any authenticated user can generate a quiz for any lecture by identifier, and submit against any quiz by identifier.

**Video quizzes cannot be generated.** The quiz record defines a video reference and the route is lecture-only. The field is permanently unused.

**The quiz record permits both a lecture and a video reference, requiring neither.** Nothing at the schema level prevents a record with both or with neither.

**Attempts are not persisted.** Scoring produces a transient result with no history, which precludes progress tracking.

**The generating model is recorded as a hardcoded string** rather than reported by the AI service.

**The AI service is called with a hardcoded address and no retry**, bypassing the shared client.

**The module holds all logic in its controller** — its service and validator files are empty.

**No database constraint enforces one quiz per lecture**; retention rests on an application-level check with a concurrency gap.
