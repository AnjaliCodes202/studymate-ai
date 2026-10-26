# Testing

## Status

**A runner exists. No test framework does.** `tests/run.mjs` discovers, schedules and aggregates **47 asserting suites — 2318 assertions** — but no framework is configured in any of the three services, there is no coverage measurement, and there is no continuous integration.

Wall time is not a stable figure and should not be quoted as one. The AI-service suites load embedding and reranking models, so model cache warmth dominates the total: two runs of the identical 19 suites on 2026-08-09 measured **325 seconds and 60 seconds**, the slow one immediately after a large dependency install. Assertion count is the number worth tracking.

The 52 verification scripts in the repository fall into three tiers, and confusing them is the most common mistake.

**Tier A — registered (33).** Twenty-seven written against [`technical-debt.md`](technical-debt.md) between 2026-08-04 and 2026-08-15, plus six older suites registered on 2026-08-06. All assert, accumulate failures, exit non-zero, and need no infrastructure. Each was proved to fail against the defect it guards before being accepted.

**Tier B — end-to-end, needs the full stack (14).** These drive real HTTP against a running gateway and AI service, and several connect to MongoDB or Qdrant directly. They cannot join the runner without breaking the property that makes it useful — that it needs nothing running. Automating them requires orchestration and belongs to `DEP-5`.

**Tier C — utilities and scratch (13).** Hardcoded machine paths, no assertions, sometimes writing into the vector store. `test_chunking.py` is 28 lines that transcribe a hardcoded video and ingest it. There is nothing to register. Removing them is `MAINT-1`.

**A correction.** This document and the register both previously stated that all ~40 original scripts "print `PASS`/`FAIL` and never exit non-zero." That was wrong. Six of them — `test_auth.js`, `test_classroom_oauth.js`, `test_classroom_sync.js`, `test_session_isolation.py`, `test_ingestion_video.py`, `test_chains.py` — use the identical `check()` / `FAILS` / exit pattern as the registered nine, and pass with no infrastructure. They were never registered because nobody inventoried them; the claim was generalized across all forty from a sample. That is the same error as `TEST-5`: a characterization trusted instead of evaluated.

**Other documents used to deny that any of this exists.** Until `DOC-3` closed on 2026-08-15, `developer-guidelines.md` told every reader "there is no automated suite", `00-project-overview.md` listed "no test runner" among the project's gaps, and `README.md` counted nine suites. All three were true before 2026-08-06 and were corrected against the figures in this document. This document was itself re-checked against the repository at the same time and needed no correction.

Last verified against the repository: 2026-09-13.

---

# What Exists

| Location | Count | Nature |
|---|---|---|
| Repository root | 9 | Full end-to-end runs, upload drivers, vector store inspection |
| `backend/` | 26 | Per-feature end-to-end verification and a query helper |
| `ai-service/` | 21 | Pipeline component verification, audits, benchmarks |
| `frontend/` | 5 | Service-client verification (`FE-1`, `FE-12`), fabricated-data scanner (`FE-7`, `FE-10`), and Vitest component verification (`TEST-2`) |

60 scripts in total, spanning three languages and four file extensions. 33 are registered; the other 27 are Tier B and Tier C above. The count grew by seven in August 2026: `test_ffmpeg_dependency.py` (`DEP-3`), `test_backup.js` (`DEP-4`), `test_upload_formats.js` and `test_document_formats.py` (`AI-3`), `test_service_clients.js` (`FE-1`) and `test_no_fabricated_progress.js` (`FE-7`, later widened for `FE-10`) — the first two frontend suites — and `test_academic_structure.js` (`API-6`).

**One suite was extended rather than a second one written.** `FE-10` covered the same defect on two further pages, so it added a matcher and a section to the existing scanner instead of creating `test_no_fabricated_subjects.js` beside it. The register entry it closed was tracked *inside* that suite — as an allowlist keyed by filename and naming the owning entry — so the gap appeared in test output rather than only in prose, and closing it meant deleting the allowlist and watching the suite stay green. That is worth repeating for any item deferred out of another: an exemption a suite asserts is one nobody can forget.

