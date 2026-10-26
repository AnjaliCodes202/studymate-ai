# Feature 02 — Lecture Upload

## Status

**Implemented and operational** for PDF, DOCX and PPTX material. Upload, storage, queued processing, extraction, indexing, and status tracking all work end to end.

The upload surface accepts three document formats — PDF, DOCX and PPTX — and extracts all three, since `AI-3` closed on 2026-08-11. Legacy DOC and PPT are refused at upload rather than accepted and failed later. See [Format Support](#format-support).

Last verified against the repository: 2026-08-11.

---

# Purpose

Get written course material into the system and prepare it for retrieval. This is the primary ingestion path — everything the system can answer questions about, summarize, or generate study material from arrives either here or through [Video Processing](03-video-processing.md).

Google Classroom material import terminates in this same pipeline. See [Feature 01 — Google Classroom](01-google-classroom.md#mapping).

---

# User-Facing Behavior

A student uploads a document against a subject. The request returns immediately with an identifier and a queued status — the student is not made to wait for processing.

Processing state is then observable by polling. The record carries an overall status, a percentage, and a named stage, so the interface can report what is happening rather than only that something is.

When processing completes, the lecture is answerable through chat, summarizable, and available as the basis for quizzes and flashcards.

---

# Upload Flow

```mermaid
graph TD
    A[Student submits document] --> B[Validate type and size]
    B --> C[Write to local storage]
    C --> D[Create lecture record<br/>status: uploaded]
    D --> E[Enqueue processing job]
    E --> F[Return identifier<br/>status: queued]

    E -.-> G[Worker picks up job]
    G --> H[Call AI service]
    H --> I[Fetch file over HTTP]
    I --> J[Extract text]
    J --> K[Chunk, embed, index]
    K --> L[Return text and outcome]
    L --> M[Write results to record<br/>status: completed]
```

The client's request ends at step F. Everything below runs in the background.

---

# Validation

Two checks at the boundary, both before storage:

| Check | Rule |
|---|---|
| File type | Accepted by declared content type: PDF, DOCX, PPTX. DOC and PPT are refused with 400 (`AI-3`) |
| Size | 50 MB maximum |

Files are held in memory rather than streamed to disk during upload, which bounds a single upload by available memory.

Type validation trusts the declared content type rather than inspecting file contents.

Schema validation is also applied to the request body, requiring a non-empty title and well-formed semester and subject identifiers. Lecture upload is one of the few routes with declarative validation rather than ad-hoc checks in the handler.

Beyond these, the handler requires a file to be present and returns a client error otherwise.

---

# Storage

The uploaded bytes are written to the gateway's local disk under a generated filename combining a timestamp and a random component — the random part specifically to prevent two files stored in the same millisecond from overwriting each other, which a synchronization loop can easily cause.

The record stores a URL pointing back at the gateway's own static file route. The AI service later fetches the document from that URL over HTTP.

**No external object storage is involved.** `lectureService.storeUploadedFile` writes to the gateway's local disk under `backend/uploads/`, and the URL recorded on the lecture is built from `GATEWAY_PUBLIC_URL`. Until `ARCH-2` closed on 2026-08-24 the helper was called `uploadToCloudinary` and returned a cloud provider's response shape while doing exactly this, which is why the naming used to mislead. See [01 — System Architecture](../architecture/01-system-architecture.md#local-file-storage).

One consequence follows: the gateway and AI service must share a host. Uploaded material was also **publicly readable** by anyone with the URL until `SEC-2` was closed on 2026-08-05; the route now authenticates and checks ownership, and the AI service fetches with a service token.

---

# Processing

The background worker drives the lecture through four recorded stages, writing progress to the record as it advances:

| Progress | Stage |
|---|---|
| 10% | Validating document |
| 30% | Extracting text |
| 60% | Cleaning text |
| 90% | Text extracted |
| 100% | Completed |

The worker validates that the record exists and carries a file location, then calls the AI service, passing ownership — user, semester, and subject — so those values can be stamped onto every indexed passage. Without them the content would be invisible to user-scoped retrieval.

The AI service downloads the file, extracts text page by page, then runs the full ingestion pipeline: cleaning, chunking, metadata normalization, deduplication, embedding, and storage. See [08 — AI Pipeline](../architecture/08-ai-pipeline.md).

Results returned to the worker — extracted text, page count, character and word statistics, document type, indexing outcome, and chunk count — are written onto the record, which is then marked complete.

---

# Format Support

Resolved on 2026-08-11 (`AI-3`). Three formats are accepted and all three are extracted by a loader that can read them.

| Format | Accepted at upload | Extracted by | Structure preserved |
|---|---|---|---|
| PDF | Yes | PyMuPDF | Page numbers |
| DOCX | Yes | Docling | Text (a DOCX has no pagination) |
| PPTX | Yes | Docling | **One document per slide, with `slide_number`** |
| DOC / PPT | **Refused with 400** | — | — |

Extraction is routed by the format detected from the stored filename. PDF stays on PyMuPDF, which is fast and already proven; DOCX and PPTX go to Docling, which was already a declared dependency and imported by nothing. Docling is loaded lazily on first use, because importing it costs roughly 18 seconds warm.

**Legacy DOC and PPT are refused at upload**, with a message naming the supported formats and suggesting DOCX or PPTX. They are OLE2 containers that neither PyMuPDF nor Docling reads, and the only route to supporting them is an external converter such as LibreOffice — a new deployment prerequisite of the kind `DEP-3` was closed to remove. Refusing at the boundary is what keeps the upload contract truthful: nothing is accepted that cannot then be processed.

**Uploads now keep their real extension.** Both the lecture and assignment controllers map the request's MIME type to an extension and pass it to the storage helper, whose `.pdf` default used to apply to everything. The AI service routes on that stored name, so this is what decides whether a deck is read as slides or as a flat page.

**The slide-aware chunking strategy is now reachable.** It preserves slide boundaries and had been dead code, because nothing produced slide-structured content. A PPTX now arrives as one document per slide carrying `slide_number`, and `source_type` carries the real type rather than the constant `"pdf"`, which is the condition that branch tests.

**What the register got wrong, corrected here.** This section previously said PPT/PPTX and DOC/DOCX were not extracted at all. PyMuPDF 1.27 does read OOXML, so real DOCX and PPTX files *did* yield their text — as a single flattened page with no slide boundaries. The damage was structural, not total. Only the legacy OLE2 formats failed outright.

**Files uploaded before 2026-08-11 are not migrated.** They were stored under a `.pdf` name whatever they were, and the original type cannot be recovered from the filename, so they will keep extracting as flat pages. Re-uploading is the only way to gain slide structure. No historical record was altered.

---

# Status Reporting

Two independent status fields exist on the record, and reading only one gives an incomplete picture.

**Overall status** — uploaded, queued, processing, completed, or failed — with a percentage and a named stage.

**Indexing status** — pending, processing, completed, or failed — reported separately.

They can disagree by design. Indexing failure does not fail the lecture: extraction still succeeds and text is stored, so the document remains readable while being unsearchable. This is the graceful-degradation behavior described in [01 — System Architecture](../architecture/01-system-architecture.md#graceful-degradation).

Two endpoints expose these separately. A lecture reporting `completed` may still be missing from retrieval.

---

# Access Control

The lecture module applies ownership checks consistently — on read, delete, and both status endpoints. A request for a lecture belonging to another user is refused.

This is one of the few modules where ownership is enforced uniformly, and since `SEC-2` that extends to the stored file: it is resolved back to its lecture record and served only to the owner, or to the AI service presenting a service token.

---

# Failure Handling

| Failure | Behavior |
|---|---|
| No file supplied | Client error |
| Unsupported type or oversized | Rejected by validation |
| Storage write fails | Client is told upload failed; no record created |
| Record missing or lacking a file location | Job fails |
| AI service unreachable | Retried up to three times with backoff by the shared client, then the job fails |
| Extraction fails | Job fails; record marked failed with progress reset |
| Indexing fails | **Job succeeds.** Text is stored, indexing marked failed |

A failed job is retried up to three times with exponential backoff and retained in the queue for inspection afterwards.

There is no reprocessing path. A lecture whose indexing failed stays unsearchable unless re-uploaded.

---

# Deletion

Deletion verifies ownership, attempts to remove the stored file, then deletes the record. Removal failure is logged and the record is deleted regardless.

Two gaps: the removal call targets the object storage provider that was never written to, so it cannot succeed. And deletion does not cascade — indexed passages remain in the vector store, and derived quizzes, flashcards, summaries, and conversations survive their source lecture.

---

# API Surface

| Route | Purpose |
|---|---|
| Upload | Submit a document |
| List | All lectures |
| Get | One lecture |
| Delete | Remove a lecture |
| Status | Processing status |
| Vector status | Indexing status |
| Summary | Generate or fetch a structured summary |

Four further routes are registered as stubs returning empty responses. Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Route handlers | `backend/src/modules/lecture/lecture.controller.js` |
| Storage, ownership, retrieval | `backend/src/modules/lecture/lecture.service.js` |
| Upload validation | `backend/src/middlewares/upload.middleware.js` |
| Processing orchestration | `backend/src/jobs/lecture.worker.js` |
| AI service client | `backend/src/services/ai/lectureAi.service.js` |
| Extraction and indexing | `ai-service/app/services/document_service.py` |
| Format detection and loader routing | `ai-service/app/loaders/__init__.py`, `loaders/formats.py` |
| Per-format extraction | `ai-service/app/loaders/pdf_loader.py` (PDF), `loaders/office_loader.py` (DOCX, PPTX) |
| Record shape | `backend/src/modules/lecture/lecture.model.js` |

---

# Discrepancies Affecting This Feature

**Deletion targets storage that was never written to** and does not cascade to derived data or indexed passages.

**There is no re-indexing path for documents.** Passages indexed before a change to extraction or metadata stay as they were, so material ingested before 2026-08-11 still carries the flat structure and constant source type that `AI-3` and `AI-2` corrected. That gap is `AI-4`.

**No frontend page uploads a lecture.** The upload flow described above is reachable only through the API. A stub client that returned a placeholder URL without making a request was deleted on 2026-08-13 (`FE-1`); nothing replaced it. See [06 — Frontend](../architecture/06-frontend.md#api-integration).

*Four discrepancies previously listed here — four of five formats unextractable, uploads always stored as `.pdf`, source type always recorded as PDF, and slide-aware chunking unreachable — were resolved by `AI-3` and `AI-2` on 2026-08-11/12. See [Format Support](#format-support) above for what the pipeline does now.*
