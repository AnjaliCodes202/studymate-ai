# Developer Guidelines

## Status

**Derived, not declared.** No contributing guide, style configuration, commit convention, or review process exists in the repository. There is no version control, so there is no commit history to infer conventions from.

What follows is reconstructed from the code: where the codebase is internally consistent, that consistency is recorded as the convention. Where it is not, the better-engineered pattern is named and the reason given.

The repository contains **two distinct quality tiers**, and this matters more than any individual rule. Some modules realize the intended architecture; others do not. A contributor who follows whichever file they happen to open will roughly half the time follow the wrong pattern.

Last verified against the repository: 2026-08-15.

---

# Which Code to Imitate

This is the most useful guidance this document can give.

| Follow these | Why |
|---|---|
| `backend/src/modules/classroom/` | Full module convention, encrypted credentials, error classification, idempotency, partial-failure semantics |
| `backend/src/modules/auth/` | Full module convention, declarative validation, typed errors, correct layering |
| `backend/src/modules/lecture/` | Full module convention, consistent ownership checks, validation applied |
| `backend/src/modules/quiz/`, `flashcard/`, `assignment/` | Brought onto the convention by `BE-1` on 2026-08-15: business logic in the service, authorization in the controller |
| `ai-service/app/langchain/` | Centralized configuration, thread-safe singletons, graceful degradation, versioned prompts |

| Do not imitate these | What they get wrong |
|---|---|
| `backend/src/modules/chat/` (the streaming path) | Its own error handling around SSE — necessary, because a committed stream cannot be rendered by the central handler, but still the one handler outside the shared pattern |
| `frontend/src/features/flashcards/`, `lecture/`, `video/` (parts) | Pages calling the backend directly instead of through `services/`, three with a hardcoded host |
| `frontend/src/shared/context/`, `features/semester/context/` | Hardcoded mock data, consumed by nothing |