The per-location counts were previously recorded as 9 / 11 / 17. Those three did not sum to the stated total of 45, and were re-counted against the repository on 2026-08-09 while registering the `DEP-2` suite. The total was right; the breakdown was not.

## The Runner

`node tests/run.mjs`, from the repository root. It is the single entry point and it runs every suite listed in `tests/registry.mjs`.

| Flag | Effect |
|---|---|
| *(none)* | Run every suite whose requirements are met |
| `--list` | Show the registry without running anything |
| `--group <name>` | Run one group — `backend`, `frontend`, `ai-service-deps` or `ai-service` |
| `--only <pattern>` | Run suites whose filename or debt item matches |
| `--verbose` | Stream each suite's full output live |
| `--strict` | Treat a skipped suite as a failure |

Exit codes: `0` everything that ran passed, `1` a suite failed, `2` the runner could not proceed.

**A suite's exit code is authoritative.** The runner executes each one as its own process, exactly as its header documents it being run by hand, and reads the `PASS`/`FAIL` counts back out of its output for the summary only. A suite that crashes before printing a line is still a failure, because its exit code says so. The runner asserts nothing itself and reimplements no part of any suite, which is what keeps the suites standalone and individually runnable.

**Requirements are probed once per run, and an unmet one skips rather than fails.** Five exist: `frontend/node_modules` being installed (added with `FE-1`), the gateway's dependencies being installed, `git` on the path (`test_secret_hygiene.js` only), a Python interpreter, and the AI service's imports resolving. The last is probed by importing `app.api.chat` — the same module the retrieval suites import — so it fails exactly when they would, and its remedy is to install `ai-service/requirements.txt`. A skip is always reported with its reason and its remedy; `--strict` turns skips into failures for use once CI exists.

**`test_dependencies.py` is deliberately in its own group.** The `ai-service` group requires `python-imports`, which is only met once the dependencies are already installed. A dependency suite inside that group would skip on precisely the machine it exists to diagnose, so it sits in `ai-service-deps`, which requires nothing but an interpreter. It reads the source, `requirements.txt` and the lock with the standard library alone.

Set `STUDYMATE_PYTHON` to pin an interpreter. A pinned interpreter is authoritative: if it does not work the suites skip loudly rather than silently falling back to a different one.

**Adding a suite is one entry in `tests/registry.mjs`** and nothing else. The bar is stated in that file's header: it must assert, exit non-zero on failure, and need no infrastructure.

## The Registered Suites

All assert and exit non-zero. All run with **no infrastructure** — no MongoDB, Redis, Qdrant or AI service.

Written against the technical-debt register:

