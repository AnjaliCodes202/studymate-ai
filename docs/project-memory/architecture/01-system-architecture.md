# StudyMate AI System Architecture

## Status

**Implemented and operational in a local development environment.**

The architecture described here is the architecture in the repository, not a target state. All three services exist, communicate as described, and carry the complete flow from material ingestion through retrieval-augmented answering.

What is architecturally settled:

- The three-service split — web client, API gateway, AI service — is implemented and consistently observed.
- Asynchronous processing through a job queue is implemented for all four long-running workloads.
- Retrieval is user-scoped and enforced at the AI service boundary.
- Retrieval and ingestion pipelines degrade rather than fail outright.

What is not yet settled:

- **Background workers are not separate processes.** They are started inside the API gateway process. The queue boundary is real; the process boundary is not. This materially affects how the system scales and is described in [Scalability](#scalability) and [Architectural Discrepancies](#architectural-discrepancies-affecting-understanding).
- **External object storage is configured but never used.** All uploaded material is written to the gateway's local disk, which requires the gateway and the AI service to share a host.
- **Two different call paths to the AI service** coexist, with different reliability and configuration properties.

There is no containerization, orchestration, deployment configuration, or service discovery. Every service address resolves to a local host and port.

One boundary changed on 2026-08-05. The gateway's uploads route is no longer a public static mount: it authenticates, and the AI service — which holds no session and makes no authorization decisions — presents a shared service token to fetch documents. The AI service remains the least-privileged component; it gained a credential for reading files the gateway had already authorized, not authority of its own.

Last verified against the repository: 2026-08-05.

---

# Architecture Overview

StudyMate AI is a three-service system built around one structural decision: **interactive request handling and heavy computation are separated by a queue, and never share a request.**

A student's browser talks to exactly one service. That service — the API gateway — owns identity and records, and decides whether a request can be answered immediately or must be deferred. Work that cannot complete inside an HTTP request is placed on a queue and performed in the background. All model execution, text extraction, transcription, indexing, and retrieval happens in a separate AI service that owns no user records and makes no authorization decisions.

Two paths run through the system in opposite directions. **Material flows in**: uploaded or imported, queued, extracted, divided into passages, embedded, and stored in a vector database. **Questions flow out**: received by the gateway, forwarded to the AI service, answered from passages retrieved out of that same vector store, and streamed back with their sources attached.

```mermaid
graph TD
    FE[Frontend<br/>React SPA]
    BE[Express Backend<br/>API Gateway]
    Q[BullMQ + Redis<br/>Job Queue]
    AI[FastAPI<br/>AI Service]
    VDB[Qdrant<br/>Vector Database]
    LLM[LLM<br/>Qwen via Ollama]

    FE -->|HTTPS / SSE| BE
    BE -->|enqueue deferred work| Q
    Q -->|dispatch to worker| BE
    BE -->|synchronous requests| AI
    AI -->|store and search vectors| VDB
    VDB -->|retrieved passages| AI
    AI -->|grounded prompt| LLM
    LLM -->|streamed tokens| AI
    AI -->|streamed response| BE
    BE -->|streamed response| FE
```

The queue returns to the gateway in this diagram because that is where workers currently execute. See [Architectural Discrepancies](#architectural-discrepancies-affecting-understanding).

---

# System Components

## Frontend

**Purpose.** The student-facing application. It is the only component a user interacts with directly.

**Responsibilities.** Renders every user surface — authentication, subject and lecture browsing, reading, chat, quizzes, flashcards, video playback, assignments, and Classroom onboarding. Sends every request to the API gateway. Consumes streamed responses incrementally so answers appear as they are produced rather than after completion. Guards routes so unauthenticated users cannot reach application surfaces.

**What it owns.** Presentation, navigation, client-side view state, and the rendering of streamed output. It owns the decision of how information is displayed.

**What it does NOT own.** It owns no course knowledge and no authority. It never contacts the AI service, the vector database, or any third-party service directly. It does not decide who a user is — identity travels in a session cookie the client cannot read, and the client never supplies a user identifier. Route protection in the client is a usability measure, not a security boundary; the real enforcement is at the gateway.

## Express Backend

**Purpose.** The API gateway and the system's authority on identity and record-keeping. It is the single entry point for the frontend.

**Responsibilities.** Authenticates every request. Owns the canonical record of what exists — accounts, semesters, subjects, lectures, videos, assignments, conversations, and generated study material. Accepts uploads and places them in storage. Decides whether work is answered immediately or deferred to the queue. Calls the AI service for anything requiring model execution. Relays streamed responses to the client while capturing them for persistence. Enforces that a student's requests only ever touch their own material.

**What it owns.** Identity, sessions, authorization, the domain data model, processing state, and the orchestration of long-running work.

**What it does NOT own.** It performs no model execution, no text extraction, no transcription, no embedding, and no retrieval. It does not know how retrieval works, which models are in use, or how passages are ranked. It holds no vectors and issues no queries against the vector database.

## BullMQ

**Purpose.** The mechanism that defers slow work off the request path.

**Responsibilities.** Provides four independent queues, one per long-running workload: lecture processing, video processing, assignment extraction, and Google Classroom synchronization. Each carries its own retry policy, backoff schedule, and concurrency limit, tuned to the workload. Retains failed jobs for inspection while discarding completed ones. Supports deterministic job identity, which is used to prevent a user from starting two concurrent Classroom syncs.

**What it owns.** Job lifecycle: queuing, dispatch, retry, backoff, concurrency, and failure retention. It owns the guarantee that submitting work and performing it are separate events.

**What it does NOT own.** It owns no business logic and no domain state. Progress and outcome are written to the primary database by the worker, not held in the queue. The queue is a coordination mechanism, not a source of truth.

## Redis

**Purpose.** The backing store for the job queue.

**Responsibilities.** Persists queued jobs, their state, and their retry bookkeeping. Provides the shared coordination point through which work is dispatched.

**What it owns.** Transient job state only.

**What it does NOT own.** It holds no application data, no cache of domain records, no session state, and no user content. Sessions are carried in signed tokens rather than server-side storage, so Redis is not on the authentication path. Its loss would cost in-flight jobs, not user data.

## FastAPI AI Service

**Purpose.** The system's entire intelligence layer, isolated behind one HTTP boundary.

**Responsibilities.** Extracts text from documents. Extracts audio from video and transcribes it. Cleans, divides, and enriches content into retrievable passages. Computes embeddings. Writes passages to the vector database with the metadata that identifies their owner and origin. Retrieves and reranks passages for a query. Composes grounded prompts and executes them against the language model. Streams generated output. Produces structured summaries, quizzes, flashcards, and extracted assignment questions.

**What it owns.** Every model decision and every retrieval decision — chunking strategy, embedding model, retrieval parameters, reranking, prompt construction, and generation settings. It owns the contents of the vector database.

**What it does NOT own.** It owns no user accounts, no sessions, and no domain records. It does not authenticate callers and does not decide what a user is permitted to see. It receives ownership as a parameter and applies it as a filter — but the decision that a given user may query a given lecture was already made by the gateway. It writes nothing to the primary database; results are returned to the caller, which persists them. Its one enforcement is a fail-closed refusal to perform retrieval when no owner is supplied, which prevents an unscoped query rather than making an authorization judgement.

## MongoDB

**Purpose.** The primary database and system of record.

**Responsibilities.** Stores accounts and credentials, refresh tokens, the academic hierarchy of semester → subject → lecture, videos and their transcript segments, assignments, conversations and their messages, generated summaries, quizzes, flashcards, Classroom connection records, and synchronization run history. Also stores processing state — status, progress, and stage — for every asynchronous workload.

**What it owns.** All durable domain state. It is authoritative for what exists and who owns it.

**What it does NOT own.** It holds no embeddings and supports no semantic search. It stores the text of transcripts and documents, but finding material by meaning is the vector database's role. Access to it is exclusive to the gateway; the AI service never connects to it.

## Qdrant

**Purpose.** The vector database, and the substrate that makes meaning-based retrieval possible.

**Responsibilities.** Stores the embedded representation of every processed passage in a single collection, together with the metadata identifying its user, semester, subject, lecture, and source type. Executes similarity search with diversity-aware selection and applies metadata filters at query time. The collection is created on first use if absent, using configured dimensionality and distance metric.

**What it owns.** Embeddings, their associated metadata, and similarity search.

**What it does NOT own.** It is not a system of record. Everything in it is derived from material stored elsewhere and is reproducible by reprocessing. It performs no ranking beyond similarity — relevance reordering happens in the AI service. It enforces no access control of its own; isolation between users is a consequence of the metadata filters applied to every query, which is why an unfiltered query is treated as a defect rather than a broad search.

## Local File Storage

**Purpose.** Uploaded documents are stored on the **gateway's own filesystem**, under `backend/uploads/`. This is the system's storage layer, and it is a deliberate choice rather than an unfinished one.

**Responsibilities.** All three document upload paths — manual lecture upload, assignment upload, and Google Classroom material import — go through one helper, `lectureService.storeUploadedFile`, which writes the bytes and returns `{ filename, url }`. Video writes to the same directory through its own multer disk storage.

**How the URL is built.** `GATEWAY_PUBLIC_URL` gives the origin; the path is always `/uploads/<filename>`. It has to be absolute because the AI service fetches the document over HTTP from another process, where a relative path resolves to nothing. It defaults to `http://localhost:5000` — the literal that used to be hardcoded — so records written before `ARCH-2` still resolve without migration.

**How it is protected.** The `/uploads/:filename` route authenticates every request and resolves the file's owner from the record that stored it (`SEC-2`). The AI service, which holds no session, presents the shared service token instead. **Local storage and that route are one design**: the gateway can enforce ownership precisely because it holds the bytes.

**Everything the AI service reads goes through that route.** Documents always did; video joined them when `ARCH-3` closed on 2026-08-24. Video used to be handed to the AI service as an absolute path on the gateway's disk, which it opened directly — so the two services had to share a host, and the contract also depended on the worker's working directory. The worker now sends `${GATEWAY_PUBLIC_URL}/uploads/<filename>`, and the AI service streams it to a temporary file before FFmpeg touches it.

The AI service will fetch from **one origin only**, `GATEWAY_BASE_URL`, and only from `/uploads/<single filename>`. That check is load-bearing rather than defensive: accepting a URL is what makes the service capable of fetching, and a `youtube` video record holds a URL the student supplied. The gateway refuses to forward anything that is not a stored upload, and the AI service refuses anything off-origin, so neither side is the only lock.

**Deletion.** Deleting a lecture deletes its file first, and the record **only if the file is gone**. If the file cannot be removed the record is kept and the request fails with a 500, because deleting the record would strand the bytes: nothing would resolve their owner, so they would be unreachable through the uploads route and invisible to every listing — `BE-7`'s defect recreated. A file that is already absent is not a failure and deletion proceeds.

### Cloudinary is not the storage backend

A Cloudinary client is configured in `src/config/cloudinary.js` and **is called by nothing**. Its credentials are the environment template's placeholders, so it could never have worked.

Until 2026-08-24 this was genuinely misleading rather than merely redundant: the storage helper was named `uploadToCloudinary` and returned the provider's response shape (`public_id`, `secure_url`) while writing to local disk, and lecture deletion called `cloudinary.uploader.destroy` on an object that had never been created — failing silently every time and leaving the real file on disk forever. `ARCH-2` and `BE-7` closed both on that date.

One persisted field still carries the old name. `cloudinaryPublicId`, on the Lecture and Assignment schemas, holds the **local filename**, and `utils/uploadOwnership.js` resolves ownership by querying it. It was deliberately not renamed: there is no migration tooling (`DB-4`) and every existing record depends on it. It is not evidence that Cloudinary is in use.

**Object storage remains a future option, not a pending task.** Moving uploads to a provider would take them out from behind the ownership-checked route and would need signed, expiring URLs to stay safe — a security design decision. `ARCH-3` is the item that still matters here: the AI service reads **video** straight off the gateway's filesystem by absolute path, which couples the two services to one host whatever the document storage does.

## Google Classroom

**Purpose.** An external source of course material, removing manual upload for students whose institution uses it.

**Responsibilities.** Provides the student's active courses, coursework, and attached materials. Attached files are retrieved through Google Drive, which is a second Google surface the integration depends on. Access is delegated by the student through OAuth and can be revoked by them at any time.

**What it owns.** The upstream truth about courses and coursework. StudyMate mirrors it and never writes back.

**What it does NOT own.** It has no authority inside StudyMate. Imported records become ordinary domain records and follow the same processing path as manual uploads. The integration is strictly read-only: no coursework is created, modified, or submitted. Its availability is not required for the rest of the system to function — a lost or revoked connection disables synchronization only.

## LLM

**Purpose.** Generation. It turns retrieved passages and a question into an answer.

**Responsibilities.** Produces streamed conversational answers grounded in supplied context, and structured output for summaries, quizzes, flashcards, and assignment extraction. It is accessed through an OpenAI-compatible interface served by a locally running Ollama instance, which makes the specific model a configuration value rather than an architectural commitment.

**What it owns.** Language generation, and nothing else.

**What it does NOT own.** It is stateless with respect to the system. It holds no conversation history, no user data, and no course knowledge. Everything it needs arrives in the prompt. It is deliberately not the source of factual content — it is expected to compose an answer from passages it is given, not to answer from its own training.

Two further models run **inside** the AI service process rather than as external services: an embedding model that converts text to vectors, and a cross-encoder that reorders retrieved passages by relevance. They are loaded once and shared, and are not network dependencies.

---

# Service Responsibilities

The split exists for four reasons, each of which would independently justify a boundary.

**Different runtimes.** The interactive layer is JavaScript; the model layer is Python, where the machine-learning ecosystem lives. This is not incidental — the split follows the tooling rather than fighting it.

**Different failure characteristics.** Model execution is slow, memory-hungry, and dependent on external services that may be unavailable. Identity and record-keeping must remain fast and reliable. Coupling them would let a model failure take down authentication.

**Different rates of change.** Retrieval parameters, prompts, and model selection change frequently and experimentally. The domain model changes slowly and carefully. Separating them means retrieval can be tuned without touching the system of record.

**Containment of authority.** Concentrating identity and authorization in one service means there is exactly one place where "may this user see this?" is answered. The AI service is deliberately powerless: it holds no credentials, makes no authorization judgements, and cannot widen its own access.

## Frontend Responsibilities

Presentation and interaction. Rendering streamed output incrementally. Sending authenticated requests to the gateway and nothing else. It performs no direct integration with any other component of the system.

## Backend Responsibilities

Authentication and session management. Authorization for every request. Ownership of the domain model and all durable state. Accepting uploads and placing them in storage. Deciding synchronous versus deferred handling. Enqueuing work. Calling the AI service and relaying its output. Persisting AI-produced results. Tracking and exposing processing state. Integrating with Google, and holding the credentials that integration requires.

The gateway is also the only component that decides what a user may access. That decision is made before any work is dispatched, and ownership then travels with the work so downstream stages can apply it as a filter.

## AI Service Responsibilities

Text extraction. Audio extraction and transcription. Cleaning, chunking, and metadata enrichment. Embedding. Writing to and querying the vector database. Retrieval, filtering, and reranking. Prompt construction and generation. Streaming output. Producing structured study material.

It answers only what it is asked, scoped to the ownership it is given. It initiates nothing and does not know what a semester or a subject means beyond being values it filters on.

## Queue Responsibilities

Accepting deferred work, dispatching it, retrying it under a per-workload policy, limiting concurrency, and preventing duplicate concurrent runs where that matters. Its architectural contribution is a guarantee: no user-facing request waits on a document extraction, a transcription, or a term's worth of Classroom imports.

## Database Responsibilities

The primary database is authoritative for everything durable and is the sole source of truth for ownership. The vector database is a derived index — authoritative for nothing, reproducible by reprocessing, and valuable only for search. This distinction matters operationally: losing the vector store costs reprocessing time; losing the primary database costs user data.

---

# High-Level Data Flow

All eight workflows follow one of two shapes. Ingestion workflows are deferred, tracked, and eventually consistent. Query workflows are synchronous and answered within the request.

## Lecture Upload

The student submits a document. The gateway validates it, writes it to local storage and records a locally-served URL for it, creates a lecture record marked as uploaded, places a processing job on the queue, and returns immediately with an identifier. The client polls status while processing proceeds.

The background worker updates progress as it advances and asks the AI service to process the document. The AI service fetches the stored file, extracts its text, divides it into passages, stamps each with ownership and origin metadata, embeds them, and writes them to the vector database. Extracted text, document statistics, and indexing outcome return to the worker, which writes them onto the lecture record and marks it complete. The lecture is then answerable.

## Video Upload

The student uploads a recording or supplies a YouTube link. The gateway creates a video record, queues a processing job, and returns. Uploaded files are written to the same local storage as documents and, since `ARCH-3`, are addressed the same way: by URL through the authenticated uploads route. **The YouTube branch stores a link that nothing can process** — no downloader exists — and the worker now refuses such a record rather than forwarding its URL to the AI service.

The worker resolves the file location, attaches ownership, and calls the AI service. The AI service extracts the audio, transcribes it into timestamped segments, groups the transcript into time-based passages, embeds them, and writes them to the vector database. The transcript returns to the worker, which stores the segments and marks the video complete.

Indexing failure is handled distinctly from transcription failure: the transcript is stored regardless, so the recording remains readable even when it is not searchable.

## Google Classroom Sync

The student initiates a sync. The gateway creates a run record, queues the job under an identifier derived from the user so a second concurrent sync cannot start, and returns. Progress and stage are written to the run record throughout.

The worker obtains an access token, resolves the student's active semester, and walks their active courses. Courses become subjects, coursework becomes assignments, and attached files are downloaded and enter the lecture pipeline — landing in the same local storage and being processed exactly as a manual upload would be. Material already imported is recognized and skipped rather than re-downloaded. Courses no longer present are archived.

The run is deliberately tolerant: a failing course or material is recorded as an error and the sync continues, finishing as partial. Only conditions that cannot succeed on retry — a revoked grant, a malformed request, a missing scope — stop the run outright, and a revoked grant additionally marks the connection disconnected.

## AI Chat

The student asks a question about a lecture. The gateway authenticates the request, loads or creates the conversation for that student and lecture, appends the question, and opens a streaming connection to the AI service carrying the question, the owning user, the lecture scope, and a session identifier derived from the conversation.

The AI service refuses the request outright if no owner is supplied. Otherwise it retrieves candidate passages filtered to that user and lecture, reorders them by relevance, composes a prompt from them, and streams generated tokens back. Source passages are emitted alongside the answer.

The gateway relays that stream to the browser as it arrives while simultaneously reading it, so that when the stream ends it can persist the complete answer and its sources to the conversation. The student sees output immediately; history is written once, at completion.

## Summary Generation

The gateway requests a summary for a lecture from the AI service, supplying the extracted text. The AI service generates a structured result — overview, key concepts, terminology, and examination topics — which the gateway stores on the lecture record. This is synchronous rather than queued.

The structured summary is the input to the two workflows that follow, which makes it a prerequisite rather than an optional artifact.

## Quiz Generation

On request, the gateway first checks whether a quiz already exists for the lecture and returns it if so. Otherwise it requires the lecture's structured summary, sends it to the AI service, receives generated questions with answers and explanations, and stores them.

Correct answers are stripped from every response to the client. Submitted answers are scored by the gateway against the stored quiz, so answers are never exposed before an attempt.

## Flashcards

The gateway sends the lecture's structured summary to the AI service, which returns enriched card content, and stores the resulting deck. Because cards derive from the same structured summary that backs quizzes, both test the material the lecture actually introduced.

## Assignment Extraction

The student uploads an assignment. The gateway stores the file, creates a record, queues an extraction job, and returns. The worker sends the stored file location to the AI service, which fetches and analyses it and returns the individual questions, instructions, and extraction metadata. The worker writes these to the record and marks it parsed. Failures are recorded on the record with their reason and re-raised so the queue's retry policy applies.

---

# External Integrations

Every integration below exists in the repository. Nothing is listed speculatively.

| Integration | Role | Failure impact |
|---|---|---|
| **MongoDB** | Primary database and system of record. Connected exclusively by the gateway, which will not start without it. | Total. The system cannot operate. |
| **Redis** | Backing store for all four job queues. | Deferred work stops. Already-processed material remains queryable, and synchronous paths continue. |
| **Qdrant** | Vector database holding all embedded passages in a single collection. Connected exclusively by the AI service. | Retrieval and indexing fail. Records, transcripts, and previously generated material remain intact. |
| **Cloudinary** | **Not the storage backend, and no longer reached at all.** Configured with placeholder credentials and called by nothing since `ARCH-2` / `BE-7` closed on 2026-08-24. Uploaded material is written to the gateway's local disk. | None. Nothing depends on it. |
| **Gateway local filesystem** | The effective storage layer. Holds all uploaded documents, imported Classroom materials, and video. Served over HTTP to the AI service for documents, behind an authenticated route; read as a direct path for video. | Total for ingestion. All upload and processing paths depend on it. |
| **Ollama** | Local host for the language model, exposed through an OpenAI-compatible interface. | All generation fails — chat, summaries, quizzes, flashcards, assignment extraction. Retrieval and ingestion continue to work. |
| **Google OAuth** | Delegated authorization for Classroom access. Grants are held per user and refreshed as needed; credentials are stored encrypted. | New connections cannot be established and existing ones cannot be refreshed. |
| **Google Classroom API** | Source of courses, coursework, and material references. Read-only. | Synchronization fails. Already-imported material is unaffected. |
| **Google Drive API** | Retrieves the files attached to Classroom materials. Unsupported types and oversized files are skipped rather than treated as failures. | Material import fails; course and coursework import can still succeed, and the run completes as partial. |
| **Hugging Face model artifacts** | The embedding model and the cross-encoder used for reranking. Retrieved once and then executed locally inside the AI service process. | Only affects a cold start with no cached artifacts. Once resident, they are not a network dependency. |

Two integrations are notably absent, and their absence is architecturally relevant: there is **no email or notification provider**, and there is **no telemetry or monitoring backend**. Retrieval pipeline metrics are emitted as `key=value` fields on a single log line, readable with grep. No collector is configured, by decision (`DEP-8`). Until that item closed on 2026-08-25 the fields were attached to the log record and dropped by the formatter — measured on every retrieval and never written.

---

# Architectural Principles

## Separation of Concerns

Each service owns one kind of decision. The gateway decides who and what. The AI service decides how content is understood and retrieved. The frontend decides how it is shown. A change to retrieval strategy should not touch the domain model, and a change to the domain model should not touch prompts. Where the boundary is currently blurred, that is treated as a defect rather than a design.

## AI Service Isolation

The AI service is reachable only from the gateway — enforced since `SEC-10`, which requires the shared service token on every `/api/v1` route rather than trusting the network — holds no credentials for the primary database, and makes no authorization decisions. This is a containment property: the component executing model code and processing untrusted document content is the component with the least authority in the system. It cannot widen its own access because it has none to widen.

## Queue-Based Processing

Any workload whose duration is unbounded — document extraction, transcription, a term's worth of Classroom material — is deferred rather than performed inline. The queue converts an unpredictable wait into an immediate acknowledgement plus observable progress. Each workload carries its own retry and concurrency policy because their failure modes differ: external rate limits clear slowly and deserve patience, while local processing failures do not.

## Retrieval-Augmented Generation

The model is never the source of factual content. Answers are composed from passages retrieved out of the student's own material, and the passages are returned with the answer so the student can verify it. This is the system's central quality commitment: a plausible-sounding invention is worse than a refusal, because the student cannot distinguish it from a correct answer.

## User-Scoped Retrieval

All material occupies one shared vector collection. Isolation is therefore not a property of storage layout but of query construction: every retrieval carries the owner as a filter. Because a missing filter would silently widen a query across every user's material rather than produce a visible error, the AI service refuses to retrieve at all when no owner is supplied. Failing closed converts a silent data leak into a loud failure.

## Graceful Degradation

Pipelines are built so that the loss of an enhancing stage costs quality, not availability. Relevance reranking falls back to unranked retrieval results if the model cannot be loaded or run. Document extraction succeeds and returns text even when indexing fails. A transcript is stored even when its indexing fails, leaving the recording readable but not searchable. A Classroom sync records a failing item and continues rather than abandoning the import.

The principle has a deliberate limit: degradation never extends to answering without grounding. A retrieval failure is not resolved by letting the model answer unaided.

## Centralized Configuration

Model identities, service addresses, retrieval parameters, chunking sizes, and prompt versions are configuration, not code. The AI service holds these in a single settings layer with explicit defaults, which is what makes the language model, the embedding model, and the reranker replaceable without structural change. This principle is unevenly applied across the gateway; see [Architectural Discrepancies](#architectural-discrepancies-affecting-understanding).

## Backward-Compatible APIs

The three services are changed independently, so interfaces are additive. Retrieval filters accept both current and legacy metadata naming so that passages indexed under an older scheme remain findable. Ownership fields on service requests are optional at the schema level to tolerate an older caller, while the paths that require them fail closed instead of silently proceeding unscoped. Prompt versions are pinned by configuration, with superseded versions retained rather than deleted.

---

# Scalability

This section describes what the current architecture supports. It does not describe planned work.

## Stateless Services

Neither the gateway nor the AI service holds request-scoped state between requests. Sessions travel in signed tokens rather than server-side storage, so any instance can serve any request without shared session infrastructure. Durable state lives entirely in the two databases. Both services are therefore horizontally replicable in principle, with one qualification below.

## Queues

The queue decouples submission rate from processing rate. A burst of uploads is absorbed rather than rejected: the queue lengthens and processing continues at whatever rate workers sustain. Per-queue concurrency limits mean a heavy workload cannot starve a light one — transcription saturating its own queue does not block assignment extraction. Retry with exponential backoff means transient downstream failures recover without intervention.

Deterministic job identity provides idempotency where it matters: a user cannot start two concurrent Classroom syncs regardless of how many times they trigger one.

## Background Workers

Workers process jobs concurrently within configured limits, tuned per workload — document and video processing run several jobs in parallel, while assignment extraction is limited to one at a time.

**This is the architecture's principal scaling limitation.** Workers are started inside the API gateway process rather than as separate processes. Consequently the interactive layer and the background processing layer cannot be scaled independently: adding capacity for transcription means adding gateway instances, and heavy background work competes with request handling in the same process. The queue boundary is architecturally correct and the code is structured to permit separation, but the deployment topology does not currently realize it.

## Vector Search

Retrieval cost is governed by the vector database rather than by the volume of source material, so search latency does not grow linearly with the number of lectures. Metadata filtering narrows the search space before similarity is computed, meaning a single-lecture query does not pay for the whole corpus. Candidate pools are bounded at every stage — a fixed retrieval breadth, a cap on how many candidates are reranked, and a fixed number of passages passed to the model — so the cost of answering one question is bounded regardless of corpus size.

The embedding model and the cross-encoder are loaded once per process and shared across requests under thread-safe initialization, so model loading is a startup cost rather than a per-request one.

## Streaming

Chat responses stream end to end. The AI service emits tokens as the model produces them, the gateway relays them onward while capturing the content, and the client renders incrementally. Nothing buffers a complete answer before forwarding it.

This bounds perceived latency independently of answer length and holds memory flat per request. It also means the gateway's persistence of the conversation happens after the student has already read the answer, keeping the write off the interactive path.

## Present Constraints

Stated as current characteristics, not as future work:

- Workers share a process with the API gateway, so the two cannot scale independently.
- All uploaded material lives on the gateway's local filesystem. Video is read from it directly by the AI service, which requires the two services to share storage and prevents them from being distributed across hosts. Nothing in the ingestion path is backed by external storage, so gateway instances cannot be treated as interchangeable.
- All embeddings occupy one collection; scoping is by metadata filter rather than by partition.
- No caching layer exists in front of generation or retrieval. Generated study material is reused when already stored, but no request-level cache exists.
- The language model, the embedding model, and the cross-encoder all execute locally, so generation and retrieval throughput are bounded by the host rather than by an external service's capacity.

---

# System Boundaries

## What belongs in the Frontend

Presentation, navigation, input handling, incremental rendering of streamed output, and client-side view state.

**Not in the frontend:** authorization decisions, direct contact with any service other than the gateway, any user identifier supplied by the client, or any knowledge of models, prompts, or retrieval.

## What belongs in Express

Authentication and session handling. Authorization for every request. The domain model and all durable records. Upload acceptance and storage placement. The decision to defer work. Enqueuing and orchestration. Persistence of AI-produced results. Processing state. Google integration and the credentials it requires.

**Not in Express:** model execution, text extraction, transcription, embedding, retrieval, ranking, prompt construction, or any connection to the vector database.

## What belongs in FastAPI

Extraction, transcription, cleaning, chunking, metadata enrichment, embedding, vector storage and search, filtering, reranking, prompt construction, generation, streaming, and structured study-material production.

**Not in FastAPI:** user accounts, sessions, authorization decisions, any connection to the primary database, or any writes to domain records. Ownership arrives as a parameter and is applied as a filter; it is not decided here.

## What belongs in Background Workers

Long-running orchestration: driving a workload through its stages, calling the AI service, writing progress and outcome to the primary database, and translating failures into recorded state plus a retry signal.

**Not in workers:** business rules that belong to a module, or AI logic that belongs to the AI service. A worker sequences and records; it does not compute.

## What belongs in Infrastructure

The primary database holds durable domain state. Redis holds queue state and nothing else. The vector database holds derived embeddings and their metadata. The gateway's local filesystem holds all uploaded bytes. Ollama hosts the language model.

**Not in infrastructure:** business logic. Every infrastructure component is replaceable behind the boundary that uses it — which is why the language model, the embedding model, and the reranker are configuration values rather than architectural commitments.

---

# Architecture Diagram

The implemented architecture, including both storage paths and both external Google surfaces.

```mermaid
graph TD
    subgraph client["Client"]
        React[React SPA<br/>Vite]
    end

    subgraph gateway["API Gateway — Node.js"]
        Express[Express<br/>auth, records, orchestration]
        Workers[BullMQ Workers<br/>lecture · video · assignment · classroom]
    end

    subgraph aisvc["AI Service — Python"]
        FastAPI[FastAPI]
        Embed[Embedding Model]
        Retriever[Retriever<br/>similarity + diversity]
        Reranker[Cross-Encoder Reranker<br/>fallback on failure]
    end

    subgraph data["Data Stores"]
        Mongo[(MongoDB<br/>system of record)]
        Redis[(Redis<br/>queue state)]
        Qdrant[(Qdrant<br/>vector collection)]
    end

    subgraph ext["External Services"]
        Classroom[Google Classroom<br/>+ Drive]
        OAuth[Google OAuth]
        Ollama[Ollama<br/>Qwen LLM]
    end

    Disk[/Local Filesystem<br/>backend&#47;uploads&#47;/]

    React -->|session cookie| Express

    Express --> Mongo
    Express -->|documents and video| Disk
    Express -->|enqueue| Redis
    Redis -->|dispatch| Workers
    Workers --> Mongo

    Express -->|chat stream| FastAPI
    Express -->|summary · quiz · flashcards| FastAPI
    Workers -->|process · extract| FastAPI

    Express -->|consent| OAuth
    OAuth -->|tokens| Express
    Workers -->|courses · coursework · files| Classroom
    Workers -->|imported documents| Disk

    FastAPI -->|fetch documents over HTTP<br/>service token| Express
    FastAPI -->|read video by path| Disk

    FastAPI --> Embed
    Embed -->|upsert vectors| Qdrant
    FastAPI --> Retriever
    Retriever -->|filtered search| Qdrant
    Qdrant -->|candidates| Retriever
    Retriever --> Reranker
    Reranker -->|top passages| FastAPI
    FastAPI -->|grounded prompt| Ollama
    Ollama -->|streamed tokens| FastAPI
    FastAPI -->|SSE| Express
    Express -->|SSE| React
```

Workers are drawn inside the gateway boundary because that is where they execute.

---

# Architectural Discrepancies Affecting Understanding

Recorded here because each changes how the architecture must be read. They are **not** fixed, and are not recorded anywhere else — they will be consolidated when technical debt is documented.

**Every uploaded byte lives on the gateway's disk.** There is no external storage dependency at all. Documents **and video** are fetched back by the AI service over HTTP from the gateway's uploads route, authenticating with a shared service token. Since `ARCH-3` closed on 2026-08-24 the two services no longer need to share a host — but the gateway's disk is still the only copy, so it does not survive that disk being ephemeral.

This is now stated rather than disguised. Until `ARCH-2` closed on 2026-08-24 the storage helper was named for an object-storage provider and returned its response shape, so the code read as though the dependency existed — see [Local File Storage](#local-file-storage). The host coupling that `ARCH-3` described was closed the same day.

**Two call paths to the AI service coexist.** A shared client exists that centralizes the service address and applies retry with backoff; the lecture and video workers use it. The summary, quiz, flashcard, and assignment-extraction paths bypass it and address the AI service directly with a hardcoded local address and no retry. The service boundary is therefore consistent in shape but inconsistent in reliability and configurability, and the centralized-configuration principle is only partially realized on the gateway side.

**Several registered routes are stubs.** Some routes are mounted and authenticated but return empty responses rather than being backed by an implementation. They are reachable and appear to exist. The underlying records for some of them are real and maintained by other parts of the system, so the gap is in the read surface rather than in the data model.

**Two queue and worker files are empty.** A document queue and its worker exist as empty files, superseded by the lecture queue and worker. They define no queue and consume no jobs; they are residue, not a fifth workload.

**Two stale status documents used to sit in `docs/` and were deleted on 2026-08-15** (`DOC-1`). They described several implemented capabilities as pending and recorded a streaming defect that no longer exists. Where they conflicted with this document, the repository was taken as authoritative. What they got wrong, and the one point on which they contradicted each other, is recorded in [`phases.md`](../development/phases.md#the-two-status-documents-that-were-deleted).
