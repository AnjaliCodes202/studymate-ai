# StudyMate AI

## Status

**Active development. Pre-release.**

StudyMate AI runs end to end in a local development environment. The core learning loop — upload course material, have it processed and indexed, then question it, summarize it, and generate study aids from it — is implemented and exercised by manual verification scripts.

The project is not deployed. There is no containerization and no continuous integration, and the repository is not yet under version control — safe to initialize since 2026-08-05, when verified ignore rules landed, but **deferred by decision** rather than blocked. A verification runner does exist: `node tests/run.mjs`. Several backend modules exist as routed stubs that return empty responses. See [Current Project Status](#current-project-status) for the precise breakdown.

Since 2026-08-04 the active work has been **technical debt remediation** rather than features, following the order in [`development/technical-debt.md`](../development/technical-debt.md#recommended-implementation-order). Forty-four items are closed and two partly addressed, guarded by 44 asserting verification suites totalling 2283 assertions.

Last verified against the repository: 2026-08-15.

---

# Project Vision

StudyMate AI aims to be a student's working companion for a full academic term — not a single-document question-answering tool, but a system that holds a student's course material and stays useful across it.

The long-term intent is that a student connects their coursework once, and the system takes responsibility for the mechanical parts of studying: knowing what material exists, what each piece contains, what is coming due, and being able to answer questions grounded in the student's own lectures rather than in general knowledge. Material should arrive automatically where possible, be understood once, and then serve every downstream need — explanation, revision, self-testing — without the student re-organizing it by hand.

The organizing principle is that answers must be traceable to the student's own material. A tutor that invents plausible content is worse than no tutor, because a student cannot tell the difference. Every generated answer is expected to be grounded in retrieved source material and attributable back to it.

---

# Scope

StudyMate AI focuses on AI-assisted academic learning by combining lecture materials, recorded videos, and Google Classroom resources into a unified knowledge base for retrieval-augmented learning.

Everything the system does serves that single purpose: material is collected from several sources, unified into one retrievable body of knowledge, and used to ground assistance back to the student.

## In Scope

| Area | What it covers |
|------|----------------|
| Lecture document ingestion | Taking written course material into the system and preparing it for retrieval. |
| Video transcription and indexing | Converting recorded lectures into searchable, timestamped text indexed alongside written material. |
| AI-powered academic assistance | Answering student questions using retrieved passages from their own material. |
| Google Classroom synchronization | Importing courses, coursework, and materials so the knowledge base populates without manual work. |
| Study material generation | Producing summaries, quizzes, and flashcards from processed material. |

Work that does not serve one of these five areas is out of scope by default, whether or not it appears in [Non-Goals](#non-goals). That list names the exclusions most likely to be proposed; it is not exhaustive.

---

# Problem Statement

StudyMate AI addresses several related problems in how students work with course material.

**Course material is scattered and inert.** Lecture slides, PDFs, and recorded sessions accumulate across platforms and folders. Once downloaded, they are static files — searchable only by filename, and only if the student remembers what they were called.

**Recorded lectures are expensive to revisit.** A recording is a linear medium. Finding the two minutes where a concept was explained means scrubbing through an hour, and there is no way to search speech the way one searches text.

**Reviewing is manual and repetitive.** Producing summaries, revision notes, practice questions, and flashcards from a lecture is slow, and it is work students often skip precisely when they are short of time and need it most.

**General-purpose AI assistants do not know the course.** A student asking a general model about their syllabus gets an answer drawn from the internet, not from what their instructor actually taught or set. The answer may be correct in general and wrong for the exam. It also cannot be checked against a source.

**Administrative overhead competes with studying.** Tracking what has been assigned, what is due, and which materials belong to which subject is bookkeeping that consumes time better spent on the material itself.

---

# Goals

## Short-Term Goals

- Provide a single place where a student's lectures, documents, and recorded video are collected and processed.
- Make every piece of that material searchable by meaning rather than by filename or keyword.
- Answer student questions using retrieved passages from their own material, with the sources attached.
- Generate structured summaries, quizzes, and flashcards from processed material without manual preparation.
- Import courses, coursework, and materials automatically from Google Classroom.
- Keep each student's material isolated so that retrieval never crosses between users.

## Long-Term Goals

- Extend from single-lecture question answering to reasoning across a whole subject or semester.
- Give students visibility into their own progress and comprehension over time.
- Provide guided assistance on assignments that supports understanding rather than substituting for it.
- Reach a deployable, operable state with automated testing and monitoring.

---

# Target Users

**University and college students** are the primary users. The system assumes a student enrolled in several subjects within a semester, receiving material through a mix of institutional platforms and direct distribution, and studying largely independently between sessions.

The system particularly assumes a student who:

- Accumulates more material than they can review linearly.
- Studies from recorded lectures as well as written material.
- Needs to revise under time pressure, where the cost of manual preparation is highest.
- Requires answers they can verify against a source, rather than answers they must take on trust.

**Google Classroom users** are a specific subset. Students whose institution distributes coursework through Google Classroom can connect their account and have subjects, assignments, and materials imported rather than uploaded by hand.

Instructors, teaching assistants, and institutional administrators are **not** target users. The system has no instructor-facing surface, no class or cohort concept, and no notion of an account that oversees other accounts. It models one student and that student's own material.

---

# Major Features

The following features are implemented in the repository. Capabilities that are planned or partially built are listed separately under [Current Project Status](#current-project-status) and are not described here.

## Authentication

**Purpose:** Establish who a user is and keep each student's material private to them.

Students register with an email address and password and receive a session that persists across visits. Sessions are renewable, so a student is not repeatedly signed out mid-study, and can be revoked on sign-out. Every part of the application beyond the landing and sign-in pages requires an authenticated session, and ownership of material is recorded against the user who created it so that one student's content is never served to another.

## Lecture Upload

**Purpose:** Get written course material into the system and prepare it for retrieval.

A student uploads a lecture document and the system takes over from there: the file is stored, queued for processing, and its text extracted, divided into passages, and indexed for meaning-based search. Because processing is asynchronous, the upload returns immediately and the student can continue working while the material is prepared. Progress and processing state are tracked and exposed, so a student can see whether a lecture is still being worked on, ready to use, or failed.

## AI Chat

**Purpose:** Answer a student's questions using their own course material, with sources attached.

A student asks questions against a specific lecture and receives an answer streamed back as it is generated, rather than after a long pause. The system first retrieves the passages from that lecture most relevant to the question, then reorders them for relevance before composing an answer from them. Source passages are returned alongside the answer so the student can check what the answer was based on. Conversations are persisted per lecture, so a student can return to an earlier discussion.

## Video Processing

**Purpose:** Make recorded lectures searchable and usable in the same way as written material.

A student supplies a recorded lecture, either as an uploaded file or a YouTube link. The system extracts the audio, transcribes it, and stores the transcript as timestamped segments. The transcript is then indexed alongside written material, which means a recorded lecture becomes searchable by meaning and can be questioned exactly as a document can. Timestamps are preserved through processing, so retrieved passages remain locatable within the original recording.

## AI Summary

**Purpose:** Condense a lecture into a structured, reviewable form.

Rather than producing a block of prose, summarization yields a defined structure: an overview, the key concepts covered, the terminology introduced with definitions, and the topics most likely to matter for examination. This structure is what makes the summary reusable — it is both a revision artifact in its own right and the input from which quizzes and flashcards are generated. Summaries are produced for both written lectures and processed video.

## Quiz Generation

**Purpose:** Let a student test their recall rather than re-read passively.

A quiz is generated from a lecture's structured summary, producing multiple-choice questions with explanations. Answers are withheld from the student while taking the quiz and scoring is performed by the system, so a quiz cannot be trivially inspected before it is attempted. Once generated, a quiz is retained and reused rather than regenerated on each visit, so repeated attempts are measured against the same questions.

## Flashcards

**Purpose:** Support spaced, repetitive recall of terminology and concepts.

Flashcards are derived from a lecture's structured summary and presented as a reviewable deck. Because they are generated from the same structured summary that backs quizzes and revision, the terminology a student is tested on is the terminology the lecture actually introduced, rather than terms drawn from general knowledge.

## Assignment Management

**Purpose:** Keep track of what has been set and what it actually asks for.

Assignments enter the system either by direct upload or by import from Google Classroom, carrying their title, due date, and instructions. Uploaded assignment documents are processed to extract the individual questions they contain, so an assignment becomes a structured list of tasks rather than an opaque file. Extraction status is tracked and exposed, so a student can see whether an assignment has been read successfully.

## Google Classroom Integration

**Purpose:** Remove the manual work of getting course material into the system.

A student connects their Google account once and grants read access to their Classroom data. The system then imports their active courses as subjects, their coursework as assignments, and attached course materials as lectures — downloading the underlying files so the material is processed and made searchable like any other upload. Synchronization runs in the background with visible progress and a recorded history. A sync is deliberately tolerant of failure: a course or material that cannot be imported is recorded as an error and the remainder of the import still proceeds, so one unreadable file does not cost the student the whole import. The connection can be revoked by the student at any time.

---

# High-Level System Overview

StudyMate AI is composed of three cooperating services and a set of supporting data stores. The division reflects a single structural decision: **fast, interactive work and slow, computationally heavy work are separated, and never share a request.**

**The web application** is what the student interacts with. It handles sign-in, presents subjects and lectures, and provides the reading, chat, quiz, flashcard, and video surfaces. It holds no course knowledge of its own — everything it displays is requested from the API gateway.

**The API gateway** is the system's authority on identity and record-keeping. It authenticates users, owns the record of what exists — semesters, subjects, lectures, videos, assignments, conversations — and enforces that a student sees only their own material. It is also the only component the web application talks to. When work arrives that would be too slow to perform within a request, such as processing an uploaded lecture or importing a term's worth of Classroom material, the gateway records the request, places it on a queue, and returns immediately.

**The job queue** is the boundary between the two halves of the system. Uploads, transcriptions, and imports are placed here and consumed by background workers. This is what allows a student to upload an hour-long recording and keep working rather than waiting on a request that could not complete in time. Progress is written back to the record so the interface can report it.

**The AI service** performs the work the gateway deliberately does not: extracting text from documents, transcribing audio, dividing material into passages, computing their semantic representations, retrieving relevant passages for a question, and producing generated output. It holds the language-model and retrieval concerns in one place, so those decisions do not leak into the gateway.

**The vector database** stores the semantic representation of every processed passage, together with the metadata identifying which user, subject, and lecture it came from. It is what makes meaning-based search possible, and the metadata it carries is what keeps one student's material from being retrieved for another.

**The primary database** holds everything else: accounts, the academic hierarchy of semester → subject → lecture, processing state, transcripts, conversations, generated summaries, quizzes, and flashcards.

Conceptually, material flows one way and questions flow the other. Material enters through upload or Classroom import, is queued, processed into passages, and indexed. A question arrives at the gateway, is passed to the AI service, which retrieves the passages most relevant to it from the student's own indexed material, composes an answer grounded in them, and streams that answer back with its sources attached.

---

# Current Project Status

Assessed directly against the repository on 2026-08-03. The repository is authoritative wherever any document disagrees with it. Two older status documents in `docs/` did disagree — they described several features as pending that are implemented — and were deleted on 2026-08-15 (`DOC-1`); see [`phases.md`](../development/phases.md#the-two-status-documents-that-were-deleted).

## Completed

| Area | State |
|------|-------|
| Authentication | Registration, sign-in, renewable sessions, sign-out, and route protection are implemented. |
| Access control | Every route returning user data verifies ownership, including records that inherit it through the academic hierarchy. Uploaded files are served only to their owner or to the AI service presenting a service token. Resolution fails closed throughout. Closed `SEC-1`, `SEC-2`, `SEC-3` during 2026-08-04/05. |
| Repository secret hygiene | A verified root ignore file prevents secrets, uploads, dependency trees and the local database from being committed. The environment template ships no usable session secret. Closed `SEC-6` on 2026-08-05. |
| Lecture upload and processing | Upload, local file storage, queued background processing, text extraction, chunking, and indexing are implemented, with processing state tracked. |
| Semantic indexing | Passages are embedded and stored with metadata identifying user, subject, lecture, and source type. |
| Retrieval | Meaning-based retrieval with diversity-aware selection and relevance reranking is implemented, with filtering by user, semester, subject, lecture, and source type. |
| AI chat | Streamed, lecture-scoped question answering with source attribution and persisted conversation history. |
| Video processing | Upload and YouTube ingestion, audio extraction, transcription, timestamped transcript storage, and transcript indexing. |
| Structured summaries | Generated for both lectures and videos and stored on the record. |
| Quiz generation | Generation from structured summaries, retention of generated quizzes, and server-side scoring. |
| Flashcards | Generation from structured summaries and deck review. |
| Assignment upload and extraction | Upload, local file storage, queued processing, and extraction of individual questions. |
| Google Classroom integration | Account connection, consent, credential storage, background import of courses, coursework, and materials, progress reporting, sync history, and disconnection. |

## In Progress

| Area | State |
|------|-------|
| Assignment guidance | An endpoint exists on the AI service but has no implementation body. The feature is routed but non-functional. |
| Notes generation | Generation logic exists in the AI service but is not exposed through any endpoint and is unreachable by the application. |
| Domain endpoint coverage | Semester, subject, and notification routes are registered and authenticated but return empty responses. The underlying data is created and maintained by other parts of the system; only the read endpoints are unimplemented. |

## Planned

The following are **Planned** or **Future Work**. None are implemented, and none should be described as available.

| Area | Status |
|------|--------|
| Analytics and learning statistics | **Planned.** Nothing exists: no client, backend, data model, or interface. A client-side placeholder returning an empty result was deleted on 2026-08-13 (`FE-1`) because nothing imported it. |
| Cross-lecture and cross-subject retrieval | **Future Work.** Retrieval supports subject- and semester-level filtering, but the application scopes chat to a single lecture. |
| Hybrid retrieval | **Future Work.** Retrieval is meaning-based only; keyword-based retrieval is not implemented. |
| Automated test suite | **Partial.** A runner is **implemented**: `node tests/run.mjs` aggregates 44 asserting suites — backend, frontend and AI service — totalling 2283 assertions, and needs no infrastructure running. What is still absent is a **test framework** in any of the three services, coverage measurement, and continuous integration, so nothing invokes the runner automatically. See [Testing](../development/testing.md). |
| Deployment and operations | **Future Work.** No containerization, deployment configuration, continuous integration, or monitoring exists. The system runs locally only. |
| Version control | **Deferred by decision.** The project directory is not a Git repository. Its prerequisite is met — a verified root `.gitignore` exists — so it can be initialized at any time; it is deferred until development stabilizes, not blocked (`DEP-1`). |

---

# Non-Goals

StudyMate AI does not attempt to solve the following. These are deliberate exclusions, not gaps awaiting work.

- **It is not a learning management system.** It does not distribute material, collect submissions, grade work, or manage classes. It consumes what Google Classroom provides; it does not replace it.
- **It is not a video conferencing or live-session tool.** It does not host, join, or record live sessions. Recorded material is processed after the fact; live transcription and in-session assistance are not design objectives.
- **It is not a general-purpose chatbot.** Answers are grounded in the student's own material. Questions unrelated to that material are outside what the system is designed to answer.
- **It is not a course authoring tool.** It does not create, structure, or publish course content. It consumes material a student already has; producing new curriculum is not its purpose.
- **It is not an instructor or institutional tool.** There is no instructor role, no cohort or class concept, and no administrative oversight of other accounts. The system models one student.
- **It does not complete assignments on a student's behalf.** Assignment support is limited to understanding what an assignment asks. Producing submittable answers is outside the intended scope.
- **It is not a source of authoritative course content.** It reflects the material a student supplies. It does not correct, supplement, or verify that material against external sources.
- **It is not a collaboration or social platform.** There is no sharing between students, no shared workspace, and no communication between accounts.
- **It is not a storage or file management product.** Material is stored because processing and retrieval require it, not as a service in itself.

---

# Glossary

Terms as they are used within this project. Only terms the system actually uses are listed.

**Semester** — The top level of the academic hierarchy. Belongs to one student and contains subjects. One semester is marked active at a time.

**Subject** — A course within a semester, containing lectures, videos, and assignments. May be created manually or imported from a Google Classroom course.

**Lecture** — A written course document belonging to a subject, and the central unit of study material. A lecture progresses through defined processing states from upload to being fully indexed and questionable.

**Video** — A recorded lecture, either uploaded or referenced from YouTube, belonging to a subject. Processed into a transcript and indexed alongside written material.

**Transcript Segment** — A timestamped portion of a video's transcription, stored individually so that content within a recording remains locatable in time.

**Ingestion** — The overall process of taking raw material and making it retrievable: extraction, cleaning, chunking, embedding, and storage.

**Chunk** — A passage of material produced by dividing an extracted document or transcript into pieces small enough to be retrieved and reasoned about individually. Chunks overlap so that meaning spanning a boundary is not lost.

**Embedding** — A numerical representation of a chunk's meaning, allowing passages to be compared by similarity of content rather than by shared words.

**Vector Database** — The store holding embeddings together with the metadata identifying their origin. Metadata is what makes retrieval scopeable to a single user, subject, or lecture.

**Metadata Filtering** — Restricting retrieval to chunks matching given attributes — user, semester, subject, lecture, or source type. This is the mechanism that enforces isolation between students and scoping to a single lecture.

**Retrieval** — Finding the chunks most relevant to a question. Selection balances relevance against diversity, so that several near-identical passages do not crowd out other material that would have contributed to the answer.

**Reranking** — A second pass over retrieved chunks that scores each one against the question directly and reorders them, producing a more accurate ordering than the initial retrieval alone.

**Citation** — A source passage returned alongside a generated answer, identifying the material the answer was drawn from so a student can verify it.

**Conversation** — A persisted exchange between a student and the system, scoped to one lecture and one student, retaining messages and their citations.

**Structured Summary** — A summary stored as defined parts — overview, key concepts, terminology, and examination topics — rather than as free prose. Serves both as a revision artifact and as the input to quiz and flashcard generation.

**Job / Queue** — The mechanism by which slow work is deferred. Uploads, transcriptions, and imports are placed on a queue and performed by background workers, allowing the request that triggered them to return immediately.

**Google Classroom Sync** — A background run that imports a student's Classroom data: courses become subjects, coursework becomes assignments, and attached materials are downloaded and become lectures. A run reports progress, records per-item errors, and continues past individual failures.
