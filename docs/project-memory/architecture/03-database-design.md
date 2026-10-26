# Database Design

## Status

**Implemented and in use.** Fifteen collections are defined; thirteen are live and two are defined but never referenced.

The data model is document-oriented with explicit references between collections rather than embedding across aggregate boundaries. There is no migration tooling, no schema versioning, and no seed data. Schemas are enforced at the application layer only.

Two stores exist in the system. This document covers the **primary database**, which is authoritative for all durable state. The vector database is a derived index owned entirely by the AI service and is covered in [08 — AI Pipeline](08-ai-pipeline.md); the division of authority between them is described in [01 — System Architecture](01-system-architecture.md#database-responsibilities).

Last verified against the repository: 2026-08-04.

---

# Storage Overview

| Property | Value |
|---|---|
| Engine | MongoDB, accessed through Mongoose |
| Connection | Established once at process start; the API does not listen until it succeeds |
| Access | Exclusive to the API gateway — the AI service never connects |
| Schema enforcement | Application-level only |
| Migrations | None |
| Timestamps | Automatic created/updated on every collection |

Every collection carries automatic timestamps, which is the only mechanism recording when a document changed. There is no audit trail beyond this and no soft-delete convention — deletions are permanent.

---

# Entity Model

The model has four distinct groups, each with a different lifecycle.

**Identity** — accounts and refresh tokens. Long-lived, small, read on every request.

**Academic hierarchy** — semester → subject → lecture / video / assignment. The organizing structure of everything a student owns. Ownership is established at the top and inherited downward by reference.

**Derived study material** — transcript segments, summaries, quizzes, flashcard decks, conversations. Produced from source material and reproducible in principle, though not automatically.

**Integration state** — Classroom connection and synchronization runs. External credentials and audit history, deliberately isolated from the identity group.

```mermaid
graph TD
    User[User]
    Token[Token]
    Sem[Semester]
    Sub[Subject]
    Lec[Lecture]
    Vid[Video]
    Seg[TranscriptSegment]
    Asg[Assignment]
    Quiz[Quiz]
    Deck[FlashcardDeck]
    Conv[Conversation]
    Conn[ClassroomConnection]
    Run[ClassroomSyncRun]

    User --> Token
    User --> Sem
    Sem --> Sub
    Sub --> Lec
    Sub --> Vid
    Sub --> Asg
    Vid --> Seg
    Lec --> Quiz
    Vid -.-> Quiz
    Lec --> Deck
    Vid -.-> Deck
    Lec --> Conv
    User --> Conv
    User --> Conn
    User --> Run
    User -.direct owner.-> Lec
    User -.direct owner.-> Vid
```

Solid lines are required references. Dotted lines are optional or supplementary.

---

# Collection Reference

## Identity

### User

The account. Holds name, unique email, a password hash, an optional avatar, a study streak counter, and a flag recording whether Google Classroom is connected.

Notably, the password hash field is **not** excluded from queries by default, so ordinary lookups return it. The Classroom connection flag duplicates state that the connection collection already implies.

### Token

Persisted refresh tokens: the owning user, the token value, and an expiry. Existence in this collection is what makes a refresh token valid — deleting the row revokes the session, which is how sign-out works.

The collection has no index on the token value despite being queried by it on every refresh, and no automatic expiry mechanism. Expired rows are removed only when a refresh attempt encounters one.

## Academic Hierarchy

### Semester

Belongs to a user. Holds a number and an active flag. One semester is treated as active at a time, and it is the target into which Classroom synchronization imports.

### Subject

Belongs to a semester. Holds a name, display icon and colour, a progress value, and Classroom provenance: the originating course identifier, a source marker distinguishing manual from imported, a last-synced timestamp, and an archive timestamp set when a course disappears upstream.

Uniqueness is enforced on the semester and course identifier together. Because a semester belongs to exactly one user, this scopes uniqueness per user — two students enrolled in the same Google course each get their own subject rather than colliding. The index is sparse, so manually created subjects without a course identifier are unaffected.

### Lecture

The central study document. Belongs to a semester and a subject, and **also carries its owner directly** rather than relying on the hierarchy. Holds file identity and storage references, size, and type.

Its fields fall into five groups:

| Group | Fields |
|---|---|
| Source | File type, storage URL, storage identifier, size |
| Processing state | Status (uploaded → queued → processing → completed → failed), progress, job identifier, current stage |
| Extracted content | Raw text, cleaned text, document metadata, page count, extraction timestamp, character and word statistics |
| Indexing state | Vectorization status, vectorized timestamp, chunk count |
| Classroom provenance | Material and Drive file identifiers, source marker, last-synced timestamp |

It also embeds the **structured summary** — overview, key concepts, terminology, examination topics, and generation metadata. This is the single most consequential field in the model: quiz and flashcard generation both read from it, making it a hard prerequisite for those features.

Uniqueness is enforced on owner and Classroom material identifier together, sparse so manual uploads are unaffected. This is what makes repeated synchronization idempotent.

Processing state is tracked in **two independent fields**: an overall status and a separate vectorization status. They can disagree — a lecture can be complete while its indexing failed, which is the graceful-degradation behavior described in [01 — System Architecture](01-system-architecture.md#graceful-degradation). Reading only one of them gives an incomplete picture.

### Video

A recorded lecture. Belongs to a subject and carries its owner directly — the comment in the schema records why: without it, transcript passages cannot be stamped with an owner and become invisible to user-scoped retrieval.

Holds title, location, a type distinguishing uploaded files from YouTube links, duration, the same processing-state fields as Lecture, and both a free-text summary and notes field alongside the same embedded structured summary shape.

The free-text summary and notes fields are defined but not written by any current flow.

### TranscriptSegment

One timestamped segment of a video's transcription: the owning video, start and end offsets, and text. Stored as a separate collection rather than embedded in the video document — a deliberate choice, since a long recording produces enough segments to make embedding impractical.

Indexed on video and start offset together, which supports both retrieval of a whole transcript and ordering it in time.

This collection carries **no owner field**. Segments are reachable only through their video, so ownership is established by joining.

### Assignment

Belongs to a subject. Holds title, category, due date, points, storage references, instructions, and status (uploaded → parsed → solving → completed → failed).

Embeds an array of **questions**, each with a number, text, points, a type (theory, coding, math, or multiple choice), options where applicable, and a `solution` sub-document with an answer, explanation, source citations, and retrieval metadata.

The `solution` sub-document and the `solving` and `completed` statuses are **defined but never written**. Extraction populates questions and advances status to `parsed`; nothing in the system produces solutions. The schema anticipates a capability that does not exist. See [00 — Project Overview](00-project-overview.md#current-project-status).

Also carries Classroom provenance and a sparse uniqueness index on subject and coursework identifier.

## Derived Study Material

### Quiz

Generated questions for a lecture **or** a video — both references exist and neither is required. Each question holds text, options, the correct option index, an explanation, and a difficulty rating. Metadata records source type and the generating model.

There is no uniqueness constraint on the lecture reference, so nothing at the database level prevents two quizzes for one lecture. Uniqueness is maintained by the application checking for an existing quiz before generating.

The collection stores correct answers, which is why they are stripped in the response layer rather than simply not stored.

### FlashcardDeck

Generated cards for a lecture or a video, with the same optional-dual-reference shape as Quiz. Each card has a front, back, and category, all required. Metadata records source type and model.

### Conversation

A chat thread, scoped to one lecture and one user. Both references are indexed individually. Holds a title and an array of embedded messages.

Each message has a role (user or assistant), content, a timestamp, and an array of **citations** — the source passages the answer drew on, each with an identifier, text, and open-ended metadata. Citations are stored with the message, so the evidence for an answer survives alongside it.

Messages are embedded rather than referenced. A long-running conversation therefore grows one document without bound, and there is no compound index on the lecture and user pair that every lookup uses.

## Integration State

### ClassroomConnection

One Google grant per user, enforced by a uniqueness constraint on the user reference.

Deliberately separate from the User document, for two documented reasons: a Google grant has its own lifetime independent of the account, and it must never be loaded by the ordinary user lookup that runs on every authenticated request.

Holds the Google account identity, both tokens **encrypted at rest**, the access token expiry, granted scopes, and a connection timestamp. Both token fields are excluded from query results by default, so a routine read cannot return them accidentally — retrieving them requires explicitly asking, which only the Classroom service does.

This is the most carefully designed collection in the model, and the only one applying field-level access control.

### ClassroomSyncRun

One record per synchronization attempt — both the history the API exposes and the audit trail for recovering from a partial run.

Holds the user, job identifier, status (queued → running → completed / partial / failed), trigger, progress, current stage, timing, per-resource counts, and an array of errors each naming the resource, its identifier, a message, and a timestamp.

Errors are collected rather than discarded, which is what allows a run that imported four of five courses to be recorded as `partial` with the failure attached instead of reported as a total failure.

## Defined but Unused

### ClassroomSync

Holds a user, course identifier, and last-synced timestamp. Superseded by ClassroomSyncRun and referenced nowhere.

### Notification

Holds a user, message, type, and read flag. Its routes are registered and authenticated but return empty responses, and no code writes to it.

---

# Relationships and Ownership

Ownership is established in three different ways, which is the model's most important structural characteristic.

| Path | Collections | Ownership |
|---|---|---|
| Direct | Semester, Conversation, ClassroomConnection, ClassroomSyncRun, Token, Notification | Carry a user reference |
| Dual | Lecture, Video | Carry a user reference **and** sit in the hierarchy |
| Inherited | Subject, Assignment, TranscriptSegment, Quiz, FlashcardDeck | Ownership requires traversing upward |

The dual case is deliberate. Lecture and Video carry their owner directly because that value is copied into the vector store as passage metadata. Without it, user-scoped retrieval could not find their content — the hierarchy is not available at query time inside the AI service, which knows only the metadata stamped on each passage.

The inherited case has a practical consequence: establishing who owns a quiz, a flashcard deck, or a transcript segment requires loading its parent. No single query answers it.

---

# Indexes

Five indexes are defined beyond the automatic primary keys and the unique constraint on user email.

| Collection | Index | Purpose |
|---|---|---|
| Subject | semester + Google course, unique, sparse | Idempotent course import, scoped per user |
| Lecture | owner + Google material, unique, sparse | Idempotent material import |
| Assignment | subject + Google coursework, unique, sparse | Idempotent coursework import |
| TranscriptSegment | video + start offset | Ordered transcript retrieval |
| Conversation | lecture, and user, separately | Conversation lookup |
| ClassroomConnection | user, unique | One grant per user |
| ClassroomSyncRun | user | Sync history lookup |

Three of the five are the sparse unique indexes that make Classroom synchronization idempotent. Running a sync repeatedly does not duplicate records, because the second attempt collides with the first at the database level rather than relying on application checks. This is the strongest correctness guarantee in the data model.

Notably absent: no index on the refresh token value despite being the lookup key on every session refresh, and no compound index on Conversation for the lecture-and-user pair that every conversation lookup uses.

---

# Data Lifecycle

| Stage | Behavior |
|---|---|
| Creation | Records are created before their processing completes, in an initial status. A lecture exists as soon as it is uploaded. |
| Processing | Status, progress, and stage are updated by the background worker as it advances. State is polled through the API. |
| Completion | Extracted content and indexing outcome are written back, and status becomes terminal. |
| Regeneration | Generated material is created once and reused. Quiz generation checks for an existing quiz first. |
| Deletion | Lecture deletion is supported. There is no cascade — dependent records are not removed with their parent. |
| Retention | No expiry, archival, or cleanup for any collection. Refresh tokens are removed only when a refresh encounters an expired one. |

Classroom archival is the one exception to permanence: a subject whose course disappears upstream is marked with an archive timestamp rather than deleted, preserving the material imported under it.

---

# Design Decisions

**Documents over relations.** Content stays with its owner where it is always read together — structured summaries on lectures, messages on conversations, questions on assignments. Reads for the common case are single-document.

**Transcript segments separated.** The one place embedding was rejected. A recording produces enough segments to make an embedded array impractical, and segments are queried in ranges rather than wholesale.

**Owner denormalized onto Lecture and Video.** Accepts duplication to make ownership available at the point where it must be copied into vector metadata.

**Credentials isolated and field-excluded.** Google tokens live in their own collection, encrypted, and excluded from default reads. The blast radius of an over-broad query is bounded by design rather than by discipline.

**Sync history as records, not logs.** Each synchronization attempt is a queryable document with structured counts and errors, making partial success a first-class outcome.

**Structured summary as a shared substrate.** Summaries are stored in a defined shape rather than as prose specifically so quiz and flashcard generation can consume them. This is what makes the summary a prerequisite rather than an output.

---

# Discrepancies Affecting Data Understanding

Recorded because each would mislead someone reading the schemas. Not fixed here.

**The assignment `solution` sub-document is never written.** Its presence, and the `solving` and `completed` statuses alongside it, imply a solving capability that does not exist. Extraction stops at `parsed`.

**Two collections are defined but dead.** `ClassroomSync` is superseded by `ClassroomSyncRun`; `Notification` is unreferenced. Both would appear active to someone reading the model directory.

**The user's Classroom-connected flag duplicates derivable state.** The connection collection already establishes whether a user is connected. Two sources of the same fact can disagree.

**Lecture processing state lives in two independent fields.** Overall status and vectorization status are updated separately and can disagree by design. Reading either alone misrepresents whether a lecture is usable.

**Video free-text summary and notes fields are unwritten.** The structured summary field is the one in use.

**Quiz and FlashcardDeck accept both a lecture and a video reference, requiring neither.** Nothing at the schema level prevents a record with both or with neither.

**The password hash is not excluded from default queries**, unlike the Google tokens, which are. The two credential-bearing collections apply different levels of care.