| Suite | Guards | Item |
|---|---|---|
| `backend/test_video_ownership.js` | Video list and reads are scoped to the requester | `SEC-1` |
| `backend/test_ownership_enforcement.js` | Inherited ownership on quiz, flashcard, assignment | `SEC-3` |
| `backend/test_transcript_integrity.js` | Transcript edits reach the schema | `BE-4` |
| `backend/test_lecture_reindex.js` | A lecture can be re-indexed in place, ownership-checked, without re-upload | `AI-4` |
| `backend/test_transcript_reindex.js` | Corrected transcripts are re-indexed | `AI-4` |
| `backend/test_chat_video_scope.js` | `video_id` plumbing through chat | `AI-1` |
| `backend/test_upload_access.js` | Authenticated, ownership-checked uploads | `SEC-2` |
| `backend/test_secret_hygiene.js` | No secret can be committed | `SEC-6` |
| `backend/test_password_exposure.js` | The password hash is excluded from queries by default | `SEC-4` |
| `backend/test_refresh_rotation.js` | Refresh tokens rotate, and replaying one revokes the family | `SEC-5` |
| `backend/test_chat_ownership.js` | Conversations open only on material the requester owns | `SEC-9` |
| `ai-service/test_video_scope.py` | `video_id` filtering in retrieval | `AI-1` |
| `ai-service/test_chat_filters.py` | Owner scoping and the `videoId` filter | `SEC-1`, `AI-1` |
| `ai-service/test_reindex_overwrite.py` | Overwrite replaces a source's vectors, scoped, without duplicating | `AI-4` |
| `ai-service/test_retrieval_metrics.py` | Retrieval measurements reach the log; no observability stack appeared | `DEP-8` |
| `ai-service/test_health_readiness.py` | Liveness stays cheap; readiness reports the truth about Qdrant | `AI-7` |
| `ai-service/test_gateway_auth.py` | The AI service refuses any caller without the shared gateway secret | `SEC-10` |
| `ai-service/test_video_download.py` | Video is fetched from the gateway only, streamed, capped, and cleaned up | `ARCH-3` |
| `ai-service/test_dependencies.py` | Every imported package is declared, pinned, and locked in UTF-8 | `DEP-2` |
| `ai-service/test_ffmpeg_dependency.py` | FFmpeg is resolved before use and its absence is legible | `DEP-3` |
| `backend/test_academic_structure.js` | Semester and subject creation, scoped to the requester | `API-6` |
| `backend/test_academic_reads.js` | Semester and subject reads leak neither data nor existence | `API-1` |
| `backend/test_response_envelope.js` | Every response discriminates with `success`; errors carry `message` | `API-2` |
| `frontend/test_subject_creation_ui.js` | Manual subject creation goes through the service layer | `FE-13` |
| `backend/test_central_mechanisms.js` | Known failures use `AppError`; validation and logging are shared | `BE-3` |
| `frontend/test_lint_runs.js` | `npm run lint` loads its config, reads the tree and reports no errors | `FE-9` |
| `backend/test_module_services.js` | Business logic lives in the services and runs without a request | `BE-1` |
| `backend/test_ai_boundary.js` | Every AI-service call goes through the shared client; retry policy is correct | `BE-2` |
| `backend/test_gateway_auth.js` | The gateway presents its service token, and no failure writes it to a log | `SEC-10` |
| `backend/test_local_storage.js` | Uploads are stored locally under a servable name, and deletion removes them | `ARCH-2`, `BE-7` |
| `backend/test_video_transport.js` | Video crosses to the AI service as a gateway URL, never a filesystem path | `ARCH-3` |
| `backend/test_deployment_contract.js` | The compose definition still encodes ARCH-1, ARCH-3 and SEC-10 | `DEP-5` |
| `backend/test_process_separation.js` | The API enqueues and the worker process consumes; neither starts the other | `ARCH-1` |
| `backend/test_backup.js` | Backup preserves BSON types and files; restore refuses unsafe operations | `DEP-4` |
| `backend/test_upload_formats.js` | Only extractable formats are accepted, and the real extension is stored | `AI-3` |
| `ai-service/test_document_formats.py` | Documents route to a loader that can read them; PPTX keeps slide provenance | `AI-3` |
| `ai-service/test_document_formats.py` (section 7) | The detected type reaches the indexed metadata, and routes chunking | `AI-2` |
| `frontend/test_service_clients.js` | Every exported client function performs a real request | `FE-1`, `FE-12` |
| `frontend/test_no_fabricated_progress.js` | No rendered page hardcodes progress, subjects, lectures or assignments | `FE-7`, `FE-10` |
| `frontend/test_vitest.js` | Frontend components render correctly and protected routes enforce authentication | `TEST-2` |

Written during development and registered on 2026-08-06. These predate the register, so `item` names the phase they were written to prove:

| Suite | Guards | Phase |
|---|---|---|
| `backend/test_auth.js` | Registration, sessions, route protection | 1 |
| `backend/test_classroom_oauth.js` | OAuth state signing, token encryption, connection records | 9A |
| `backend/test_classroom_sync.js` | Sync pagination, idempotency, partial-failure semantics | 9B |
| `ai-service/test_session_isolation.py` | Every chat request gets its own conversation history | 8D |
| `ai-service/test_ingestion_video.py` | Transcript chunking, ingestion, deterministic identity | 8B |
| `ai-service/test_chains.py` | Chain composition, prompt versions, structured-output repair | 7 |

`test_classroom_sync.js` is the one exception to "no infrastructure": importing the sync worker opens the BullMQ queue connection, so it logs Redis `ECONNREFUSED` when Redis is absent. It **tolerates** that rather than requiring it — every assertion still runs and it still exits 0 — and the runner shows captured output only on failure, so the noise stays hidden.

`test_chat_ownership.js` tolerates the same way for a different dependency. Its *allowed* stream cases deliberately run past the ownership guard into the chat service, which then tries to reach the AI service and logs a connection failure. That is the point of those assertions — they prove the guard let the owner through — so the failure is expected and the suite still exits 0.

Two carry environmental requirements, and the runner skips them rather than failing when unmet. `test_secret_hygiene.js` needs `git` on the path — it creates a throwaway repository in the temp directory and deletes it, and **it never initializes the project**. The seven `ai-service` suites need an environment in which `app.api.chat` imports.

**The frontend build is a verification step, and since `FE-8` it actually runs.** `npm run build` in `frontend/` exits 0 as of 2026-08-13; before that a JSX tag mismatch had failed it since 2026-06-23, so no frontend change had ever been gated by anything. It is **not** in `tests/run.mjs` — the runner's contract is that every suite needs no infrastructure and finishes quickly, and a Vite production build is neither a suite nor an assertion about behaviour. Run it by hand after changing frontend source. `FE-8` deliberately added no test, because reverting the fix fails the build and restoring it passes: the toolchain already asserts what a test would.

`npm run lint` still exits 2 and has never worked — that is `FE-9`, and until it closes the lint script should not be trusted as a check.

**One suite guards two items, deliberately.** `test_document_formats.py` covers `AI-3` (routing and extraction) and `AI-2` (the detected type reaching the indexed metadata) because they are the same subject seen at two depths, and a separate file for `AI-2`'s eighteen assertions would have split one story across two places. Its section 7 drives the real `process_document` and replaces only the Qdrant write.

That section exists because of a finding worth repeating: when `AI-2` was verified on 2026-08-12, reverting its fix left **all 23 suites green**. The code was correct and completely undefended. An item that is fixed but unguarded is one careless edit from being broken again silently, which is why this project does not close an entry without something that catches its return.

**One suite proves half of what its subject needs, and says so.** `test_backup.js` verifies backup and restore *logic* — EJSON type fidelity, byte-exact file copying, refusal semantics, manifest validation — using temporary directories and no database. It cannot prove integration with a real mongod without breaking the no-infrastructure rule, so it does not claim to.

That half was verified **by hand on 2026-08-10** and is recorded here rather than asserted in code. A real mongod 7.0 was started on a temporary dbpath and port 27099, a seeded database backed up and restored into a *different* database, and the documents compared byte-identical as serialized BSON with `ObjectId`, `Date` and `Binary` intact and a cross-collection reference still resolving. The real `backend/uploads/` was backed up read-only and restored to a scratch directory: 13 of 13 files identical. Restoring a second time into the now-populated database exited 1 with `Refusing to merge`. The development database was never started or connected to, and the temporary instance was deleted afterwards.

Re-run that check by hand after any change to either script. Converting it into a registered suite needs a stack the runner can depend on, which is `DEP-5`.

