# Feature 01 — Google Classroom Integration

## Status

**Implemented and complete**, covering connection, consent, credential storage, background synchronization, progress reporting, sync history, and disconnection.

This is the most thoroughly engineered feature in the repository. Its credential handling, error classification, idempotency, and partial-failure semantics are materially more careful than the rest of the codebase.

Last verified against the repository: 2026-08-04.

---

# Purpose

Remove the manual work of getting course material into StudyMate. A student connects their Google account once, and their courses, coursework, and attached files are imported and processed automatically.

The integration is strictly **read-only and one-directional**. StudyMate mirrors Classroom and never writes back — no coursework is created, modified, or submitted.

---

# User-Facing Behavior

A student connects from onboarding or settings, is sent to Google's consent screen, and returns to StudyMate connected. They can then trigger a sync, watch its progress, review what was imported, and disconnect at any time.

After a sync:

- Active courses appear as **subjects**
- Coursework appears as **assignments** with due dates and instructions
- Attached files appear as **lectures**, fully processed and answerable

Three surfaces exist: a connect page, a sync page with live progress, and settings for status and disconnection. All sit behind authentication because the OAuth flow is bound to the signed-in user.

---

# Connection Flow

## Consent

The gateway builds a consent URL requesting offline access with a forced prompt. Both are required: Google returns a refresh token only when offline access is requested, and re-issues one only when the user is prompted again. Without both, a reconnect would leave the system unable to refresh access later.

## State Parameter

The state parameter is a short-lived signed token carrying the initiating user's identifier and a random nonce, expiring after ten minutes — long enough to complete consent, short enough that a leaked link dies.

**It is signed with its own dedicated secret, never the session signing secret.** This is a deliberate isolation: the authentication middleware accepts any token signed with the session secret as a valid session, so reusing that secret here would turn an OAuth state value into a usable login credential. The environment template documents this constraint explicitly.

## Callback

The callback route sits behind authentication. Google redirects the browser as a top-level navigation, which carries the session cookie, so the gateway can verify that the returning user matches the one encoded in the state. A mismatch is rejected.

The authorization code is exchanged for tokens, the Google account identity is fetched, and the connection is stored.

---

# Scopes

Six scopes are requested:

| Scope | Purpose |
|---|---|
| Courses (read-only) | List active courses |
| Coursework for the user (read-only) | List assignments |
| Announcements (read-only) | Requested; not consumed by any code path |
| Coursework materials (read-only) | List attached materials |
| Drive (read-only) | Download attached files |
| User email | Identify the connected account |

The Drive scope is the broadest and is required because Classroom returns file identifiers rather than contents. Google grants it over the user's entire Drive, so the integration **deliberately restricts itself** to files reached through a Classroom material and never browses or searches Drive. This is a self-imposed constraint, not one Google enforces.

Accounts connected before the Drive scope was added must disconnect and reconnect to obtain it.

---

# Credential Storage

The most carefully handled data in the system.

| Property | Implementation |
|---|---|
| Isolation | Separate collection, one record per user, never loaded by ordinary user lookups |
| Encryption | AES-256-GCM at rest, for both refresh and access tokens |
| Query protection | Both token fields excluded from results by default; retrieval requires explicit opt-in |
| Key validation | The encryption key must be exactly 32 bytes as hex, validated on use |

Authenticated encryption is used rather than plain encryption specifically so that a tampered value **fails to decrypt** rather than silently producing garbage. A decryption failure surfaces as a clear instruction to reconnect.

The environment template warns that changing the encryption key makes every stored credential permanently undecryptable and every connected user must reconnect.

## Token Refresh

Access tokens are refreshed **one minute before expiry**, so a token cannot expire midway through a request. A refresh failure is reported as expired access requiring reconnection.

---

# Synchronization

## Trigger and Concurrency

A sync is manually triggered. The job identifier is derived deterministically from the user, and because the queue ignores an added job whose identifier already exists, **a repeatedly-clicked sync button cannot start concurrent runs** that would race into duplicate records. This is the only queue in the system using this mechanism.

## Semester Resolution

Classroom has no semester concept, and subjects derive ownership through their semester. The sync resolves the user's **active semester** as the import target.

A user with no active semester is **refused** rather than having one created for them, so a sync never silently invents academic structure.

## Stages

| Progress | Stage |
|---|---|
| 5% | Authorizing |
| 10% | Listing courses |
| — | Per course: coursework, then materials |
| 95% | Archiving removed courses |
| 100% | Complete |

Progress and stage are written to the sync run record continuously, which is what the interface polls.

## Mapping

| Google | StudyMate | Notes |
|---|---|---|
| Active course | Subject | Uniqueness scoped to semester and course |
| Coursework | Assignment | Metadata only — title, instructions, points, due date |
| Attached Drive file | Lecture | Downloaded and entered into the standard processing pipeline |
| Removed course | Archived subject | Timestamped, not deleted |