The split is described in [04 — Backend Architecture](../architecture/04-backend-architecture.md#how-consistently-it-is-applied) and [06 — Frontend](../architecture/06-frontend.md#api-integration).

---

# Environment Setup

No setup script exists. Every step is manual.

## Prerequisites

| Requirement | Notes |
|---|---|
| Node.js | For the gateway and frontend |
| Python | For the AI service |
| MongoDB | Local instance |
| Redis | Local instance |
| Qdrant | Local instance |
| Ollama | With the configured model pulled |
| **FFmpeg** | **On the path.** The command-line tool, required for video transcription only. pip cannot install it — see below |

## Installation

The gateway and frontend install from their manifests normally.

**The AI service installs normally too, since `DEP-2` closed on 2026-08-09.** `pip install -r ai-service/requirements.txt` yields an environment that starts the service. `requirements.txt` is the canonical hand-maintained list of direct dependencies; `requirements-lock.txt` is a UTF-8 freeze of the full resolved graph and is never edited by hand. `ai-service/test_dependencies.py` fails if an import in `app/` has no declaration.

**One prerequisite pip cannot supply: FFmpeg.** It is a command-line tool, not a Python package, so it must be installed separately and be on the path — `winget install Gyan.FFmpeg` on Windows, `brew install ffmpeg` on macOS, `apt install ffmpeg` on Debian. Verify with `ffmpeg -version`.

It is needed **only for video transcription**, which shells out to it to extract audio. Chat, summaries, flashcards, quizzes, assignments and retrieval all run without it. The service therefore starts either way: it logs a warning at startup when FFmpeg is absent, and video processing then fails with an explicit error naming FFmpeg rather than a bare command-not-found. Note that `faster-whisper` does *not* use it — it decodes through PyAV, which bundles its own libraries.

## Configuration

Copy the backend environment template and fill it in. It is thorough and well annotated — read the annotations rather than only the variable names, particularly the two concerning the OAuth state secret and the token encryption key.

**The session signing secrets ship empty and you must generate them**, or the first sign-in throws `secretOrPrivateKey must have a value`. That is deliberate: the template used to ship working literals, so any instance left unmodified signed sessions with a value anyone could read out of the repository. `AI_SERVICE_TOKEN` is empty for the same reason and must match `GATEWAY_SERVICE_TOKEN` in `ai-service/.env`. Since `SEC-10` that one secret authenticates the gateway ↔ AI service boundary in both directions, so leaving it unset costs both document ingestion **and** every AI-service call — the gateway refuses to make one rather than making it unauthenticated.

Two things the template will not tell you: the queue connection variable it documents is not the one the code reads, and the AI service has no template at all — its settings object is the only record of what can be configured.

## Startup Order

Dependencies first, then the AI service, then the gateway, then the frontend. Only the database dependency is enforced — the gateway exits if it is unreachable. Everything else fails at request time. See [07 — Deployment](../architecture/07-deployment.md#startup).

## Backing Up Before You Break Something

The project is not under version control (`DEP-1`) and nothing takes a backup on a schedule, so **take one by hand before any change that touches data** — a schema change, a bulk update, a migration attempt, or a restore experiment.

```
cd backend
node scripts/backup.mjs                          # into ~/studymate-backups, outside the repo
node scripts/restore.mjs <backup-dir>            # refuses a non-empty target
node scripts/restore.mjs <backup-dir> --force    # drops and replaces what is there
```

It covers **MongoDB and `backend/uploads/`** — the two stores nothing else can reconstruct. It does **not** cover Redis (transient by design), Qdrant (derived state — can be rebuilt via `scripts/reindex.mjs`), or Cloudinary (`ARCH-2`: holds no data). Each backup's `manifest.json` lists those exclusions with reasons.

**Secrets are never in a backup.** Restoring gives you data and files, not a working system: provision `backend/.env` and `ai-service/.env` separately, and note that `CLASSROOM_TOKEN_ENCRYPTION_KEY` must be the *same value* used when the backup was taken or every stored Google token is undecryptable.

Collections are read sequentially from a live database, so a backup is **not point-in-time**. Stop the gateway first if you need a consistent one. To rehearse a restore safely, aim it somewhere else: `--uri` for a scratch database, `--uploads` for a scratch directory.

---

# Backend Conventions

## Module Structure

A new domain concept gets its own directory with five files: routes, controller, service, model, validator.

| File | Contains | Does not contain |
|---|---|---|
| Routes | Paths, middleware, handler binding | Logic |
| Controller | Request reading, response shaping | Business rules, database queries |
| Service | Business logic | HTTP concerns |
| Model | Schema | Behavior |
| Validator | Request schemas | Anything else |

The test of correct layering: a controller should read as a description of an endpoint's contract, and a service should be callable without constructing a request. Both properties are lost together when logic drifts into the controller.

Mount the routes in the aggregator. Do not create a route file that returns empty responses as a placeholder — the repository has several, and they are indistinguishable from working endpoints.

## Required Practices

**Apply authentication.** Every module mounted under the API applies the guard at the module level.

**Verify ownership explicitly.** There is no authorization middleware. Every route returning or modifying user data must compare the record's owner against the requesting user. Follow the lecture module. Records that inherit ownership through the hierarchy require traversal — use `utils/ownership.js` rather than skipping the check, which is what the quiz, flashcard, and assignment modules did. Uploaded files carry no owner at all and are resolved back to their record by `utils/uploadOwnership.js`. Both helpers fail closed; keep any new one the same way.

**Use the shared AI service client.** It centralizes the address and applies retry with backoff. Four existing call sites bypass it with a hardcoded local address; do not add a fifth.

**Use the typed error and the async wrapper.** Throw the typed error with a status code and let the central handler translate it. Wrap async handlers so rejections reach it. Do not catch and respond locally — that is what makes error shapes inconsistent across the API.

**Use the structured logger.** Not console output.

**Validate declaratively.** Define a schema and apply the validation middleware rather than checking fields inline.

**Put configuration in the environment** with a default at the read site, and add it to the template.

## Adding a Background Workload

1. Define a queue with an explicit retry policy, backoff, and retention. Match the policy to the failure mode — external rate limits deserve more patience than local failures.
2. Add a worker. It sequences and records; it holds no business rules.
3. Import it at process start.
4. Give the record status, progress, and stage fields, and write to them as the job advances.
5. Classify failures. Do not retry what cannot succeed — the Classroom worker is the only one that does this and is the model to follow.
6. Consider a deterministic job identifier if concurrent runs would be harmful.

---

# AI Service Conventions

**Respect the layering.** The API layer calls services; services call the framework layer. The API layer never reaches into the framework layer directly, and the framework layer never knows it is being called over HTTP.

**Never hardcode a tunable value.** Model names, addresses, thresholds, chunk sizes, and temperatures belong in the settings object with an explicit default. This is the one principle the service upholds nearly completely, and it is why models are replaceable by configuration alone. Two chunk-size values currently violate it — do not add a third.

**Chains are stateless factories.** Build and return a fresh chain per call. Nothing cached, nothing shared.

**Prompts are registered and versioned.** Add a specification with an identifier and version, pin the active version in configuration, and retain superseded versions rather than deleting them.

**Shared resources are lazily-initialized singletons behind a lock.** Follow the existing pattern for anything expensive. Never mutate a shared model per request — wrap it.

**Degrade rather than fail** where a stage is enhancing rather than essential. Log when a fallback activates.

**Never widen a query to avoid an error.** Degradation stops at scoping. A retrieval without an owner is refused, not broadened. This is the one place the service fails closed and it must stay that way.

---

# Frontend Conventions

**Components** are PascalCase files, one per file, default export. Pages live under a feature's `pages/`, components under its `components/`, shared components under `shared/`.

**Network calls go through `services/`.** Do not call the backend from a component. Four files currently do — three pages and one component — three of them with a hardcoded host; that is the pattern to avoid, not to follow.

**Never introduce a stub client.** A client that takes arguments, performs no network call, and returns a fabricated value is syntactically complete and silently wrong. Seven such clients existed until 2026-08-13, when `FE-1` deleted them — none had a single importer, so the rule exists to stop them coming back rather than to describe the current `services/` directory, which contains none.

**Never hardcode the API host.** Use the shared client.

**Identity comes from the session cookie.** Never send a user identifier from the client, never store a token, never read one.

**Route protection is usability, not security.** The guard prevents a confusing redirect; the gateway enforces access.

**Styling** is Tailwind utilities inline, using the semantic colour tokens rather than literal colours.

---

# Verifying a Change

**Run the regression runner first: `node tests/run.mjs`** from the repository root. It aggregates 44 asserting suites across backend, frontend and AI service — 2283 assertions — and needs nothing running. There is still no test *framework* in any service, no coverage measurement and no CI, so the steps below remain the way to verify a change end to end. See [Testing](testing.md).

1. Start the full stack.
2. Run the root end-to-end script for the affected path.
3. Run the feature script for the module changed.
4. For pipeline changes, run the relevant component scripts and audits.
5. Read the output.

If you add a verification script, follow the pattern set by the session-isolation script: state what it validates, which interfaces it protects, when to run it, and — if it guards a fixed defect — what that defect was. Those headers are the most valuable documentation the scripts carry.

Be aware that some existing scripts are stale: at least one calls a route without credentials that now requires them, and several reference hardcoded record identifiers that will not exist in a fresh database.

---

# Definition of Done

A change is complete when:

- It follows the conventions of the better tier, not whichever file it sits beside
- Ownership is verified on any route touching user data
- Errors are typed and translated centrally
- Configuration is externalized, not inline
- Relevant verification scripts were run and read
- **Project memory is updated in the same change** — see the update policy in [`../README.md`](../README.md)
- Any deliberate shortcut is recorded in [`technical-debt.md`](technical-debt.md)
- Any significant decision is recorded as an ADR in [`../decisions/`](../decisions/)

---

# Guidelines for AI Sessions

**Read [`master-project-context.md`](../master-project-context.md) first**, every session. It carries the Core Principles that govern this codebase.

**Verify before relying.** This documentation was accurate when written, and the repository has no version control to make drift visible. If a document names a file, route, or field, confirm it still exists before recommending anything based on it.

**Do not trust the file layout.** It consistently suggests more completeness than the code delivers: empty service files, routes returning empty responses, mock context providers, and schema fields nothing writes. Read the implementation, not the directory listing.

**Say so when documentation and code disagree.** Do not quietly work around a contradiction — surface it.

**Never fill a placeholder with inferred content** to make something look complete.

---

# Common Pitfalls

**Assuming object storage is used.** It is configured and bypassed. All uploads go to the gateway's local disk.

**Assuming the file layout reflects the architecture.** Four AI service package directories are empty; their responsibilities live elsewhere.

**Assuming a service file holds the logic.** In four backend modules it is empty and the controller holds everything.

**Assuming an uploaded file can be fetched with a plain HTTP request.** `/uploads` is authenticated and ownership-checked. A student needs a session and must own the file; the AI service needs the `X-Service-Token` header. A script that fetched an upload directly now receives a 401.

**Assuming a completed lecture is searchable.** Processing status and indexing status are independent and can disagree.

**Assuming a summary exists.** Quiz and flashcard generation both require one and neither creates it.

**Assuming video content is unreachable from chat.** It is reachable, and this pitfall used to say the opposite. `POST /videos/:id/chat` is a stub, but the video sidebar posts to the *lecture* chat route with a video id, and both `lecture_id` and the canonical `video_id` now match those chunks. See the corrected `AI-1` entry in [`technical-debt.md`](technical-debt.md).

**Assuming an accepted upload format is supported.** Three are accepted — PDF, DOCX, PPTX — and all three extract, since `AI-3` closed on 2026-08-11. Legacy DOC and PPT are refused at upload. This pitfall used to say five were accepted and one was extractable; that was true before that date.

**Assuming a `services/` client is wired.** All five current modules perform real requests. Check anyway: `assignmentApi.submitAssignment` calls an endpoint the backend does not implement.
