# Master Project Context — StudyMate AI

> **Status: Partially written** — [Critical Constraints](#critical-constraints) holds the project's Core Principles and [Current State](#current-state) records where the work stands. Both are authoritative and kept current. The remaining sections are still placeholders.

> **Read this file first.** Every new AI session must load this document before reading any other project-memory file, answering questions about the system, or changing code.

## Purpose

This is the entry point to the project's permanent memory. It carries the minimum shared context needed to work on StudyMate AI safely: what the system is, how its parts relate, what constraints bind it, and where the detailed documentation lives.

Every other document in `project-memory/` assumes this file has been read. This file is a **summary and index** — never a third copy of the details. If it contradicts a document in `architecture/`, `features/`, or `development/`, the detailed document wins and this file is corrected.

## Table of Contents

- [How to Use This Document](#how-to-use-this-document)
- [System Summary](#system-summary)
- [Core Concepts and Vocabulary](#core-concepts-and-vocabulary)
- [Component Map](#component-map)
- [Technology Stack](#technology-stack)
- [Key Architectural Decisions](#key-architectural-decisions)
- [Constraints Set by Prior Decisions](#constraints-set-by-prior-decisions)
- [Critical Constraints](#critical-constraints)
- [Current State](#current-state)
- [Document Index](#document-index)
- [Before You Change Code](#before-you-change-code)

## How to Use This Document

_Placeholder._

## System Summary

_Placeholder._

## Core Concepts and Vocabulary

_Placeholder._

## Component Map

_Placeholder._

## Technology Stack

_Placeholder._

## Key Architectural Decisions

_Placeholder — summarize only, and link to the ADR in [`decisions/`](decisions/) that owns each one. Do not restate an ADR's reasoning here; it will drift._

## Constraints Set by Prior Decisions

_Placeholder — decisions a session must not silently reverse, with links to the ADRs that explain why._

## Critical Constraints

These are the project's **Core Principles**: standing rules that govern how StudyMate AI is built. They are not aspirations and not style preferences. A change that violates one of them is wrong even if it works, and should be raised rather than quietly merged.

Where the current implementation does not yet satisfy a principle, that gap is a defect to be recorded in [`development/technical-debt.md`](development/technical-debt.md) — not a reason to treat the principle as optional.

### 1. Responses must be grounded in retrieved academic content

AI responses must be grounded in retrieved academic content wherever possible, and attributable back to it.

**Why:** A tutor that invents plausible content is worse than no tutor, because a student cannot tell the difference. Grounding is what makes an answer checkable.

**In practice:** Do not add a path where the model answers from its own parametric knowledge in place of retrieved material. If retrieval returns nothing useful, say so rather than generating an ungrounded answer. Citations are part of the answer, not a decoration on it.

### 2. User data must remain isolated through ownership-aware retrieval

Every retrieval must be scoped to the owner of the material.

**Why:** The knowledge base is shared infrastructure holding many students' material. Isolation is enforced at retrieval time by ownership metadata, so any query built without that scoping is a data-leak path.

**In practice:** Never construct a retrieval that omits ownership scoping. Any new metadata field, ingestion path, or query surface must carry ownership through. Treat a missing owner filter as a security bug, not a missing feature.

### 3. Backend and AI service are separate systems with clear responsibilities

The API gateway owns identity, records, and orchestration. The AI service owns extraction, indexing, retrieval, and generation.

**Why:** The split is what keeps slow, heavy work off the interactive request path, and keeps model and retrieval decisions from leaking into the record-keeping layer.

**In practice:** Do not put model or retrieval logic in the gateway, and do not put identity or ownership decisions in the AI service. Cross-service communication goes through defined interfaces. When a change seems to require blurring the boundary, that is a signal to reconsider the change.

### 4. Retrieval pipelines must degrade gracefully

A retrieval pipeline should degrade rather than fail catastrophically.

**Why:** The pipeline has several stages and external dependencies. A student mid-revision is better served by a usable partial result than by an error.

**In practice:** An optional stage that fails should be skipped, not fatal. Batch work should record the failed item and continue rather than abandoning the run. Reserve hard failure for cases where continuing would produce a wrong or ungrounded answer — degrading must never mean silently dropping the grounding requirement in Principle 1.

### 5. Public APIs remain backward compatible

Published interfaces must not break existing consumers.

**Why:** The frontend, the gateway, and the AI service are deployed and changed independently. A silent contract change surfaces as a runtime failure somewhere else.

**In practice:** Add fields rather than renaming or removing them. Preserve existing parameter names and accept legacy forms where they already exist. When a break is genuinely unavoidable, version the interface and record the decision as an ADR in [`decisions/`](decisions/).

### 6. Configuration is centralized

Settings belong in the designated configuration layer, not scattered through the code that uses them.

**Why:** Model names, thresholds, endpoints, and tuning parameters are operational decisions. Values inlined at their point of use cannot be reviewed, changed per environment, or found reliably.

**In practice:** No hardcoded model identifiers, service URLs, chunk sizes, or retrieval parameters at call sites. Add new settings to the existing configuration layer with an explicit default. A literal appearing in more than one place is a configuration value that has escaped.

### 7. Major architectural decisions are documented

A significant decision is recorded before or alongside the change that implements it.

**Why:** The reasoning behind a decision is the first thing lost and the most expensive to reconstruct. Undocumented decisions get reversed by people who never learned what they were protecting against.

**In practice:** Write an ADR in [`decisions/`](decisions/) for anything expensive to reverse, anything that constrains future work non-obviously, and any deliberate rejection of an alternative. Record what was rejected and why, not only what was chosen. See [`decisions/README.md`](decisions/README.md).

## Current State

**Phase:** technical debt remediation. The twenty-two document memory suite is complete; work now follows the order in [`development/technical-debt.md`](development/technical-debt.md#recommended-implementation-order).

**Next item: `SEC-10`**, the AI service's missing inbound authentication.

**`BE-2` closed on 2026-08-15.** Every gateway call to the AI service — including the chat stream — goes through `services/ai/ai.client.js`. The register described three patterns; there were four, and the one it missed mattered most: the summary path used native `fetch`, which does not reject on a 5xx, so a failing AI service arrived as a parsed body. Retry became discriminating (connection failures and 5xx only, never 4xx), assignment extraction opts out because BullMQ already retries it, and the stream opts out of both retry and timeout for reasons that would otherwise cut a student's answer short. **`SEC-10` was opened, not absorbed**: tracing the boundary showed FastAPI authenticates no inbound request, and adding a credential mechanism is a security decision rather than a refactor.

**`BE-1` closed on 2026-08-15.** Quiz, flashcard and assignment keep their business logic in services that can be called without constructing a request; the eight remaining 0-byte module files are gone. **`BE-3` had not resolved this** — verified before starting, all three services were still 0 bytes after it closed, because `BE-3` unified mechanisms and moved no logic. Half the entry was also stale: video was already conformant, and `API-6`/`API-1` had implemented semester and subject, so the real scope was three modules rather than seven. **Ownership checks stayed in the controllers**, and both suites now assert the services hold no authorization at all, so the decision cannot become duplicated and drift.

**`FE-9` closed on 2026-08-15.** `npm run lint` runs for the first time in the project's history and reports 0 errors across 55 files. The register recorded one of three faults: behind the unresolvable `eslint/config` import sat a react-hooks config shape that exists in no release, and behind that, **no JSX awareness at all** — so the first successful run reported roughly sixty components used only in markup as unused imports. Adding `react/jsx-uses-vars` removed those; the 48 real findings were fixed, not silenced. No rule was weakened and no `eslint-disable` was added. Three context files were split so each exports either a component or a hook, which is what `react-refresh/only-export-components` requires; `FE-2` is untouched.

**`BE-3` closed on 2026-08-15.** Quiz, flashcard and chat now use `catchAsync`, `AppError`, the shared validator and the structured logger. **All ten gateway controllers now use the shared mechanisms** — zero hand-written error responses and zero console calls across the whole of `modules/`. Known failures kept their exact statuses and messages; only the generic catch-alls changed, from `Server Error` to the central handler's response, which is the point of routing them centrally. Two things were deliberately left alone and documented: chat's `message` check stays in the controller because middleware would validate *before* authorization and reverse the order `SEC-9` established, and `streamChat` keeps its own catch because the central handler cannot render onto a committed SSE stream. One residual `console.error` in `lecture.service.js` is registered as `BE-11`.

**`FE-13` closed on 2026-08-15.** A student can create a subject by hand from the semester overview — `POST /subjects` had been ownership-checked and callable since `API-6` and no interface reached it. **No backend file changed**: one service function, one modal, four edits to a page that already had its states. The client sends exactly `name` and `semesterId`; `source`, `googleCourseId` and ownership stay server-decided, and the suites assert the body has *exactly* those two keys so a client cannot forge Classroom provenance. Manual subjects are now labelled "Added by you" beside the existing Classroom label.

**`API-2` closed on 2026-08-15.** Every gateway response now discriminates with `success` and every error carries `message`. Twelve auth and classroom sites, the global error handler, and chat's six JSON errors were converted; **no frontend file changed**, because no consumer read the key that moved. It fixed an unregistered user-facing defect on the way: chat errors used an `error` key the frontend never reads, so every chat refusal showed generic text. Payload placement was deliberately left alone — endpoints answering `{ success: true, assignmentId, … }` still do, recorded as `API-7`. `BE-3` stays open: the shapes align, the mechanisms do not.

**`API-1` closed on 2026-08-15.** `GET /semesters`, `GET /semesters/:id`, `GET /subjects` and `GET /subjects/:id` are real and owner-scoped; five empty-object stub routes were removed after confirming each had no consumer and a working replacement. The subject page shows the student's actual subject name and the semester overview lists their real subjects. **Missing and forbidden both return 403** — following `SEC-9` rather than the older 404/403 split — so a read cannot be used to discover which identifiers exist. Malformed ids are refused by a params schema at the route boundary, because the global error handler has no `CastError` branch and would otherwise turn them into 500s. `Subject.progress` is returned and deliberately never rendered (`PROG-1`).

**`API-6` closed on 2026-08-15.** A student can create a semester and a subject, completing `User → Semester → Subject → Lecture` for the first time. `POST /semesters` deactivates any other active semester and upserts on `(userId, number)`, so choosing again switches rather than accumulating; `POST /subjects` checks the parent semester's owner through a new `resolveSemesterOwner` beside the existing helper, because a subject has no owner of its own. Onboarding now persists the choice it used to discard, and signup enters at step 1 instead of step 3. **Google Classroom sync became usable without being touched** — it had refused every user for want of an active semester, and that deliberate 409 is unchanged. No subject-creation UI was built (`FE-13`), because the flow this unblocked gets subjects from sync.

**`API-6` was registered on 2026-08-15** from an investigation into `API-1`, which found that the subject read cannot usefully be built yet. The hierarchy is `User → Semester → Subject → Lecture`; signup creates the user and upload creates the lecture, and **nothing can create either record in between**. There is no `POST /semesters` and no `Semester.create` anywhere; the only `Subject` write is inside Classroom sync, which itself refuses to run without an active semester — correctly and by design, so that a sync never invents academic structure. The onboarding screen for choosing a semester exists, is headed "Step 1 of 3", and discards the choice. The live database has no `semesters` or `subjects` collections at all. `API-1`'s entry still claims those records "are real and maintained by Classroom synchronization"; that is false and is flagged for correction when `API-1` is worked, not rewritten now.

**`FE-12` closed on 2026-08-15.** `SubjectDetailsPage` now lists the student's real lectures for the subject in the URL, through a new `services/lectureApi.js`. **The first closure in this sequence to add a capability rather than remove a falsehood.** `GET /lectures` had always worked and been ownership-filtered; nothing in the frontend had ever called it, so uploaded lectures were processed, indexed, and shown nowhere. No backend changed. Wiring real data exposed that `LectureCard` navigated to a fixed `/lecture/1` and to `/quiz-start`, an undeclared route — both fixed inside the item, because a list of real lectures that opens fabricated ones is not finished. The payload cost of the unfiltered endpoint is recorded as `PERF-4`.

**`DOC-3` closed on 2026-08-15.** Nine documents now describe the repository as it is. Every correction was a closure catching up with its documentation — `FE-1`, `TEST-1`, `AI-2`, `AI-3`, `DEP-1` — so no document now claims the frontend has stub clients, that no test runner exists, that only PDF extracts, or that source type is a constant. No code changed. Dated remediation records were left untouched throughout; the rule applied was that undated present-tense claims get corrected and anything scoped to a date does not. One inverted claim was found and **not** fixed because it fell outside the approved scope — `08-assignments.md` denies ownership checks that `SEC-3` added — registered as `DOC-4`.

**`DOC-1` closed on 2026-08-15.** `docs/project_state.md` and `docs/project_state_reconstructed.md` are deleted; `docs/` now holds only `project-memory/`. Four documents referred to them and were repaired, so a delete-only fix was in fact four edits. `phases.md` keeps the full record of what each got wrong, reframed to say plainly that both are gone. The investigation also found the project-memory suite itself carries about fifteen statements that `AI-2`, `AI-3`, `FE-1`, `FE-7`, `FE-10` and `TEST-1` have made false — registered as `DOC-3` and **not** fixed under `DOC-1`.

**`FE-10` closed on 2026-08-15.** `SubjectDetailsPage` and `AssignmentWorkspace` no longer render an invented course, invented lectures, invented assignments, or an invented account of the student's own past work. Case B again, reusing `FE-7`'s honest-unavailable pattern; no backend was added. One value did have a real source — the subject id now comes from the route rather than a hardcoded ObjectId, so uploads no longer attach to one fixed subject. The trace also found that `GET /lectures` works and the UI never calls it (`FE-12`), which is the inverse defect: data that exists and is hidden, rather than data that does not exist and is shown.

**`FE-7` closed on 2026-08-13.** There is **no source of academic progress anywhere in the system** — `Subject.progress` and `User.streak` are declared, defaulted to 0, and never written (`PROG-1`) — so the invented percentages were replaced with an honest unavailable state rather than wired to a permanently-zero field. Only the greeting had a real source, and now uses it.

**`FE-8` closed on 2026-08-13.** One missing `</div>` had broken `npm run build` since 2026-06-23. The frontend now builds — 18 pages bundled, exit 0.

**`FE-1` closed on 2026-08-13, by deletion.** Seven of twelve service modules fabricated their returns; a repository-wide search found **zero importers**, so they displayed nothing and the register's stated impact was hypothetical. Deleting was smaller and more honest than implementing code no component calls. The frontend gained its first registered suite and the runner its first non-backend group.

**`AI-2` closed on 2026-08-12 with no production change.** Its defect was already fixed during `AI-3`; this session added the missing regression guard, having first proved that reverting the fix left the entire runner green. Historical Qdrant chunks still carry `source_type: "pdf"` — that is indexed data, and `AI-4` (closed 2026-08-25) is what corrects it: `backend/scripts/reindex.mjs` rebuilds them.

**`AI-3` closed on 2026-08-11.** Uploads accept PDF, DOCX and PPTX and refuse legacy DOC and PPT at the boundary; extraction routes each format to a loader that can read it, and files are stored under their real extension. Docling — already declared and previously imported by nothing — handles DOCX and PPTX, so no dependency was added and no external converter introduced.

**Its recorded root cause was wrong, and the correction is worth carrying.** PyMuPDF 1.27 reads OOXML, so DOCX and PPTX were never failing outright; they were being flattened, losing slide boundaries. The first investigation "confirmed" outright failure using hand-built fixtures that were malformed for unrelated reasons — a reminder that **a synthetic fixture that fails proves nothing about a real file**, especially when its result matches what the register already claims.

**Stage 2 is complete except the deferred `DEP-1`.** `DEP-3` closed on 2026-08-10: FFmpeg is declared, resolved before use, warned about at startup, and reported explicitly when video processing cannot find it. `DEP-4` closed the same day at **deliberately reduced scope** — a manual backup and restore covering MongoDB and `backend/uploads/`, the two stores nothing can reconstruct.

**Do not read `DEP-4` as "the data is backed up."** It covers two stores by hand. Redis is excluded because restoring transient job state would replay stale work; Cloudinary because `ARCH-2` means it holds nothing; Qdrant because it is derived — split out as **`DEP-10`** rather than absorbed silently. Since `AI-4` closed on 2026-08-25 the store *can* be rebuilt, so `DEP-10` is now a question of recovery time rather than of data loss. Nothing is scheduled, nothing is offsite, and a restored database is unusable until secrets are provisioned separately with the same `CLASSROOM_TOKEN_ENCRYPTION_KEY`.

**Resolved and deleted from the register:** `SEC-1` (video listing leaked every user's videos), `SEC-3` (six routes checked authentication but never ownership), `BE-4` (transcript edits wrote to a field absent from the schema), `SEC-2` (uploaded files were served with no authentication at all), `SEC-6` (no repository-level ignore file; template shipped usable session secrets), `TEST-5` (a guard matched the word `timingSafeEqual` in its own comment, so it held with the constant-time comparison deleted — now asserted behaviourally), `TEST-1` (nothing discovered or scheduled the asserting suites), `SEC-4` (the password hash was returned by every query, so it rode `req.user` on every authenticated request), `SEC-5` (refresh tokens never rotated, so a stolen one was good for a week and undetectable), `SEC-9` (chat opened a conversation on any `:lectureId`, including another student's), `DEP-2` (the AI service's declared dependencies omitted five packages `app/` imports and pinned four more behind the versions in use, so a clean install produced an environment that could not start the service), `DEP-3` (FFmpeg was declared nowhere and invoked as a bare command name, so a machine with every Python dependency installed failed the first video upload with an OS error naming neither FFmpeg nor video), `DEP-4` (no backup existed for any store, and MongoDB's data directory sits inside the project tree, so deleting the project folder destroyed the database with it — closed at reduced scope, with `DEP-10` added for the vector store it does not cover), `AI-3` (five formats were accepted, two of them unreadable by anything, and slide decks were flattened into a single page so the slide-aware chunking never ran), `AI-2` (every indexed document was labelled `"pdf"` regardless of its real format — fixed during `AI-3` and closed once a guard existed), `FE-1` (seven of twelve frontend service modules returned invented values and were imported by nothing), `FE-8` (one missing `</div>` meant the frontend had not built since 2026-06-23).

**Partly addressed, entry rewritten to what remains:** `AI-1` (a canonical `video_id` scope now runs end to end; `lecture_id` still carries video ids for compatibility). `AI-4` closed fully on 2026-08-25.

**Forty-seven verification suites** guard this work — 2318 assertions, all runnable with no infrastructure, all run by `node tests/run.mjs`. `TEST-1` closed once an inventory of all 42 scripts showed nothing further could be migrated: 14 end-to-end scripts need a running stack (`DEP-12`, unblocked by `DEP-5`) and 13 are scratch with nothing to register (`MAINT-1`). What was built and which suite proves it is recorded in [`development/phases.md`](development/phases.md#post-documentation-remediation).

**A new configuration requirement came with `SEC-2`, and `SEC-10` widened it.** `AI_SERVICE_TOKEN` and `GATEWAY_SERVICE_TOKEN` must hold the same value across the two services. One shared secret now authenticates the boundary in **both** directions — the AI service presents it to fetch an uploaded document, and the gateway presents it on every call it makes. Unset, document ingestion and every AI-service call fail closed with 401.

**Two constraints bound every judgement below.** The project is still not under version control (`DEP-1`) — deferred by decision on 2026-08-06 to be done manually, not blocked — so nothing here is recoverable and the documentation is the only history. And nothing invokes the test runner automatically, because automatic invocation needs continuous integration, which needs `DEP-1`.

**One entry added on 2026-08-06 remains open:** `BE-10`. `SEC-9`, added alongside it, closed on 2026-08-09; both were found during `SEC-2` and carried unregistered for a day. A third, `TEST-5`, was added and closed the same day. A register that only shrinks is a register that is not being read.

**One deployment check is outstanding.** Video chat now filters on `lecture_id` and `video_id` together. Any video chunk indexed before `video_id` was written into the payload would match neither. Query Qdrant for `source_type == "video"` points lacking `video_id` before deploying that change.

**One register correction.** `AI-1` recorded video content as unreachable through chat. It was reachable — the video sidebar posts a video id to the lecture chat route, and `lecture_id` held that same id, so two errors cancelled. Anyone reading the original entry starts from a false premise; the entry now says so.

## Document Index

_Placeholder — annotated pointers into the folders below. The structure is fixed; the annotations are not yet written._

### Architecture

- [`architecture/00-project-overview.md`](architecture/00-project-overview.md)
- [`architecture/01-system-architecture.md`](architecture/01-system-architecture.md)
- [`architecture/02-repository-structure.md`](architecture/02-repository-structure.md)
- [`architecture/03-database-design.md`](architecture/03-database-design.md)
- [`architecture/04-backend-architecture.md`](architecture/04-backend-architecture.md)
- [`architecture/05-ai-service.md`](architecture/05-ai-service.md)
- [`architecture/06-frontend.md`](architecture/06-frontend.md)
- [`architecture/07-deployment.md`](architecture/07-deployment.md)
- [`architecture/08-ai-pipeline.md`](architecture/08-ai-pipeline.md)

### Features

- [`features/01-google-classroom.md`](features/01-google-classroom.md)
- [`features/02-lecture-upload.md`](features/02-lecture-upload.md)
- [`features/03-video-processing.md`](features/03-video-processing.md)
- [`features/04-rag-chat.md`](features/04-rag-chat.md)
- [`features/05-summary.md`](features/05-summary.md)
- [`features/06-quiz.md`](features/06-quiz.md)
- [`features/07-flashcards.md`](features/07-flashcards.md)
- [`features/08-assignments.md`](features/08-assignments.md)
- [`features/09-authentication.md`](features/09-authentication.md)

### Development

- [`development/phases.md`](development/phases.md)
- [`development/technical-debt.md`](development/technical-debt.md)
- [`development/future-roadmap.md`](development/future-roadmap.md)
- [`development/testing.md`](development/testing.md)
- [`development/developer-guidelines.md`](development/developer-guidelines.md)
- [`development/api-reference.md`](development/api-reference.md)

### Decisions

Architecture Decision Records — why the system is the way it is. Accepted ADRs are immutable; a reversal is a new record, not an edit.

- [`decisions/README.md`](decisions/README.md) — convention and index
- [`decisions/0000-template.md`](decisions/0000-template.md) — template

_No decisions recorded yet._

## Before You Change Code

_Placeholder — the checklist a session must satisfy before editing. See also [`development/developer-guidelines.md`](development/developer-guidelines.md)._
