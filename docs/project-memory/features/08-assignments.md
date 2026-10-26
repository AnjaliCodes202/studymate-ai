# Feature 08 — Assignments

## Status

**Partially implemented.** Assignments enter the system by two routes and are processed to extract their individual questions. Everything beyond extraction is defined in the data model but unbuilt.

| Capability | Status |
|---|---|
| Upload and storage | Implemented |
| Import from Google Classroom | Implemented |
| Question extraction and classification | Implemented |
| Status tracking | Implemented |
| Listing assignments | Implemented |
| Solving or guidance | **Planned.** Schema and endpoint exist; neither does anything |
| Submission | **Not implemented** — the frontend calls a route the backend does not expose |

The data model anticipates a solving capability that does not exist. A developer reading the schema alone would conclude the feature is far more complete than it is.

Last verified against the repository: 2026-08-04.

---

# Purpose

Keep track of what has been set and what it actually asks for.

An assignment arrives as an opaque document or a Classroom item. Extraction turns it into a **structured list of individual questions**, each classified by type — which is what makes an assignment something the system can reason about rather than merely store.

---

# User-Facing Behavior

A student uploads an assignment against a subject, optionally supplying a title, category, due date, points, and instructions. The request returns immediately with an identifier and an uploaded status.

Extraction runs in the background. The student polls status and, once parsed, can retrieve the assignment with its extracted questions.

Assignments imported from Google Classroom appear without any upload step, carrying their title, instructions, due date, and points.

A workspace surface exists in the client, along with an upload modal and a card component.

---

# Two Entry Paths

The two paths are deliberately asymmetric.

| | Upload | Classroom import |
|---|---|---|
| Trigger | Student submits a file | Background sync |
| Storage | File written to local disk | No file |
| Extraction | **Queued** | **Not queued** |
| Result | Questions extracted from the document | Metadata only |

Classroom import deliberately does not enqueue extraction. The extraction worker parses an uploaded document, while a Classroom coursework item carries a *description* rather than an attached file — there is nothing for the parser to read. The service comments state this explicitly.

The consequence: **imported assignments never get structured questions.** They hold their title, instructions, due date, and points, and nothing more. Only uploaded documents are parsed.

