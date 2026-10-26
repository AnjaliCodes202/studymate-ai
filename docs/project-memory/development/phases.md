# Development Phases

## Status

The project was built in numbered phases, and those numbers survive as markers in source comments, configuration keys, and documentation. They are the only record of development history — **there is no version control**, so no commits, branches, tags, or dated history exist.

This document reconstructs the phase structure from evidence in the repository: phase references in code comments, the capabilities that exist, and two superseded status documents that were in `docs/` when this suite was written.

**Both of those status documents were stale** — they described several completed capabilities as pending — and both were deleted on 2026-08-15 (`DOC-1`), once this document had superseded them. Where they conflicted with the code, the code was authoritative. What they got wrong is kept below, because it is part of how this reconstruction was arrived at. The reconstruction states its evidence throughout so a reader can judge each claim.

Last verified against the repository: 2026-08-06.

---

# Evidence and Its Limits

| Evidence | Strength |
|---|---|
| Phase markers in source comments | Strong — a marker sits beside the code it describes |
| Phase markers in verification scripts | Strong — each script names the phase it was written to prove |
| Capabilities present in the code | Strong for *what* exists, silent on *when* |
| Prompt version keys in configuration | Moderate — shows superseded versions were retained |
| The two `docs/` status files | Weak — internally contradictory and demonstrably stale |

Source comments reference phases 1, 2, 4, 5, 6, 7, 8B, 9A, and 9B. The verification scripts reference four more — 8C, 8D, 9D, and 10 — and are the only record that those phases existed. Each script states in its header which phase it was written to prove, which makes the script inventory the single most informative source on development history in the repository.

**What cannot be recovered:** dates, durations, ordering within a phase, who did what, and why any phase was scoped as it was. Absolute dates are required by this documentation's conventions and none are available, so none are given.

---

# Phase Reconstruction

| Phase | Scope | Status | Evidence |
|---|---|---|---|
| **1** | Authentication | Complete | Marker in lecture routes; full implementation present |
| **2** | Upload | Complete | Marker in lecture routes; upload pipeline present |
| **3** | Queue infrastructure | Complete | Four queues and workers present; no marker |
| **4** | Reranking | Complete | Five markers in configuration and reranking code |
| **5** | Prompt layer | Complete | Markers in configuration; versioned prompt registry present |
| **6** | Vectorization | Complete | Marker in document processing |
| **7** | Chains and RAG chat | Complete | Marker in chain orchestration; streaming chat working end to end |
| **8A** | Video upload and transcription | Complete | No marker; capability present and working |
| **8B** | Transcript vectorization | **Complete** | Marker on transcript chunking configuration and in a verification script; transcript indexing present |
| **8C** | User-scoped retrieval filtering | Complete | Two verification scripts; owner filtering present and enforced |
| **8D** | Chat session isolation, and auth hardening | Complete | Verification scripts in both services; session keying present |
| **9A** | Google Classroom connection | Complete | Markers in the environment template, classroom service, and a verification script |
| **9B** | Classroom sync and Drive download | Complete | Marker in the environment template and a verification script; full sync worker present |
| **9D** | Quiz generation | Complete | Verification script; capability present |
| **10** | Assignment extraction | Complete | Verification script; capability present |
| **Unnumbered** | Summary, flashcards | Complete | No markers in code or scripts; both capabilities present |

Two observations follow from this.

**Phases 8C and 8D were security work**, and their verification scripts are the only record of what they fixed. The session-isolation script states the problem directly: every caller previously defaulted to one shared conversation history, so one student's question and the answer drawn from their private material became context for the next student's — walking around the owner filter that the preceding phase had just added to retrieval. The script exists specifically so the defect cannot return unnoticed.

**Phase 9C is absent**, and no evidence of it survives anywhere in the repository.

---

# The Two Status Documents That Were Deleted

Two files predated this suite: `docs/project_state.md` and `docs/project_state_reconstructed.md`. Both were superseded by this document and **deleted on 2026-08-15** (`DOC-1`). Neither exists in the repository any more.

Their errors are recorded here rather than discarded, for two reasons. They are part of the evidence trail for the reconstruction above — several phase statuses below were settled by finding that these documents contradicted the code. And the pattern is worth remembering: **a status document that is not maintained does not become merely useless, it becomes actively misleading**, and it stays that way until someone deletes it. Both had sat stale for months while being the first files a reader found in `docs/`.

## `project_state.md`

Listed as pending or "next steps": lecture-scoped chat UI, assignment extraction, flashcard generation, quiz generation, and summary generation. **All five are implemented.**