**A suite must never require the thing it exists to diagnose.** Two suites would have been useless had they taken the obvious requirement. `test_dependencies.py` sits in its own `ai-service-deps` group needing only an interpreter, because putting it in the `ai-service` group would have skipped it on exactly the machine whose dependencies are broken. `test_ffmpeg_dependency.py` faces the same trap from the other side: requiring FFmpeg would skip it on the machine that lacks FFmpeg, so it **simulates both states by controlling `PATH`** and behaves identically whether or not the real tool is installed.

That requirement is an environment precondition, not a defect. `DEP-2` — which meant that a clean install from the dependency files produced an environment that could not start the service — was closed on 2026-08-09, and a clean install from `requirements.txt` now yields an environment in which all five retrieval suites pass. On a machine where nobody has installed them they still skip, naming the missing module.

The pattern to follow when adding one is set by `ai-service/test_session_isolation.py` — itself now registered — and continued by all twenty-five: state what is validated, which public interfaces it protects, when to run it, and — critically — **the defect it exists to prevent recurring**, described in full.

Three failure modes are worth knowing, because all three were found in these suites and all three pass silently:

**Vacuous assertions.** `indexOf` returns `-1` when a guard is absent, and `-1` sorts before everything, so a naive ordering check passes when the thing being checked does not exist. The shared `appearsBefore` helper requires both tokens to be present. Three assertions in the `SEC-3` suite failed this way and were fixed.

**Scanners that scan nothing.** The `SEC-6` secret scanner parsed zero lines — JavaScript treats `\r` as a line terminator, so `.` never matched a CRLF value — and reported no leaks because it had found nothing to look for. Only an explicit "at least one secret was found to search for" guard caught it. Any suite that searches should assert that its corpus is non-empty.

**A suite that quietly uses the network.** `test_classroom_oauth.js` made two live HTTPS requests to `oauth2.googleapis.com` on every run — the revoke inside `disconnect` and the token exchange inside `handleCallback`. Both answered in 130–350ms and both were swallowed by the code's own error handling, so nothing ever looked wrong, and the suite's header claimed no path called Google. It failed intermittently in the full runner and never in isolation, because the outcome depended on network latency. Found and fixed on 2026-08-24 by stubbing `OAuth2Client.prototype`; hermeticity is now verified by recording every DNS lookup and TCP connect the suite makes. **A suite that needs no infrastructure has to need no network either**, and the way to know is to measure it rather than read the header.

**A timeout guard that kills the process.** The same suite's `runController` rejected on a 15s timer that it never cleared, and `main()` was called with no `.catch()`. A controller that did not answer therefore became an unhandled rejection: the process died mid-run, the runner reported `exited 1 without reporting a failure`, and the 36 assertions after the hang never ran — so the report understated the suite by 40%. A guard that fires must produce a named failure and let the rest of the suite finish.

**Source-string assertions that match a comment.** A guard of the form `source.includes('<identifier>')` matches the whole file, comments included. The `SEC-2` suite's constant-time check passed with the real `crypto.timingSafeEqual` call deleted, because the explanatory comment three lines above the function names it too. Found on 2026-08-06 while proving the runner catches regressions, recorded as `TEST-5`, and **fixed the same day** — see [Source assertions](#source-assertions) below.

A fourth failure mode is not silent but is easy to miss, because the suite you are writing never shows it. **A new guard can break a sibling suite.** `SEC-9` gave `streamChat` a dependency on the `Lecture` and `Video` models; `test_chat_video_scope.js` did not stub them, so every request in it was refused before reaching the AI service and it failed with 0 assertions. The `SEC-9` suite passed on its own the entire time. Only `node tests/run.mjs` surfaced it — which is why the bar for finishing an item is the whole runner passing, not the new suite passing.

The remedy is the one applied there: stub the newly-required models in the sibling suite and leave its assertions alone. A suite that changes what it asserts to accommodate a new guard has stopped guarding what it was written for.

## Source Assertions