See [Feature 01 — Google Classroom](01-google-classroom.md#mapping).

---

# Upload and Extraction Flow

```mermaid
graph TD
    A[Student uploads document] --> B[Write to local storage]
    B --> C[Create record<br/>status: uploaded]
    C --> D[Enqueue extraction]
    D --> E[Return identifier]

    D -.-> F[Worker loads record]
    F --> G[Call AI service with file URL]
    G --> H[Download and extract text]
    H --> I[Deterministic chunking by pattern]
    I --> J[Model cleanup and classification]
    J --> K[Return questions + instructions]
    K --> L[Store, status: parsed]
```

Extraction runs **one job at a time** — the lowest concurrency of any queue in the system.

---

# Extraction Strategy

A hybrid approach, and the most interesting technical decision in this feature.

**Stage 1 — Deterministic chunking.** The raw text is split by a pattern matching common question markers: numbered questions in several notations, question prefixes, part and section headings, and lettered subdivisions. Text preceding the first match is treated as instructions.

If the pattern matches nothing, the whole document becomes a single chunk rather than failing — a fallback that keeps a document with unconventional formatting usable.

**Stage 2 — Model cleanup and classification.** The chunks are passed to the model, which repairs boundaries, cleans text, and classifies each question by type.

The division of labour is deliberate: structural splitting is done by rules where rules are reliable, and the model is used for the judgement task — classification and repair — rather than for finding boundaries it might hallucinate.

Extraction metadata is attached recording the parser version, the method, and a timestamp.

---

# Question Structure

| Field | Contents |
|---|---|
| Question number | As it appeared |
| Text | The question |
| Points | Where available |
| Type | Theory, coding, math, or multiple choice |
| Options | For multiple-choice questions |
| Solution | **Defined but never written** |

The solution sub-document is fully specified — an answer, an explanation, source citations with chunk references, retrieval metadata including chunk count and average score, and a generation timestamp. Nothing writes any of it.

Its shape reveals the intended design: solutions were meant to be produced through retrieval against the student's own material, with citations back to it. That capability does not exist.

---

# Status Lifecycle

| Status | Meaning | Reached |
|---|---|---|
| `uploaded` | Stored, awaiting extraction | Yes |
| `parsed` | Questions extracted | Yes |
| `solving` | — | **Never** |
| `completed` | — | **Never** |
| `failed` | Extraction failed | Yes |

Two of the five states are unreachable. The worker sets a status field to `solving` before extraction in a block surrounded by commentary debating whether that is the right value, then the successful path overwrites it with `parsed`. The intermediate state is not meaningfully observable.

---

# Solving and Guidance

**Not implemented.**

An endpoint for assignment guidance is registered on the AI service and has an empty body. It accepts a request, does nothing, and returns nothing.

There is no chain, no prompt, and no gateway route that reaches it. The schema, the two unused statuses, and this endpoint together describe a capability that was designed and not built.

This aligns with the product's stated position: assignment support is limited to understanding what an assignment asks, and producing submittable answers is outside the intended scope. See [00 — Project Overview](../architecture/00-project-overview.md#non-goals).

---

# Access Control

All routes require authentication, and all three resolve ownership through subject → semester since `SEC-3`.

Assignments carry no owner field — ownership runs through subject to semester to user — so establishing it would require two traversals. Both retrieval routes perform this traversal.

Upload verifies that the target subject belongs to the requesting user.

---

# Failure Handling

| Failure | Behavior |
|---|---|
| No file supplied | Client error |
| No subject supplied | Client error |
| Unsupported type or oversized | Rejected by validation |
| Storage write fails | Client error; no record created |
| Record not found during extraction | Job fails |
| AI service unreachable or errors | Status set to failed, reason recorded, job re-raised for retry |
| Response missing questions | Treated as invalid; same handling |

Assignments are the only records that store a **failure reason** on the document itself, exposed through the status endpoint. This is better failure reporting than any other feature offers.

Jobs retry three times with exponential backoff and are retained on failure.

---

# Format Support

Extraction shares the format support described in [Feature 02 — Lecture Upload](02-lecture-upload.md#format-support). Since `AI-3` closed on 2026-08-11, both paths call the same entry point — `load_document` in `ai-service/app/loaders/` — which detects the format from the stored filename and routes it to a loader that can read it: PyMuPDF for PDF, Docling for DOCX and PPTX. The assignment upload controller maps the request's MIME type to a real extension before storing, so the detection has something truthful to work from.

**PDF, DOCX and PPTX assignments all extract.** Legacy DOC and PPT are refused at upload with a 400.

Routing lives in the shared loader package rather than in either service, so the lecture and assignment paths cannot drift apart — which is how they had drifted before, when both called the PDF loader unconditionally.

---

# API Surface

| Route | Purpose |
|---|---|
| Upload | Submit an assignment document |
| Get | Retrieve an assignment with its questions |
| Status | Extraction status, metadata, and failure reason |
| List | Enumerate a student's assignments |

Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Route handlers | `backend/src/modules/assignment/assignment.controller.js` |
| Routes | `backend/src/modules/assignment/assignment.routes.js` |
| Record shape | `backend/src/modules/assignment/assignment.model.js` |
| Extraction orchestration | `backend/src/jobs/assignment.worker.js` |
| Queue policy | `backend/src/queue/assignment.queue.js` |
| Endpoint and guidance stub | `ai-service/app/api/assignment.py` |
| Chunking and classification | `ai-service/app/services/assignment_service.py` |
| Output contract | `ai-service/app/schemas/assignment.py` |
| Classroom import mapping | `backend/src/modules/classroom/classroom.service.js` |
| Client surfaces | `frontend/src/features/assignment/` |

---

# Discrepancies Affecting This Feature

**The solution sub-document is never written**, and two of five statuses are unreachable. The schema describes a solving capability that does not exist.

**The guidance endpoint has an empty body.** It is routed and callable and does nothing.

**The frontend calls a submission endpoint the backend does not expose.** That call will always fail.

**Classroom-imported assignments are never parsed**, so their questions array stays empty — a deliberate decision, but one that makes the feature behave differently depending on how an assignment arrived.

*Previously listed here: "Four of five accepted upload formats cannot be extracted." Resolved by `AI-3` on 2026-08-11 — three formats are accepted and all three extract. See [Format Support](#format-support) above.*

**The AI service is called with a hardcoded address**, bypassing the shared client — though this path does set an explicit long timeout.

**The module holds all logic in its controller** — its service and validator files are empty.

**The worker contains unresolved commentary** debating which status to set mid-extraction, left in place around the code it describes.
