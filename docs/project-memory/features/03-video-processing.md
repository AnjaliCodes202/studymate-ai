# Feature 03 — Video Processing

## Status

**Implemented and operational for uploaded video files.** Audio extraction, transcription, timestamped segment storage, and transcript indexing all work end to end.

**YouTube ingestion is accepted but cannot succeed.** A YouTube route exists and creates a record, but nothing in the repository can download a YouTube video, and the processing path passes the page URL to a tool that cannot fetch it. This is described under [YouTube Ingestion](#youtube-ingestion).

Last verified against the repository: 2026-08-04.

---

# Purpose

Make recorded lectures usable in the same way as written material. A recording is a linear medium — finding the two minutes where a concept was explained means scrubbing through an hour. Transcribing and indexing it makes speech searchable by meaning and questionable exactly as a document is.

Timestamps are preserved through the whole pipeline so a retrieved passage remains locatable in the original recording.

---

# User-Facing Behavior

A student uploads a recording against a subject. The request returns immediately with a queued status, which matters more here than anywhere else in the system — transcription of an hour-long lecture is the longest-running operation the system performs.

Processing state is observable by polling. When complete, the transcript is stored as timestamped segments and the recording is answerable through retrieval alongside written material.

Client surfaces exist for a video library, a player room, a transcript viewer, and a chat sidebar.

---

# Processing Pipeline

```mermaid
graph TD
    A[Student uploads recording] --> B[Write to local storage]
    B --> C[Create video record<br/>status: uploaded]
    C --> D[Enqueue job]
    D --> E[Return identifier<br/>status: queued]

    D -.-> F[Worker resolves file path]
    F --> G[Attach ownership]
    G --> H[Call AI service]
    H --> I[Extract audio via FFmpeg]
    I --> J[Transcribe]
    J --> K[Group into time windows]
    K --> L[Embed and index]
    L --> M[Return transcript and outcome]
    M --> N[Store transcript segments]
    N --> O[status: completed]
```

---

# Storage and Path Resolution

Uploaded video is written to the gateway's local disk under a generated filename, and the record stores a relative path rather than a URL.

The worker turns that relative path into an **absolute gateway URL** — `${GATEWAY_PUBLIC_URL}/uploads/<filename>` — and the AI service fetches it back through the authenticated uploads route, streaming it to a temporary file that FFmpeg then reads. Until `ARCH-3` closed on 2026-08-24 the worker sent an absolute filesystem path and the AI service opened it directly from the gateway's disk, which is why the two services had to share a host.

This is the one place in the system where two services communicate through the filesystem rather than over HTTP. Documents are fetched by URL; video is read by path. The consequence is that **the gateway and AI service cannot be placed on different hosts** — a constraint that does not exist for any other workflow.

---

# Audio Extraction

Audio is extracted by invoking FFmpeg as an external command, producing uncompressed mono audio at 16 kHz — the format the transcription model expects. Work happens in a temporary directory that is cleaned up automatically.

**FFmpeg is a hard runtime dependency of this feature, and pip cannot install it.** It is a command-line tool and must be installed separately and be on the path. It is declared in the header of `ai-service/requirements.txt` and in [Developer Guidelines](../development/developer-guidelines.md#installation), which carries the per-platform install commands.

**Its absence is scoped to this feature.** No other capability of the AI service uses FFmpeg — `faster-whisper` decodes through PyAV, which bundles its own libraries — so the service starts and serves chat, summaries, flashcards, quizzes, assignments and retrieval without it. Since `DEP-3` closed on 2026-08-10:

- the AI service **logs a warning at startup** when FFmpeg is not on the path, and starts anyway;
- audio extraction **resolves the executable before running it** and raises an explicit error naming FFmpeg when it is absent, instead of the bare command-not-found the operator used to see.

`ai-service/test_ffmpeg_dependency.py` guards both, simulating a present and an absent FFmpeg through the path rather than requiring the real tool.

---

# Transcription

Transcription uses a local speech model loaded once and reused across requests, so model loading is a startup cost rather than a per-video one. It runs on CPU with quantized weights, using the smallest available model size — a deliberate trade of accuracy for the ability to run locally without a GPU.

The result is a list of segments, each carrying a start time, an end time, and text. Empty segments are discarded.

A recording that produces no transcript is reported as skipped rather than failed. There is nothing to index, but nothing went wrong.

---

# Segmentation and Timestamps

Transcript segments are stored individually rather than embedded in the video record, indexed by video and start time so a transcript can be retrieved whole and ordered by time.

For indexing, segments are regrouped into larger time windows, because a single utterance is too small to embed meaningfully. Three decisions govern this, all described in [08 — AI Pipeline](../architecture/08-ai-pipeline.md#transcript-chunking-in-detail):

- A window keeps the start time of its first segment and the end time of its last
- A short trailing window is folded back into its predecessor
- Overlap repeats text across boundaries **without** corrupting timestamps, so seeking stays exact

The timestamp treatment is what makes a retrieved passage locatable in the recording rather than merely attributable to it.

---

# Ownership Propagation

The video record carries its owner directly, mirroring lectures. The schema comment states the reason: without it, transcript passages cannot be stamped with an owner and become invisible to user-scoped retrieval.

The worker loads ownership explicitly and passes it with the job. The AI service warns when it is absent, and indexes the content anyway — producing passages that exist but can never be retrieved.

---

# Graceful Degradation

Video processing has the clearest degradation behavior in the system, because the expensive stage and the fragile stage are different.

Transcription is slow and costly. Indexing depends on an external service. If indexing fails, **the transcript is still returned and stored** — the recording remains readable and its transcript viewable, while search will not find it. Throwing away an hour of transcription because the vector store was briefly unavailable would be the worse outcome.

The worker distinguishes the two: an indexing failure marks the record with a dedicated failure stage while the transcript is already persisted.

---

# YouTube Ingestion

A YouTube route accepts a title, URL, and subject, creates a record marked as a YouTube source, and queues the same processing job as an uploaded file.

**It cannot succeed.** The worker only resolves local upload paths; a YouTube URL is passed through unchanged to the AI service, which hands it to FFmpeg. FFmpeg cannot fetch a YouTube page URL, and **no YouTube download capability exists anywhere in the repository** — no downloader library appears in any manifest or import.

The job will fail at audio extraction and exhaust its retries. The record is left in a failed state.

The capability is therefore **routed, recorded, and non-functional**. It should be treated as Planned. See [00 — Project Overview](../architecture/00-project-overview.md#current-project-status).

---

# Transcript Editing

A route exists to update a video's transcript, allowing correction of transcription errors.

Edits do not propagate to indexed content. Corrected text is stored, but the passages already embedded from the original transcription remain unchanged, and no reprocessing path exists. A correction improves what a student reads and not what retrieval finds.

---

# Failure Handling

| Failure | Behavior |
|---|---|
| Video record missing | Job fails |
| FFmpeg absent or extraction fails | Job fails and retries; ultimately failed |
| YouTube URL supplied | Fails at extraction |
| No transcript produced | Reported as skipped; not a failure |
| Indexing fails | **Transcript still stored.** Record marked with a vectorization-failed stage |
| Ownership missing | Indexed but permanently unretrievable |
| AI service unreachable | Retried three times with backoff, then failed |

Jobs run five at a time and retry three times with exponential backoff. Failed jobs are retained for inspection.

---

# API Surface

| Route | Purpose |
|---|---|
| Upload | Submit a recording |
| YouTube | Submit a link — non-functional |
| List | Videos |
| Get | One video |
| Status | Processing status |
| Update transcript | Correct transcript text |
| Chat | Registered as a stub returning an empty response |

Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Route handlers and upload storage | `backend/src/modules/video/video.controller.js`, `video.routes.js` |
| Processing orchestration and path resolution | `backend/src/jobs/video.worker.js` |
| AI service client | `backend/src/services/ai/videoAi.service.js` |
| Audio extraction, transcription, indexing | `ai-service/app/services/video_service.py` |
| Transcript chunking | `ai-service/app/langchain/ingestion.py` |
| Record shapes | `backend/src/modules/video/video.model.js`, `transcriptSegment.model.js` |
| Client surfaces | `frontend/src/features/video/` |

---

# Discrepancies Affecting This Feature

**YouTube ingestion is accepted but impossible.** No download capability exists; the URL reaches a tool that cannot fetch it.

~~**FFmpeg is an undeclared hard dependency.**~~ Resolved 2026-08-10 (`DEP-3`): declared in the `requirements.txt` header and the developer guidelines, warned about at startup, and reported explicitly when video processing needs it and cannot find it.

**Video transcripts are indexed under the video's identifier as their lecture scope.** The AI service assigns the video identifier to the field that chat filters on. Retrieval scoped to a lecture will therefore never return video content, and retrieval scoped to a video only works if the video identifier is supplied where a lecture identifier is expected. The video chat route that would exercise this is a stub.

**Transcript edits do not reach indexed content**, and no reprocessing path exists.

**The video module holds all logic in its controller** — its service and validator files are empty. See [04 — Backend Architecture](../architecture/04-backend-architecture.md#how-consistently-it-is-applied).

**Video records define free-text summary and notes fields that nothing writes.** The structured summary field is the one in use.

**Two video routes are stubs returning empty responses**, including video chat.

**The frontend video client is a stub**; the pages that work call the backend directly with a hardcoded host.

**A superseded copy of the video service remains** alongside the live one and is not imported.