Several suites assert against source text — that a guard is present, that one call precedes another, that a public signature did not change. These are useful where the behaviour is hard to reach, and they carry one specific hazard: **the file being searched includes its own comments**, so a comment naming an identifier can satisfy a check for it.

All 43 source-string assertions across the nine debt-register suites were audited on 2026-08-06 by evaluating each **actual assertion expression** against a comments-only extract of its target file. One matched prose alone and was fixed. The other 42 use regexes or literals specific enough that comments cannot satisfy them — `/transcriptIndexStale:\s*false/` is not matched by a comment reading "the transcriptIndexStale flag" — and were left unchanged.

Two rules follow, and they are the ones to apply when writing a new assertion:

**Prefer behaviour where behaviour is reachable.** The constant-time guard is now behavioural: the suite replaces `crypto.timingSafeEqual` with a counting wrapper, issues one service-token request, restores it, and asserts the wrapper was called exactly once. Deleting the real call fails it immediately, and no comment can satisfy it because nothing is being searched. It also asserts the observed request still returned 200, so the count cannot pass by the code path never running.

**When source text is the only option, be specific.** Match a signature, a call with its arguments, or an assignment — not a bare identifier. Specificity is what made 42 of 43 assertions safe without any comment stripping.

An audit of assertions must **evaluate the assertions**. Two earlier passes over this same set reported 4 and 5 candidates because they approximated each assertion with a bare substring rather than the expression actually used. Both over-reported, and acting on either would have meant rewriting correct assertions.

## Root Scripts

Whole-system runs that drive material through upload, processing, indexing, and chat against all services running. They target the real HTTP surfaces of the gateway, the AI service, and the vector store directly.

Also present: a vector store inspection helper, a long-video download utility, and several upload drivers.

## Backend Scripts

One per feature, each named for the phase it was written to prove: authentication, Classroom OAuth, Classroom sync, summary, quiz, flashcards, and assignments. Plus a database query helper.

## AI Service Scripts

The largest group and the most component-focused: chunking, ingestion, retrieval, chat filters, session isolation, prompts, chains, and the full retrieval pipeline. Also three audit scripts and a retrieval benchmark.

---

# How They Are Written

The scripts share a consistent shape, which is closer to a manual test protocol than to a unit test.

They call real HTTP endpoints against running services. They print a labelled result for each step — typically a `PASS` or `FAIL` marker with the endpoint, request payload, and response. Several accumulate results into a structure and write a report file. Some connect directly to the database to verify persisted state.

**None of the original scripts use assertions.** No assertion library, no test framework, and no non-zero exit on failure. A failed step prints and the script continues. Nothing can consume the result programmatically.

The 18 registered suites are the exception: they stub every dependency, accumulate failures, and exit non-zero when any assertion fails. Because their result is machine-readable, the runner can aggregate them. Tier B scripts cannot be registered until the stack they need can be started automatically (`DEP-5`); Tier C has nothing to register.

## Prerequisites

Every script requires the full stack running: the database, the queue, the vector store, the language model host, the AI service, and the gateway. There are no mocks, stubs, or fakes anywhere in the repository, and no isolated component can be exercised without its dependencies.

## The Best of Them

The session-isolation script is worth reading as a model. Its header states what it validates, which public interfaces it protects, when to run it, and — critically — **the defect it exists to prevent recurring**, described in full. That is documentation a test framework would not have produced on its own.

The Classroom sync and chat-filter scripts follow a similar pattern.

---

# What Is Verified

Coverage is uneven and correlates with development phase rather than with risk.

| Area | Verified by |
|---|---|
| Authentication | Backend script |
| Classroom OAuth and sync | Two backend scripts |
| Lecture upload and processing | Multiple root scripts |
| Chunking and ingestion | AI service scripts |
| Retrieval, filters, reranking | Several AI service scripts, plus audits |
| Owner-scoped retrieval | Chat filter script |
| Session isolation | Dedicated script |
| Video transcript ingestion | AI service script |
| Summary, quiz, flashcards, assignments | One backend script each |
| Chat streaming | Root scripts |