Recorded a streaming format defect as failing — specifically a missing event prefix and mismatched field names. **That defect is fixed**; the current implementation emits the correct format.

Its two highest-priority remaining items — fixing streaming and implementing citations — are both **done**.

## `project_state_reconstructed.md`

Recorded transcript vectorization as not started. **It is implemented**, with dedicated configuration and a purpose-built chunking strategy.

Recorded video upload and transcription as pending approval. **It is complete.**

Named a different embedding model than the one configured. The two documents disagreed with each other on this point, and the code settled it: `BAAI/bge-base-en-v1.5` at 768 dimensions is what `app/langchain/embeddings.py` loads, matching the configured vector size. The document whose name implied it superseded the other was the one that had it wrong — which is why the code, not the more recent-sounding document, was treated as authoritative.

## What They Got Right

Both described the service topology accurately, and the reconstructed document's list of architectural decisions was consistent with the code. Its technical-debt items — a mocked storage integration and hardcoded values — were accurate, and were independently confirmed while writing this suite. Both remain true of the repository today: storage is still local disk behind a Cloudinary-named helper, and hardcoded values persist.

---

# Current Phase

**Technical debt remediation**, working the order in [`technical-debt.md`](technical-debt.md#recommended-implementation-order).

The documentation suite that preceded this is complete — twenty-two documents, including the register that consolidated their findings. No new feature work is in progress; the active effort is closing registered defects.

**`DEP-1` is deferred by decision**, taken 2026-08-06: version control will be initialized manually once development stabilizes. Its prerequisite remains met — the root ignore file exists and is verified, so `git init` cannot capture a secret in its first commit. Run `backend/test_secret_hygiene.js` immediately before initializing, whenever that happens.

Stage 3 was therefore entered early. The runner was built, `TEST-5` closed, and `TEST-1` closed — all on 2026-08-06. The suites can be trusted, and every script that can be centrally executed is registered.

**Stage 3 closed on 2026-08-09** with `SEC-9`. Both chat handlers now resolve the owner of the id in the route and refuse when it is not the requester's, reusing `utils/ownership.js` unchanged.

**`DEP-2` closed on 2026-08-09.** The AI service installs from a clean checkout: `requirements.txt` declares every package `app/` imports, and the lock is a UTF-8 freeze of a clean install of it, proved by building a throwaway environment from `requirements.txt` alone and importing the service out of it.

**`DEP-3` closed on 2026-08-10.** FFmpeg is declared in the `requirements.txt` header and the developer guidelines with per-platform install commands, resolved through `shutil.which` before use, and reported when absent: the service logs a warning at startup and starts anyway, while audio extraction raises an explicit error naming FFmpeg instead of a bare `FileNotFoundError`. The warning is non-fatal by design — seven of the eight routers never touch FFmpeg, and refusing to start would have taken them down with it.

**`DEP-4` closed on 2026-08-10, and Stage 2 with it.** `backend/scripts/backup.mjs` and `restore.mjs` protect MongoDB and `backend/uploads/` — the two stores nothing can reconstruct — by hand, using the driver that ships with mongoose rather than `mongodump`, which is not installed on the development machine. Canonical EJSON preserves BSON types, so restored references still resolve; `JSON.stringify` would have produced a backup that looks correct and cannot restore. Redis, Qdrant and Cloudinary are excluded on purpose and named with reasons in every manifest, and the Qdrant gap was split out as `DEP-10` rather than absorbed silently. `DEP-10` was later closed by decision, accepting Qdrant rebuild capability (`AI-4`) as the intended recovery mechanism over snapshots.

Verified twice over: the registered suite proves the logic with no infrastructure, and a real mongod on a throwaway dbpath proved the integration — documents byte-identical as BSON, 13 of 13 uploaded files identical, and the merge refusal firing against a live database.

**Every Stage 2 item is now done except `DEP-1`,** which is deferred by decision rather than blocked.

**`AI-3` closed on 2026-08-11.** The gateway accepts PDF, DOCX and PPTX and refuses legacy DOC and PPT at the boundary; the AI service routes each document to a loader that can read it — PyMuPDF for PDF, Docling for DOCX and PPTX — and both upload controllers store files under their real extension. Docling was already a declared dependency imported by nothing, so no dependency was added and no external converter introduced; it loads lazily because the import costs ~18s warm.

Its recorded root cause was wrong and the correction is preserved in the register: PyMuPDF 1.27 reads OOXML, so real DOCX and PPTX files were never failing outright. They were being **flattened** — a three-slide deck arrived as one page with no slide boundaries — which is why the slide-aware chunking in `ingestion.py` stayed dead code. `source_type` now carries the detected type, which is the condition that branch tests. `AI-2` was left open at the time on the assumption that several other call sites recorded a constant. **That assumption was wrong** — verification the next day found none, and `AI-2` closed on 2026-08-12 needing only a regression guard.

**`AI-2` closed on 2026-08-12, with no production change.** Its defect had already been fixed during `AI-3`; what was missing was a guard. Reverting the fix and running the whole runner passed — 23 suites, 1119 assertions, exit 0 — so the item was defended before it was closed, not after. The guard drives the real `process_document` and asserts the indexed metadata; against the reverted defect it fails 6 assertions and reports `{'pdf': 'pdf', 'docx': 'pdf', 'pptx': 'pdf'}`.

Stage 4 is complete apart from the reduced `AI-1` naming cleanup.

**`FE-1` closed on 2026-08-13, by deletion.** Seven of the twelve service modules fabricated their return values — empty arrays, placeholder strings, a fixed `{ score: 100 }`. A repository-wide search found **zero importers**, so they displayed nothing and the register's stated impact was hypothetical. They were deleted rather than implemented: connecting them would have produced code no component calls, several against endpoints that do not exist, plus a learning-analytics backend nobody asked for.

The frontend gained its first registered suite, and the runner its first non-backend, non-AI group. Three defects were found while verifying and **registered rather than fixed**: the frontend does not build (`FE-8`), lint has never run (`FE-9`), and pages render fabricated progress as the student's own (`FE-7`).

**`FE-8` closed on 2026-08-13.** One missing `</div>` in `SubjectDetailsPage.jsx` had broken `npm run build` since 2026-06-23; the build now exits 0 and bundles all 18 pages. Where the tag belongs was decided by the layout's intent — a `justify-between` container needs two children — not by the error positions, which were all downstream. No test was added: reverting the line reproduces the failure and restoring it clears it, which is proof the build already provides.

**`FE-7` closed on 2026-08-13.** The dashboard and semester overview no longer render invented coursework. This was Case B — the repository has **no source of academic progress at all**: subject and semester reads return `{}` (`API-1`), no route lists assignments (`API-3`), and `Subject.progress` and `User.streak` are declared, defaulted to 0 and never written anywhere (`PROG-1`). So the fabricated values were replaced with an honest unavailable state rather than wired to a field that would always read zero.

One element had a real source and now uses it: the greeting shows the name `/auth/me` returns, and no name at all when unknown. Closing it also surfaced the same fabrication on two pages the entry never named, registered as `FE-10` rather than folded in silently.

**`FE-10` closed on 2026-08-15.** `SubjectDetailsPage` and `AssignmentWorkspace` no longer carry invented coursework. Case B again: `GET /subjects/:id` still returns `{}`, no route lists assignments, and progress is still computed nowhere — so the same honest-unavailable pattern was applied rather than a second one invented. The entry named the assignment list and `progress: 35`; the same page also invented a course code, a due date, a graded result, a support library and a claim that the student had struggled with a quiz they never took. That was absorbed rather than deferred, because unlike `FE-7`'s overflow it sat inside a page the entry already named.

One value had a real source: the subject id came from a hardcoded ObjectId, so every assignment uploaded from any subject page attached to one fixed subject. It now comes from `useParams()`. The trace also found `GET /lectures` working and unused by the frontend, registered as `FE-12` rather than wired in — connecting it is a feature, not the removal of a fabrication.

**`DOC-1` closed on 2026-08-15.** The two superseded status documents this suite was written to replace are deleted, and the four documents that referred to them were repaired in the same pass. What they got wrong is preserved above, under a heading that now says they are gone.

**`DOC-3` closed on 2026-08-15.** The nine project-memory documents that remediation had made inaccurate now describe the repository as it is. Each correction traced to a closed item — `FE-1`, `TEST-1`, `AI-2`, `AI-3`, `DEP-1` — rather than to a claim that was ever wrong when written. Two documents had been contradicting themselves, carrying a corrected section and an uncorrected one; a reader finding the wrong half first had no signal the right half existed. Historical records were left untouched.

**`FE-12` closed on 2026-08-15.** The subject page lists real lectures for the first time. `GET /lectures` had worked since the lecture module was built and the frontend had never called it, so material was uploaded, extracted, chunked, embedded, indexed — and then visible nowhere. Closing the gap took one twelve-line service module and a page that fetches on mount, with loading, error, empty and success states. Two dead links in `LectureCard` were fixed in the same item, because a list of real lectures whose buttons open fabricated ones would only have been half-connected.

**`API-6` closed on 2026-08-15.** The academic hierarchy `User → Semester → Subject → Lecture` can be completed for the first time. Nothing had ever created a `Semester` — the model was read-only in practice — so no subject could hang off one and Google Classroom sync refused every user with a 409. That refusal is deliberate and unchanged; what changed is that its prerequisite can now be satisfied, so the feature became usable without being edited.

The onboarding screen had asked for a semester since it was written and discarded the answer; it now persists it, and signup enters onboarding at step 1 rather than jumping to step 3.

**`API-1` closed on 2026-08-15.** The subject and semester reads are real, and the nine empty-object routes the entry named are resolved: four implemented, five removed. The register's claim that these records were "already maintained by Classroom synchronization" was false and is corrected — sync consumes the hierarchy, `API-6` created the path that produces it.

**`API-2` closed on 2026-08-15.** One envelope: `{ success: true, … }` and `{ success: false, message }`. The register described two incompatible shapes; there were three, and the third — chat's `error` key — was invisible to users because every frontend error path reads `message`. Standardizing fixed that defect as a side effect. No frontend change was required, which is the evidence the right envelope was chosen.

**`FE-13` closed on 2026-08-15.** Manual subject creation is reachable from the semester overview. The backend had been complete since `API-6` closed the same day; this was purely the missing surface, and no backend file changed.

**`BE-3` closed on 2026-08-15.** The error, validation and logging mechanisms exist in one form again. All ten gateway controllers use `catchAsync` and the central error middleware; none writes its own error response or logs to the console. The entry named four modules and one of them — video — had already been brought into convention by earlier work and never updated.

**`FE-9` closed on 2026-08-15.** The frontend linter runs. It had never executed: the config was written for ESLint 9 while 8.57 was installed, and once that was aligned two further faults surfaced — a react-hooks config shape that exists in no release, and no JSX awareness, which made the first successful run wrong about sixty files.

**`BE-1` closed on 2026-08-15.** Every live backend module now realizes the convention: business logic in the service, request concerns in the controller, authorization in the controller above the logic it guards. The entry described seven modules needing work; verification found three, because video was already conformant and `API-6`/`API-1` had implemented semester and subject. `BE-3`'s claim to have largely resolved this was checked and found false — it unified mechanisms and moved no logic.

**`BE-2` closed on 2026-08-15.** One client now owns the gateway → AI service boundary: one address, one timeout policy, one retry policy, and a streaming method for chat. Four mechanisms crossed it before, not the three the register recorded — the summary path used native `fetch`, whose silence on 5xx was a real defect rather than a stylistic difference.

**Next item: `SEC-10`** — the AI service authenticates no inbound request, found while tracing that boundary.

---

# Post-Documentation Remediation

This is not a numbered phase. The phase numbering above reconstructs development history and ends at 10; this section records work done after the documentation suite was written, against the register rather than against a feature plan.

Still no version control (`DEP-1`), so this section and the register are the only record that any of it happened.

## Completed

| Item | Was | Now |
|---|---|---|
| **SEC-1** | Video list handler queried with no filter; every user received every user's videos | Scoped to the requester; single-video, status and transcript routes resolve ownership first |
| **BE-4** | Transcript edits wrote a `transcript` field absent from the schema, silently discarded by Mongoose strict mode | Writes to `TranscriptSegment`, validated, with the previous segments restored if the replacement fails |
| **SEC-3** | Six routes across quiz, flashcard and assignment checked authentication and never ownership | All six resolve an owner through the parent chain; a shared helper performs the traversal |
| **AI-4** *(partial)* | No path existed to re-index anything | A transcript edit queues a background re-index against a new overwrite-mode route; lectures and bulk rebuild remain unbuilt |
| **AI-1** *(partial)* | `lecture_id` carried video ids, with no way to express video scope | A canonical `video_id` filter runs schema → chat → chain → reranker → retriever, and video chat sends it; the `lecture_id` duplicate is retained for compatibility |
| **SEC-2** *(2026-08-05)* | `/uploads` was an `express.static` mount, the **first** middleware in `app.js`, ahead of helmet, cookies, rate limiting and every auth check; all uploaded material was public to anyone with the URL | An authenticated route resolving each file back to its record and comparing owners; the AI service authenticates with a shared token |
| **SEC-6** *(2026-08-05)* | No repository-level ignore file; a `git init` would have committed two live secrets files, every upload, the local database and both dependency trees. The template shipped `supersecret` / `superrefreshsecret` as session signing secrets | A root `.gitignore` verified through git's own matcher; template secrets emptied so they fail loudly; a leaked token removed from `.claude/settings.json` and rotated |
| **TEST-1** *(2026-08-06)* | Nine asserting suites existed, but nothing discovered or scheduled them: a developer had to know nine filenames, two working directories and which interpreter had the packages. Six more suites already qualified and had simply never been inventoried | `node tests/run.mjs` runs 15 suites — 781 assertions, ~80s (16 and 803 after `SEC-4`) — with grouped output, non-zero exit on failure and requirement-based skipping. An inventory of all 42 scripts reassigned the residue: 14 end-to-end to `DEP-5`, 13 scratch to `MAINT-1` |
| **SEC-5** *(2026-08-06)* | Refreshing minted a new access token and left the refresh token untouched, so a stolen one stayed valid for seven days and was indistinguishable from legitimate use | Single-use refresh tokens: the presented one is retired with `usedAt`, a replacement is issued, and replaying a retired token revokes every token for that user. A random `jti` keeps each one distinguishable |
| **SEC-4** *(2026-08-06)* | `passwordHash` carried no `select: false`, so every query returned it — including `protect`, which loads the full user on every authenticated request and left the credential on `req.user` for the whole request | Excluded by default; `loginUser` is the one caller that opts back in. A latent exposure rather than a live leak: both auth responses already enumerated their fields |
| **TEST-5** *(2026-08-06)* | `SEC-2`'s constant-time guard searched the route source for `timingSafeEqual`, which the comment above the function also contains. Deleting the real call left all seven backend suites passing | The guard is behavioural: it spies on `crypto.timingSafeEqual` and asserts the comparison goes through it. All 43 source assertions audited; the other 42 proved specific enough to leave alone |
| **DEP-2** *(2026-08-09)* | `requirements.txt` declared 11 packages while `app/` imported 20; five were named nowhere and three were satisfied only as accidental transitive dependencies. Four more were pinned behind the versions in use, and the lock was a stale UTF-16 snapshot of a development environment | 21 pinned direct declarations covering every import, and a UTF-8 lock frozen from a clean install of them. Verified by building a throwaway environment from `requirements.txt` alone: install succeeded, `pip check` clean, `import app.api.chat` succeeded, all five `ai-service` suites passed against it |

## What was added

Ownership for records that inherit it — quizzes and decks through their lecture or video, assignments through subject and semester — is resolved by `backend/src/utils/ownership.js`. It fails closed: an owner that cannot be resolved is refused rather than treated as public.

Transcript re-indexing reuses the existing ingestion pipeline through `POST /api/v1/video/revectorize` and a second job type on the existing video queue. No new queue, no new worker.

A `transcriptIndexStale` flag on the video document records that indexed passages are behind the stored transcript. It is set by an edit and cleared only by a re-index that provably succeeded.

## What was added for SEC-2

Uploaded files carry no owner of their own, so `backend/src/utils/uploadOwnership.js` resolves one from the record that stored the file — lecture and video by their own `uploadedBy`, assignment through the subject and semester traversal the existing helper already performs. It fails closed in the same way: a file on disk with no record behind it has no owner and is refused, by students and by the AI service alike.

`backend/src/routes/uploads.routes.js` replaces the static mount. It authenticates two kinds of caller and refuses everything else:

| Caller | Credential | Check |
|---|---|---|
| Student | Session cookie, or bearer header | Must own the file |
| AI service | `X-Service-Token` header | Trusted internal caller |

The AI service has no session and cannot have one — it holds no credentials and makes no authorization decisions. A shared token (`AI_SERVICE_TOKEN` on the gateway, `GATEWAY_SERVICE_TOKEN` on the AI service) lets it fetch without one. This does not weaken the ownership model: the gateway already decided the file could be processed when it enqueued the job. Express remains the security boundary. **An unset token disables the service path rather than opening it**, so misconfiguration breaks ingestion and never authentication.

The token is compared with `crypto.timingSafeEqual`, and the requested filename is reduced with `path.basename` and compared back to the original, so a traversal attempt is refused outright rather than silently serving a different file.

On the AI service side the change is two lines of behavior: a setting in `llm_settings.py`, and the header attached in `pdf_loader.py` — the single point where both the lecture and the assignment path fetch a stored document.

Video ingestion was untouched at the time: the AI service read video from the filesystem by absolute path, so it never crossed this route. `ARCH-3` closed that gap on 2026-08-24 and video now goes through the same authenticated route as documents, with the same service token.

## What was added for SEC-6

A root `.gitignore`, written as named groups rather than broad globs so that what is excluded can be audited by reading it. It covers secrets, both dependency trees, uploaded material, the local database, build output, logs, editor state and temporary files.

Two decisions in it are worth knowing:

**`backend/uploads/` keeps a `.gitkeep`.** The directory contents are ignored, but the directory itself is not. Video upload uses multer's `diskStorage`, which does **not** create its destination — so a fresh clone without that directory fails on the first video upload. Lecture upload creates it on demand; video upload does not.

**The root verification scripts are deliberately not ignored.** Sample media, captured process output and saved request payloads are excluded, but the ad-hoc `*.py` and `*.ps1` scripts and the small PDF fixtures they read are kept, because at the time they were the project's only verification. That reasoning has since expired: 18 registered suites now carry it, and `TEST-1` closed on 2026-08-06 having established that 13 of those root and `ai-service` files are scratch with nothing to register. Removing them is `MAINT-1`.

`backend/.env.example` no longer ships usable session secrets. `JWT_SECRET` and `JWT_REFRESH_SECRET` are empty, which fails loudly — `jsonwebtoken` throws `secretOrPrivateKey must have a value` on the first sign-in. No runtime change was needed to get that behaviour; it was verified rather than assumed.

**A leak was found while doing this work.** The SEC-2 service token was sitting verbatim in two permission entries in `.claude/settings.json` — a shared project file that would have been committed. It was written there during the SEC-2 session by passing the token as a literal in a shell command. The entries were removed and the token rotated in both environment files. Nothing was ever committed, so no exposure occurred; the ordering in the register — ignore rules **before** `git init` — is what kept it that way.

## What was added for TEST-1

Two files, both new, no existing file touched: `tests/registry.mjs` lists the suites, and `tests/run.mjs` runs them.

The runner **executes each suite as its own process and treats its exit code as authoritative**. It reads the `PASS`/`FAIL` counts back out of the suite's own output for the summary, but never for the verdict — a suite that crashes before printing a line still fails, because its exit code says so. It asserts nothing itself and duplicates no part of any suite, which is what keeps all nine standalone and individually runnable exactly as their headers document.

Requirements are probed once per run, and an unmet one **skips with its reason and remedy** rather than failing or being silently dropped: the gateway's dependencies, `git` for the SEC-6 suite, a Python interpreter, and the AI service's imports. That last probe imports `app.api.chat` — the module the Python suites import — so it fails exactly when they would.

One correction to what was previously recorded here: the two `ai-service` suites were described as unable to run until `DEP-2` is fixed. They run and pass against the existing `ai-service/.venv`. `DEP-2` meant a *clean install from the dependency files* failed, which is a narrower claim — and since 2026-08-09 that install succeeds too.

Adding a suite is one entry in `tests/registry.mjs`. That file's header states the bar — assert, exit non-zero, need no infrastructure — and states why the ~40 original scripts cannot be registered: they always exit 0, so a runner cannot tell success from failure.

## Verification suites

All run without MongoDB, Redis, Qdrant or the AI service — every dependency is stubbed. Since 2026-08-06 they are run together by `node tests/run.mjs` rather than by hand.

| Suite | Covers |
|---|---|
| `backend/test_video_ownership.js` | SEC-1 — updated, one assertion retargeted to the new write path |
| `backend/test_ownership_enforcement.js` | SEC-3 — new |
| `backend/test_transcript_integrity.js` | BE-4 — new |
| `backend/test_transcript_reindex.js` | AI-4 — new |
| `backend/test_chat_video_scope.js` | AI-1 plumbing — new |
| `backend/test_upload_access.js` | SEC-2 — new |
| `backend/test_secret_hygiene.js` | SEC-6 — new. Needs git on the path; creates a throwaway repository in the temp directory and deletes it |
| `ai-service/test_video_scope.py` | AI-1 retrieval — new |
| `ai-service/test_chat_filters.py` | Extended for the `videoId` filter |

Each regression assertion was run against the pre-fix source to confirm it fails there. That step found three assertions in the SEC-3 suite that passed vacuously — `indexOf` returns `-1` when a guard is absent, and `-1` sorts before everything — which were fixed and re-proved.

The SEC-2 suite was proved the same way, in two passes: restoring the `express.static` mount fails its four pipeline-ordering assertions, and removing the ownership comparison from `serveUpload` fails four more with a 200 where a 403 belongs. It uses the same `appearsBefore` guard against vacuous passes.

The SEC-6 suite was proved in four passes: deleting the root `.gitignore`, restoring the old template secrets, planting a live token in a tracked document, and re-planting it in `.claude/settings.json`. Writing it also caught **two vacuous passes in itself** — the placeholder-creation loop overwrote the very `.gitignore` under test, so every rule reported absent while every "is NOT ignored" assertion passed trivially; and the secret scanner parsed no lines at all, because JavaScript treats `\r` as a line terminator so `.` never matched a CRLF value. The second was caught only by an explicit "at least one live secret was found to search for" guard. Both are fixed and re-proved.

All forty-four now run from one command and pass together: 2283 assertions, exit 0.

**`SEC-9` was proved the same way, and the injection was decisive.** Removing both ownership checks from `chat.controller.js` fails 23 of the suite's 47 assertions and exits 1; the file was restored and verified byte-identical by hash, and the suite returned to 47 passing. The failures are the ones that matter — another user's lecture and video both readable, an unknown id opening a conversation, an ownerless record treated as public, and a client-supplied `videoId` widening the scope.

**`DEP-2` was proved by injection too.** Deleting the `faster-whisper==1.2.1` line from `requirements.txt` — a package `app/services/video_service.py` imports — fails `test_dependencies.py` with `import faster_whisper has no line in requirements.txt` and exits 1. The file was restored and verified byte-identical by SHA-256, and the suite returned to 28 passing. The suite reads imports out of the abstract syntax tree rather than matching source text, and an unrecognised import maps to itself rather than being skipped, so a new dependency cannot pass by being missing from the translation table. Its anti-vacuity guards assert that the corpus is non-empty and that at least 20 files were parsed, because a scanner that scans nothing reports no problems.

**`DEP-3` was proved by restoring the original defect exactly.** The mutation was not an arbitrary edit: the guard was deleted and the literal `"ffmpeg"` put back in the command, reproducing the pre-`DEP-3` code. `test_ffmpeg_dependency.py` failed 8 of its 19 assertions and exited 1, and the reported error was the illegible one the register described — `[WinError 2] The system cannot find the file specified`, naming neither FFmpeg nor video. `app/services/video_service.py` was restored and verified byte-identical by SHA-256 (`1e4bb9e6…c0a9ec`, 7700 bytes), and the suite returned to 19 passing.

Two properties make it fail rather than pass vacuously. The absent case is discriminated **by exception type** — deleting the guard does not make the call succeed, it makes it raise `FileNotFoundError` instead of `RuntimeError` — so the assertion cannot hold with the guard gone. The present case is proved **by side effect**: a stand-in executable named `ffmpeg` is placed in a temporary directory that is the only entry on `PATH`, and it writes a sentinel file when run. That sentinel is reachable only through the resolved path, which is what proves the resolution is used rather than discarded. Notably the bare-name version fails this case too, because Windows `CreateProcess` does not apply `PATHEXT` to an unresolved command name and never finds the stand-in.

**`AI-3` was proved by four mutations, and one of them proved nothing — which is itself the finding.** Restoring the unconditional PDF loader collapsed a three-slide deck to one document and failed 3 assertions. Ignoring Docling's slide provenance failed 6. Dropping the extension in `lecture.controller.js` — the original defect — stored a PPTX as `.pdf` and failed the controller assertion. Every file was restored and verified by SHA-256.

The fourth mutation, restoring the hardcoded `.pdf` temporary-file suffix, **failed nothing**: Docling detects format from content, so the suffix is not load-bearing. It is kept truthful as a defensive measure, and the register says so rather than implying a guarantee the tests do not provide. A mutation that does not fail is worth recording — it marks the difference between code that is defended and code that merely looks defended.

**`DEP-4` was proved by mutating the one decision the whole design rests on.** Replacing canonical EJSON with `JSON.stringify`/`JSON.parse` in `scripts/backup.mjs` failed exactly **6 of 71** assertions and exited 1 — `_id` and `uploadedBy` returning as strings instead of `ObjectId`, `createdAt` as a string instead of `Date`, and the `Binary` payload as an object literal. Nothing else moved, which is the discrimination that matters: the failure names the defect rather than collapsing the suite. The file was restored and verified byte-identical by SHA-256 (`7b832603…b9674`, 12082 bytes) and the suite returned to 71 passing.

That mutation is the realistic one. A backup serialized with `JSON.stringify` writes files that look perfectly reasonable in a text editor, restores without error, and leaves every cross-collection reference pointing at a string that no longer matches the `ObjectId` it names — so every restored record silently appears unowned. It is a backup that fails only when it is finally needed.

**Proving the runner found a defect in a suite.** Removing `crypto.timingSafeEqual` from the uploads route — a real timing-attack regression — left all seven backend suites passing, because the `SEC-2` guard matched the word in the comment above the function rather than in the code. Deleting the ownership comparison instead produced the expected four failures and exit 1, matching what was predicted for that regression above. The first finding became `TEST-5` and was closed the same day; re-injecting the identical regression afterwards fails the suite with `0 calls — a plain === or Buffer.equals leaks timing`. Every injected defect was reverted and each file verified byte-identical by hash.

## Known gaps carried forward

| Gap | Where it is tracked |
|---|---|
| A cleared transcript leaves its old passages indexed | `AI-4` |
| An edit landing mid-re-index is flagged, not re-queued | `AI-4` |
| `lecture_id` still carries video ids | `AI-1` |
| Chat verifies no ownership on `:lectureId` | `SEC-9` — registered 2026-08-06, **closed 2026-08-09** |
| `lecture.service.js` reads `uploadedBy` unguarded, yielding 500 instead of 403 | `BE-10` — registered 2026-08-06 |
| A `SEC-2` guard matches its own comment, so it holds with the defect present | `TEST-5` — registered and closed 2026-08-06 |

**Configuration requirement, new as of SEC-2.** `AI_SERVICE_TOKEN` (gateway) and `GATEWAY_SERVICE_TOKEN` (AI service) must be set to the same value or **every lecture and assignment extraction fails with 401**. This is deliberate — an unset token closes the service path rather than opening it — but it means an existing environment does not keep working until both are set. Both are set locally; `ai-service/.env` was created for the purpose and is the second live secrets file in the tree. Both files are now covered by the root ignore rules.

**Deployment check, not code.** Video chat now filters on `lecture_id` **and** `video_id`. Chunks indexed before `video_id` was preserved into the payload would carry only the former and would match nothing. Before deploying, query Qdrant for points with `source_type == "video"` and no `video_id`; if any exist, re-index them through the route added for AI-4.

**Two defects found while working, registered on 2026-08-06.** Chat opens a conversation on any `:lectureId` without verifying ownership — retrieval stays user-scoped so no content leaks, but the conversation record is unguarded (`SEC-9`, closed 2026-08-09). And `lecture.service.js` calls `lecture.uploadedBy.toString()` with no null guard, so a record predating the field returns 500 rather than 403 (`BE-10`, still open). Neither belonged to the item being worked. They sat here unregistered for a day, which is exactly how a finding gets lost.

---

# What Remains Unbuilt

Carried from [00 — Project Overview](../architecture/00-project-overview.md#current-project-status), stated as status rather than plan:

| Item | Status |
|---|---|
| Assignment guidance | Endpoint exists with an empty body |
| Notes generation | Chain and prompt exist; no endpoint |
| Semester, subject, notification read surfaces | Routes registered, returning empty responses |
| Analytics | Client stub only; no backend, model, or surface |
| YouTube ingestion | Routed; cannot succeed |
| Video summaries, quizzes, and flashcard decks | Fields defined; no generating route |
| Cross-lecture retrieval | Supported by the pipeline; unused by the application |
| Automated tests | Partial. 17 asserting suites, run together by `node tests/run.mjs`. No framework, no coverage, nothing invokes it automatically |
| Deployment, CI, containerization | None |
| Version control | None |

---

# Observations on the Phase Structure

Three patterns are worth recording, because they explain characteristics visible throughout the codebase.

**Depth-first, not breadth-first.** Phases 4 through 8B built the retrieval pipeline to a high standard — reranking with fallback, versioned prompts, deterministic identity, atomic rollback — before several basic surfaces existed. This is why [08 — AI Pipeline](../architecture/08-ai-pipeline.md) describes a rigorously engineered system while [06 — Frontend](../architecture/06-frontend.md) describes one that is substantially mocked.

**Later phases are better engineered.** The Classroom work in phases 9A and 9B is the most careful in the repository: encrypted credentials, error classification, idempotency, partial-failure semantics. The unnumbered features built afterwards are the least careful — all logic in controllers, hardcoded service addresses, no ownership checks. Quality does not correlate with recency in the way one might expect, which suggests the unnumbered work was done under different constraints.

**Scaffolding was created ahead of implementation.** Routes returning empty responses, empty service files, a schema for assignment solutions, unused model fields, and stub API clients were all put in place for work that did not follow. This is why the file layout consistently suggests more completeness than the code delivers, and it is the single most misleading characteristic of the repository for a new reader.

**Security defects were found and fixed mid-project.** Phases 8C and 8D exist because retrieval initially searched across all users and chat history was initially shared process-wide. Both were corrected, and both corrections are guarded by verification scripts that document the original defect. This is the strongest evidence in the repository of deliberate engineering discipline — and it stands in contrast to the ownership checks still missing from the quiz, flashcard, and assignment modules described in [Feature 09 — Authentication](../features/09-authentication.md#authorization-model).