Google splits a deadline into a date and an optional time, which are combined into a single instant.

Coursework import writes **metadata only** and deliberately does not enqueue extraction — that worker parses an uploaded document, while a coursework item carries a description rather than a file.

Material import is the one path that produces real work: the file is downloaded, stored, a lecture record created, and a processing job queued. Imported material is thereafter indistinguishable from a manual upload except for its source marker. See [Feature 02 — Lecture Upload](02-lecture-upload.md).

## Materials Without Identity

Classroom gives attached materials no identifier of their own. One is derived by combining the owning item's identifier with the Drive file identifier, producing a stable key for deduplication.

---

# Idempotency

Repeated synchronization does not duplicate records. Three mechanisms, layered:

**Database uniqueness.** Sparse unique indexes on subject-and-course, lecture-and-material, and assignment-and-coursework mean a duplicate collides at the storage layer rather than relying on application checks. Sparse, so manually created records without Google identifiers are unaffected.

**Pre-download checks.** The worker checks whether a material was already imported **before** downloading it. Re-fetching would burn Drive quota and pull an entire document into memory for nothing. Already-imported materials have their sync timestamp updated instead.

**Duplicate-safe creation.** The lecture creation path repeats the existence check internally, so it is safe called on its own and a concurrent run cannot slip a second copy through.

Classroom offers no delta API, so incremental behavior rests on comparing Google's update timestamp against what is stored — unchanged items are skipped rather than rewritten.

---

# Failure Handling

The feature's defining characteristic: **partial success is a first-class outcome.**

## Per-Item Tolerance

A failing course or material is recorded on the sync run with its resource type, identifier, and message, and the run continues. A run that recorded any error finishes as `partial` rather than `failed`, so a student can see exactly what did not arrive instead of being told the whole sync failed.

Unsupported file types and oversized files are counted as **skipped**, not failed — they are an expected outcome, not an error.

## Retry Classification

The Classroom queue allows five attempts with a longer initial delay than other queues, because Google rate limits are common and clear slowly.

Some failures cannot succeed on retry and terminate the job immediately rather than consuming attempts:

| Condition | Handling |
|---|---|
| Revoked grant | Terminate, **and mark the connection disconnected** — the user must reconsent |
| Malformed request, missing scope, permission denied, not found | Terminate |
| Client-side error other than rate limiting | Terminate |
| No active semester | Terminate |
| Rate limiting, transient failures | Retry with backoff |

A revoked grant propagates out of the per-item tolerance, because continuing after access is gone would produce a run of identical failures.

## Sync History

Every attempt is a queryable record holding status, stage, timing, per-resource counts, and structured errors. This is the closest thing to operational tooling in the repository.

---

# Disconnection

Disconnection deletes the stored connection and clears the user's connected flag. Imported material is **retained** — subjects, assignments, and lectures survive, along with everything derived from them.

The same path runs automatically when a revoked grant is detected during a sync.

---

# API Surface

Eight routes, all authenticated:

| Route | Purpose |
|---|---|
| Auth URL | Build a consent URL |
| Callback | Complete the OAuth exchange |
| Status | Report connection state |
| Disconnect | Remove the connection |
| Courses | List available courses |
| Sync | Start a synchronization run |
| Sync status | Current run progress |
| Sync history | Past runs |

Full request and response detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| OAuth, encryption, mapping, semester resolution | `backend/src/modules/classroom/classroom.service.js` |
| Route handlers | `backend/src/modules/classroom/classroom.controller.js` |
| Google API wrapper, retry, pagination, Drive download | `backend/src/services/google/classroom.client.js` |
| Sync orchestration | `backend/src/jobs/classroom.worker.js` |
| Connection and run records | `backend/src/modules/classroom/classroomConnection.model.js`, `classroomSyncRun.model.js` |
| Client surfaces | `frontend/src/features/onboarding/`, `frontend/src/features/settings/` |

---

# Discrepancies Affecting This Feature

**The announcements scope is requested but never used.** No code path reads announcements. The consent screen asks for access the system does not exercise.

**A superseded sync model remains defined.** An earlier per-course sync record exists in the module and is referenced nowhere, replaced by the sync run record.

**The user's connected flag duplicates derivable state.** The connection record already establishes whether a user is connected, and the two can disagree.

**Imported material inherits the storage behavior described in [01 — System Architecture](../architecture/01-system-architecture.md#local-file-storage)** — downloaded files are written to the gateway's local disk rather than object storage, through the same `lectureService.storeUploadedFile` a manual upload uses.

**A comment describes the token accessor as having no caller.** It does — the sync worker uses it. The comment predates the worker.