## What Is Not Verified

**Frontend components are sparsely verified.** Although `TEST-2` introduced Vitest and component tests for critical paths (e.g. `ProtectedRoute` and `DashboardPage`), given that seven of its twelve API clients are stubs and two of its three context providers hold mock data, this remains a significant area for future coverage. See [06 — Frontend](../architecture/06-frontend.md).

Security and ownership are the exception to the pattern above — see [The Registered Suites](#the-registered-suites). Between them they cover ownership on every route that had none, authenticated access to uploaded files, transcript integrity and re-indexing, video chat scope, and repository secret hygiene.

Still unverified: failure and retry paths; concurrent behavior; the production configuration branches; and every capability that is routed but unimplemented.

---

# Verifying AI Behavior

The scripts handle non-determinism pragmatically rather than by asserting on output text.

Retrieval scripts check **structural properties** — that results are returned, that filters exclude what they should, that reranking changed the ordering, that owner scoping holds. These are stable properties of a correct pipeline regardless of which passages come back.

Generation scripts check that output **parses** into the expected structure and that required fields are present, rather than checking wording.

The retrieval benchmark measures latency and result counts rather than asserting a quality threshold.

This is the right approach for the problem, and it is applied consistently. What is missing is a fixed evaluation set — there is no corpus of questions with expected retrievals, so retrieval quality cannot be compared across changes. A change that made retrieval worse would pass every script.

---

# How to Verify a Change

1. **Run `node tests/run.mjs`.** It needs no infrastructure and takes well under a minute. A non-zero exit means a guarded defect has returned. Do this before anything else and after every change.

The remaining steps cover ground the registered suites do not, and they still have no documented procedure:

2. Start every dependency: database, queue, vector store, model host, AI service, gateway.
3. Run the root end-to-end script covering the affected path.
4. Run the feature script for the module changed.
5. For pipeline changes, run the relevant AI service component scripts and the audits.
6. Read the printed output and judge it.

Step 6 is the weakness. For the original scripts, correctness is still determined by a human reading console output, so that half of verification is only as reliable as the attention paid to it. Step 1 is the half that is not.

---

# Known Gaps

**No framework.** A runner exists, but no test framework, so there is no shared assertion vocabulary, no fixtures, and no coverage. Each suite carries its own `check` helper.

**Nothing runs the runner.** It must be invoked by hand. Automatic invocation needs continuous integration, which needs version control (`DEP-1`).

**Only 25 suites are registered.** The 14 Tier B end-to-end scripts still print and exit 0, so they are outside the runner and fail silently.

**No isolation for the original scripts.** Each needs the whole stack. A single function cannot be exercised alone. The nine registered suites are the exception — they stub every dependency.

**No fixtures or test data management.** Scripts reference hardcoded identifiers for records that must already exist, so several cannot run against a fresh database without editing.

**No mocking.** External services — Google, the model host — are called for real or not exercised.

**No coverage measurement.**

**No continuous integration.** Nothing runs automatically, which is unavoidable given there is no version control.

**Some scripts are stale.** At least one calls an endpoint without credentials that now requires authentication, and would fail for reasons unrelated to what it was written to check.

**Scripts and source are intermixed.** Verification scripts sit at the repository root and in each service's top level rather than in a dedicated location, which is why the gateway's file watcher has to explicitly ignore them.

---

## The end-to-end group

`node tests/run.mjs` needs nothing running, and that is the property that makes it worth running. One group is therefore **opt-in** and never included in a plain run:

```bash
docker compose up -d
node tests/run.mjs --group e2e
```

`tests/e2e/test_stack_e2e.mjs` (**45 assertions**, `DEP-12`) drives the deployed stack over real HTTP from outside the containers. It imports nothing from `backend/src` — a bug in a module it imported would be invisible to it.

`tests/e2e/test_production_config.mjs` (**51 assertions**, `DEP-9`) joins it: it asserts that the `NODE_ENV=production` branches actually run — `Secure; SameSite=None` cookies, error bodies with no stack trace — and that every configured service URL resolves and is reachable from inside the container that uses it. The group totals **96 assertions**.

It is the only place these properties are proved without a stub in the call chain:

| | What it proves |
|---|---|
| Auth | signup, session cookie, logout actually ends the session, and one session ending does not end another |
| `SEC-1`/`SEC-3` | user B cannot read user A's lecture, and the refusal leaks no content |
| `SEC-2` | the stored file is refused without a session, served byte-identical to its owner, refused to a stranger, and a traversal attempt is refused |
| `ARCH-1`+`ARCH-3`+`SEC-10` | an uploaded lecture reaches `completed`, which means the job crossed gateway → Redis → worker container → AI service → extraction → Mongo |
| `API-2` | real responses carry the envelope |

**Two constraints worth knowing before running it.**

The gateway rate-limits to 100 requests per 15 minutes and one run spends roughly a quarter of that, so a few runs in quick succession trip it. The suite aborts on the first 429 and reports `INCOMPLETE` rather than emitting a dozen misleading failures. Restarting the `api` container clears the window.

It tests the **deployed image**, not the working tree. Changing a source file has no effect until `docker compose build api worker`.

### The fourteen end-to-end scripts

`DEP-12` was recorded as "convert the fourteen scripts". They were read first, and **none was convertible**. Their disposition, so nobody re-derives it:

| Script | Disposition | Why |
|---|---|---|
| `backend/test_quiz_e2e.cjs` | **Obsolete** | 6 assertions, but addresses the hardcoded ObjectId `6a3932cb4a93cfb853ddd928` and needs Qwen |
| `backend/test_flashcard_e2e.cjs` | **Obsolete** | Same hardcoded id; 1 assertion; needs Qwen |
| `backend/test_assignment_e2e.cjs` | **Obsolete** | Same hardcoded id; no assertions; needs Qwen |
| `backend/test_summary_e2e.cjs` | **Obsolete** | Same hardcoded id; no assertions; needs Qwen. Also carries a literal fallback JWT secret |
| `e2e_test_stage7.py` | **Superseded** | Its deterministic prefix is now `test_stack_e2e.mjs`; its tail needs Qwen |
| `run_e2e_verification.py` | **Superseded** | As above |
| `run_real_e2e.py` | **Superseded** | As above |
| `test_chat.py` | **Manual** | Chat streaming needs Qwen |
| `test_upload.py`, `test_upload_long.py` | **Manual** | Two prints each; upload a large local video fixture |
| `ai-service/benchmark_rag.py` | **Manual** | A latency benchmark, not a pass/fail test |
| `ai-service/audit.py` | **Scratch** | Ingestion audit tooling; prints, asserts nothing |
| `ai-service/test_rag.py` | **Scratch** | As above |
| `ai-service/real_retrieval_test.py` | **Scratch** | Self-contained (`QDRANT_URL=:memory:`) but prints only; document routing is already covered by `test_document_formats.py` (`AI-3`) |

They remain in the repository. Deleting committed development artifacts is `MAINT-1`.

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Running every asserting suite | `tests/run.mjs` |
| Which suites exist, and adding one | `tests/registry.mjs` |
| Whole-system runs | Repository root — end-to-end and upload drivers |
| Vector store inspection | Repository root |
| Per-feature verification | `backend/test_*.js`, `backend/test_*.cjs` |
| Authenticated upload access | `backend/test_upload_access.js` |
| Pipeline component verification | `ai-service/test_*.py` |
| Audits and benchmark | `ai-service/audit*.py`, `run_audit.py`, `benchmark_rag.py` |
| Watcher exclusions | `backend/nodemon.json` |
