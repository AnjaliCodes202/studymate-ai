# Technical Debt

## Status

**Consolidated register.** Every item below was identified while writing the twenty-one preceding documents and re-verified against the repository before being recorded here.

Two findings were corrected during verification and are recorded in their accurate form rather than as originally noted:

- Video listing is worse than first documented — it returns **every user's videos**, not merely unverified ones.
- Transcript editing does not merely fail to reach indexed content; it writes to a field that **does not exist on the schema** and is silently discarded.

No previously-noted finding was found to be false.

**Remediation session, 2026-09-27 (sixth).** `PROG-1` was implemented, verified, and closed. The `Subject.progress` is now dynamically computed at runtime based on the ratio of 'parsed' assignments to total assignments. User streaks are managed by a new `lastActiveDate` tracker in the `User` schema, updated via four active study endpoints (`submitQuiz`, `uploadAssignment`, `getLecture`, `streamChat`).

**Remediation session, 2026-09-27 (fifth).** `SEC-7` and `TEST-4` were implemented, verified, and closed. Rate limiting on credential endpoints now enforces a strict `trust proxy: 1` boundary in Express to prevent `X-Forwarded-For` spoofing bypasses. A regression test for retrieval accuracy (`test_retrieval_accuracy.py`) was also introduced and greenlit, bringing the full suite to 51 passing suites.

**Remediation session, 2026-09-27 (fourth).** `DB-7`, `API-3`, and `API-4` were implemented, verified, and closed. Unused `classroomConnected`, `summary`, and `notes` fields were removed from models. `quizSchema` and `flashcardSchema` now require exactly one parent reference. A `/assignments` route was added to list assignments filtered by owner. Ambiguous 404 error messages for Quizzes and Flashcards were distinguished depending on whether the lecture was missing or just lacked a structured summary.

**Remediation session, 2026-09-27 (third).** `DB-4`, `DB-5`, and `DB-8` were implemented, verified, and closed. `migrate-mongo` was installed to support database migrations, a TTL index was added to the `Token` schema to purge expired refresh tokens, and a compound unique index was added to the `Semester` schema.

**Remediation session, 2026-09-27 (second).** `AI-9`, `AI-10`, and `FE-11` were implemented, verified, and closed. Chunk sizes are now centrally managed in `llm_settings.py`, dead prompt versions/chains for 'notes' and 'explain' were removed, and the hardcoded fallback ObjectId was removed from `FlashcardDeck` and `LectureSummaryPage`. Missing lecture ID cases are gracefully handled. The regression suite has run and all suites passed.

**Remediation session, 2026-09-27.** `AI-9a`, `AI-5`, `AI-6`, and `AI-8` were implemented, verified, and closed. A `purge_source` function was added to clear data from Qdrant, default ingestion behavior was updated to overwrite, the dead reranking flag was removed, and the dead guidance endpoint was deleted. The regression test suite remains stable.

**Remediation session, 2026-08-04.** SEC-1, SEC-3 and BE-4 were implemented, verified and deleted from this register. AI-1 and AI-4 were partly addressed and their entries rewritten to describe only what remains. One original finding was contradicted by the code during that work — AI-1's claim that video content was unreachable through chat — and its entry now records the correction. Forty-five verification suites guard this work — 2305 assertions, all runnable with no infrastructure, all run by `node tests/run.mjs`. `TEST-1` closed once an inventory of all 42 scripts showed nothing further could be migrated: 14 end-to-end scripts need a running stack (`DEP-12`, unblocked by `DEP-5`) and 13 are scratch with nothing to register (`MAINT-1`). What was built and which suite proves it is recorded in [`development/phases.md`](development/phases.md#post-documentation-remediation).

**Remediation session, 2026-08-05.** SEC-2 was implemented, verified and deleted from this register. Uploaded files are now served by an authenticated, ownership-checked route, and the AI service fetches documents with a shared service token. One Critical item remains: `DEP-1`.

**Remediation session, 2026-08-05 (second).** SEC-6 was implemented, verified and deleted. A repository-level ignore file now exists, and the environment template no longer ships usable session secrets.

That work found a leak the register had not recorded: the SEC-2 service token was embedded verbatim in two permission entries in `.claude/settings.json`, a **shared, would-be-tracked** project file. It was written there during the SEC-2 session by passing the token as a literal in a shell command. The entries were removed and the token rotated in both environment files. Nothing was ever committed — the project is still not under version control — so no exposure occurred, but it is exactly the class of leak SEC-6 exists to prevent, and it happened while SEC-6 was still open.

**Remediation session, 2026-08-06.** `DEP-1` was deferred by decision — version control will be initialized manually once development stabilizes — so `TEST-1` was taken next. A runner now aggregates the suites. `TEST-1` was narrowed rather than closed at this point; it closed later the same day, in the third session below.

Three defects were recorded that the register had not carried. Two had been sitting in [`phases.md`](phases.md#known-gaps-carried-forward) as "unregistered" since 2026-08-05 — they are now `SEC-9` and `BE-10`. The third, `TEST-5`, was found while proving the runner catches regressions: deleting the `crypto.timingSafeEqual` call that `SEC-2` depends on, and watching all seven backend suites pass anyway.

That last one is worth stating plainly. The register's testing items have until now described the *absence* of verification. `TEST-5` was the first entry describing verification that exists, is trusted, and does not work — which is worse than the absence, because nobody thinks to check it.

**Remediation session, 2026-09-13.** SEC-8 was implemented, verified and deleted from this register. The over-broad classroom.announcements.readonly scope was removed, leaving exactly 5 required scopes. 	est_classroom_oauth.js was strengthened to assert exact scopes.

**Remediation session, 2026-08-06 (second).** `TEST-5` was implemented, verified and deleted from this register.

All 43 source-string assertions across the nine suites registered at the time were audited by evaluating each **actual assertion expression** against a comments-only extract of its target file. An assertion that matches prose alone is satisfiable by prose alone. **One did**: the constant-time guard. The other 42 use regexes or literals specific enough that comments cannot satisfy them, and were left unchanged.

The first two audit passes over-reported, at 4 and 5 candidates, because they approximated each assertion with a bare substring rather than reading the expression actually used. `/transcriptIndexStale:\s*false/` is not satisfied by a comment reading "the transcriptIndexStale flag". The lesson generalizes: an audit of assertions has to evaluate the assertions, not a paraphrase of them.

The one real defect was fixed by **behavioural** assertion rather than by stripping comments — the suite now spies on `crypto.timingSafeEqual` and proves the comparison goes through it. A source-text guard can always be satisfied by new text; a behavioural one cannot.

**Remediation session, 2026-08-06 (third).** `TEST-1` was completed and deleted from this register. Six suites that already asserted and exited non-zero were registered with the runner, bringing it to **15 suites and 781 assertions in about 80 seconds**. Each of the six was proved to fail against a targeted injection before being accepted, and every injected file was restored and verified byte-identical by hash.

An inventory of all 42 scripts established that no further migration is possible, and reassigned the residue. The register's claim that the ~40 originals "never exit non-zero" was **false for six of them** — they use the identical `check()`/`FAILS`/exit pattern as the nine and pass with no infrastructure. They had never been registered because nobody had inventoried them; the claim was generalized from a sample. The remaining 27 are 14 end-to-end scripts that need a running stack (`DEP-5`) and 13 utilities and scratch files with nothing to register (`MAINT-1`). See [`testing.md`](testing.md#status) for the three-tier classification.

**Remediation session, 2026-08-06 (fourth).** `SEC-4` was implemented, verified and deleted from this register. `passwordHash` now carries `select: false`, and `loginUser` is the single caller that opts back in with `.select('+passwordHash')` — the rule the Google tokens in `classroomConnection.model.js` already followed. `backend/test_password_exposure.js` guards it; the runner is now **16 suites and 803 assertions**.

Two claims in the deleted entry were wrong, and are recorded here because the same mistakes are easy to repeat.

It said to "select it explicitly in the two places that need it". There was **one**. A full inventory of `User` queries found five reads, one create and three updates, and only `loginUser` ever read the hash.

Its Impact said the hash "can reach a response through any handler that returns a user object without projecting fields". No such handler existed. `sendTokenResponse` and `getMe` both enumerate their fields, and nothing serialised `req.user` directly. SEC-4 was a **latent** exposure — a credential riding every authenticated request, one careless handler from disclosure — not a live leak. High severity still stood; the impact statement did not.

**Remediation session, 2026-08-06 (fifth).** `SEC-5` was implemented, verified and deleted from this register. Refresh tokens now rotate on every use: the presented token is retired with a `usedAt` marker, a replacement is issued, and replaying a retired token deletes every refresh token for that user. `backend/test_refresh_rotation.js` guards it; the runner is now **17 suites and 852 assertions**.

Rotation alone was explicitly rejected as insufficient, and the suite demonstrates why. If the thief refreshes first they receive a valid replacement, the owner is bounced to the login page, and the thief keeps rotating indefinitely — so rotation without detection converts a permanent compromise into a permanent compromise plus one confusing logout. Removing the reuse check while leaving rotation intact fails five assertions, one of which reads "the thief would have kept rotating".

A `usedAt` marker was chosen over deleting the retired record because `logoutUser` also deletes, and the two must stay distinguishable: *deleted* means logged out, *retired* means replayed. Overloading `expiresAt` for the same purpose was rejected as a repeat of `AI-1`, where one field carries two meanings.

**A defect not in the entry was found during implementation.** `signToken` builds a refresh token from `{ id }` plus second-resolution `iat`/`exp`, so two tokens signed for the same user within the same second are byte-identical. Since the store is keyed by token value, rotation would have retired and re-issued the same string — and a legitimate second refresh would then have been read as a replay and revoked every session the user had. A random `jti` now makes each refresh token unique. Removing it fails eight assertions, including "the replacement can itself be refreshed [Refresh token reuse detected]". The rotation was unshippable without it.

**Remediation session, 2026-08-09.** `SEC-9` was implemented, verified and deleted from this register. Both chat handlers now resolve the owner of the id in the route and refuse when it is not the requester's. `backend/test_chat_ownership.js` guards it; the runner is now **18 suites and 899 assertions**.

The fix reuses `utils/ownership.js` unchanged — `resolveMaterialOwner` and `isOwnedBy`, the same helpers `SEC-3` introduced. No new middleware, no second ownership mechanism.

**The overloaded route parameter shaped the fix.** `:lectureId` does not always hold a lecture id: the video sidebar posts a *video* id into the same slot, and the history route sends no body, so nothing else names the scope. Resolving the id only as a lecture would have failed closed on the rightful owner of every video — a correct-looking check that silently breaks video chat. The id is therefore resolved as either a lecture or a video, which is what `resolveMaterialOwner({ lectureId: id, videoId: id })` already does. This is the same `AI-1` overload seen from the authorization side, and it is the reason a one-line lecture lookup was not the answer.

A missing record and an unowned one both return 403, so the response does not disclose which lecture ids exist. A record that resolves but carries no `uploadedBy` is refused rather than read as unowned — the same fail-closed rule `utils/uploadOwnership.js` already applies.

**The full runner caught a regression the new suite could not.** Adding the check gave `streamChat` a dependency on the `Lecture` and `Video` models, which `test_chat_video_scope.js` (`AI-1`) did not stub — every request in it was refused before reaching the AI service, and it failed with 0 assertions. The suite was given the two stubs; its 28 assertions are unchanged. This is the argument for running the whole runner rather than the suite just written: the new suite passed on its own throughout.

**Remediation session, 2026-08-09 (second).** `DEP-2` was implemented, verified and deleted from this register. `ai-service/requirements.txt` now declares every package `app/` imports, pinned to versions the service actually runs on, and `requirements-lock.txt` is a UTF-8 freeze of a clean install of it. `ai-service/test_dependencies.py` guards it; the runner is now **19 suites and 927 assertions**.

**The recorded root cause was wrong, and the correction matters.** The entry blamed the UTF-16 lock file for the failure. pip reads UTF-16 through BOM detection — `pip install --dry-run -r requirements-lock.txt` parses it — so the encoding was never why installation failed. It defeats `grep`, `diff` and code review, which is reason enough to fix it, but it is a tooling problem and nothing more. The actual cause was three-part: `requirements.txt` declared 11 packages while `app/` imported 20; the lock had drifted into a stale snapshot of a development environment; and four packages were pinned behind the versions in use. `faster-whisper`, `langchain-community`, `langchain-huggingface`, `langchain-openai` and `langchain-qdrant` were named nowhere, while `pydantic-settings`, `psutil` and `requests` were satisfied only by accident as transitive dependencies of other packages.

**Verified by a real clean install, not by inspection.** A throwaway virtual environment holding only `pip` and `setuptools` was built from `requirements.txt` alone, with nothing installed by hand first. Installation succeeded, `pip check` reported no broken requirements, and `import app.api.chat` succeeded — the last being the honest test, since it is the module the runner probes and the retrieval suites import. All five `ai-service` suites then passed against that environment. The lock was frozen from it; `ai-service/.venv` was never frozen and never modified.

**Freezing the development environment would have shipped a conflict.** `.venv` holds `langgraph` 1.2.6, which `app/` never imports and which conflicts with the pinned `langchain-core` 0.2.43 — `pip check` against `.venv` reports it. It was not adopted. `docling` was kept and pinned despite not being imported: it is declared, installed and heavy, and removing it is dependency pruning rather than repair.

**The first clean-install attempt failed for a reason worth recording.** The throwaway environment was created under the deep scratchpad path, and `numpy`'s bundled OpenBLAS library exceeded Windows `MAX_PATH`. pip reported `OSError: [Errno 2] No such file or directory` on a DLL, which reads like a corrupt package rather than a path-length limit. It was not a dependency conflict, and no version was changed in response — the environment was recreated under a short path and the install repeated. Both the lock header and this note say so, because the next person to regenerate the lock on Windows will hit it.

**Remediation session, 2026-08-10.** `DEP-3` was implemented, verified and deleted from this register. FFmpeg is now declared where an installer will look, resolved before it is used, and reported when it is absent. `ai-service/test_ffmpeg_dependency.py` guards it; the runner is now **20 suites and 946 assertions**.

**Root cause, restated accurately.** The entry said FFmpeg was "invoked as an external command" and "declared in no manifest, template, or documentation". Both were true, and a search confirmed there is exactly **one** live invocation — `extract_audio` in `app/services/video_service.py` — reached only by `POST /api/v1/video/process`. But the entry understated the diagnostic problem: the command name was passed bare to `subprocess.run`, so a machine without FFmpeg raised a naked `FileNotFoundError` (`[WinError 2] The system cannot find the file specified`) that names neither FFmpeg nor video. The defect was as much *illegibility* as absence of declaration.

**"Check for it at startup" was deliberately not implemented as fail-fast.** Doing so would have refused to start `chat`, `summary`, `flashcards`, `quiz`, `assignment`, `lecture` and `retrieval` — seven of eight routers that never touch FFmpeg — over a dependency none of them use, contradicting Core Principle 4. The startup probe therefore **logs a warning and returns**; the hard failure lands on the one operation that genuinely cannot proceed. This is a considered narrowing of the recorded fix, not an omission.

**The check is load-bearing, not decorative.** `ffmpeg_path()` returns `shutil.which("ffmpeg")`, and `extract_audio` executes *that resolved path* rather than the literal name. A guard whose result is discarded can be deleted without any test noticing; this one cannot, because deleting it also removes the value the subprocess runs. Resolution happens per call rather than at import, so installing FFmpeg does not require a service restart.

**One claim in the entry was contradicted by the dependency graph.** FFmpeg's absence does not disable transcription wholesale: `faster-whisper` decodes through PyAV (`av==18.0.0` in the lock), which bundles its own FFmpeg libraries. Only the audio-extraction step shells out to the executable. The scope of the defect was one function, not the transcription engine.

**No `FFMPEG_BINARY` setting was added, deliberately.** It would have looked like Principle 6 hygiene for a value with one call site, and a new setting needs an AI-service environment template to be documented in — which is `DEP-7`, still open. Adding one would have closed `DEP-7` under `DEP-3`'s name.

**Stale `DEP-2` text was corrected in the same pass.** `developer-guidelines.md` still told the reader the AI service's dependencies were incomplete and its lock UTF-16 — false since 2026-08-09, and in the very section `DEP-3` had to edit. Left alone it would have contradicted the FFmpeg instructions sitting beside it.

**Remediation session, 2026-08-15 (twelfth).** `BE-2` was implemented, verified and deleted from this register. Every gateway call to the AI service now goes through `services/ai/ai.client.js`, including the chat stream. `backend/test_ai_boundary.js` guards it; the runner is now **33 suites and 1733 assertions**.

**The entry said three patterns; there were four.** It missed that the summary path used native `fetch` rather than axios — and that mattered more than the count. `fetch` does not reject on a 5xx, so a failing AI service arrived at the controller as a parsed body and was caught only by a `status !== 'success'` check. Through the shared client a 5xx rejects, and is converted to the same `AppError` with the same message and the same 500, so nothing the caller sees changed.

**Two of its claims had already decayed, and `BE-1` is why.** It said quiz, flashcard, summary and assignment all "hardcode a local address". By the time `BE-2` was taken, quiz and flashcard read `AI_SERVICE_URL` — `BE-1` introduced those constants an hour earlier while moving their logic into services. The reliability half of the claim stood; the addressing half was true only of the assignment worker and the summary call.

**A fifth inconsistency the entry never mentioned:** the default address disagreed. `chat.service.js` defaulted to `localhost:8000` while everything else used `127.0.0.1:8000`. On a machine resolving `localhost` to IPv6 first, against a uvicorn bound to IPv4, chat would fail while every other feature worked. One `baseURL` now settles it.

**Retry became discriminating, which it never was.** The client retried *every* error, so a 400 was sent three more times, slowly, to be told the same thing. It now retries connection failures and 5xx only. The backoff is unchanged and is now **named accurately as linear** — 1s, 2s, 3s; the previous comment called it "exponential-ish", which it has never been.

**Assignment extraction deliberately opts out of client retry.** It runs inside a BullMQ job that already retries, so retrying in the client too would turn 3 job attempts into 9 requests. It passes `retry: false` and still rethrows, so BullMQ's semantics are untouched. The suite asserts both the single attempt and the rethrow — an opt-out nothing checks is an opt-out that quietly stops working.

**Streaming goes through the boundary rather than around it.** `aiClient.stream()` returns the raw axios stream and disables **retry**, because reissuing a request whose bytes the student may already be reading would restart the answer mid-sentence. It originally disabled the timeout as well; the hardening pass below measured that decision and reversed it. Everything downstream — the SSE headers, the byte-for-byte pipe, the event protocol, citation capture and persistence — is unchanged, and `API-2` and `BE-3`'s SSE assertions were run before and after.

**Mutation proof, six of them.** Quiz back to direct axios fails 6 assertions; flashcard 5; summary back to `fetch` fails 5; retrying a 400 fails 5; ignoring `retry: false` fails 2; retrying a stream fails 5. All six files restored and verified byte-identical by SHA-256 (`2680bf12707f204d`, `4b60dd7b4486af26`, `89faeeb3bbb6150b`, `03be915d5cf3bb31`, `5b0dc81284f3da2a`, `7443f1ee8fc30475`).

**One existing suite had to be repointed, and it failed loudly first.** `test_chat_video_scope.js` (`AI-1`) stubbed the `axios` adapter to capture chat's request. Once chat moved onto the client that stub captured nothing, the request left the process, and the suite reported **0 assertions** in the full runner. Its interception now sits on the client; every assertion is unchanged. That failure is the strongest evidence the migration is real — a suite that still passed would have meant chat had not moved.

**What `BE-2` did not do: service authentication.** There is none in the gateway → FastAPI direction and this item did not add any. The investigation traced the token and found it runs the other way — `AI_SERVICE_TOKEN` is what the *gateway* expects on inbound `/uploads` requests (`SEC-2`), and `GATEWAY_SERVICE_TOKEN` is what the *AI service* sends. FastAPI has no `Depends`, no security scheme and no middleware on any of its eight routers, so it will process a request from anything that can reach port 8000. Recorded as `SEC-10` rather than absorbed here.

**Hardening pass, 2026-08-16.** `BE-2` stayed closed; a post-implementation audit found three defects in it, and all three were real. The runner is now **33 suites and 1755 assertions**.

**The retry predicate had a branch that swept in everything unclassified.** It ended `|| error.code === undefined`, so any error with neither a response nor a recognised code was retried three times — request-setup failures, serialization errors, anything an interceptor threw. None of those change on a second attempt. The predicate is now `RETRYABLE_CODES.has(error.code)` alone. The retryable set, the count and the linear backoff are unchanged.

**The streaming timeout was reasoned rather than measured, and the reasoning was wrong.** `stream()` set `timeout: 0` on the belief that axios applies its timeout across the whole response and would sever a long answer mid-token. Probed against the installed axios **1.16.1** on Node 20, over a local server:

| Case | Result |
|---|---|
| Established stream, 400 ms timeout, chunks still arriving at 1.5 s | all 10 chunks delivered, no error |
| Connection accepted, headers never sent, 500 ms timeout | `ECONNABORTED` at 513 ms |
| Same dead connection, `timeout: 0` | still hanging when the probe gave up |

So the timeout guards the connect and initial-response phase only. `timeout: 0` protected nothing and discarded the one protection it had. **The shared default now applies to streams like everywhere else.**

**The first probe measured the wrong dependency and was thrown away.** Written in a scratch directory, its `import axios` resolved to an unrelated axios 0.21.4 rather than the backend's 1.16.1. The numbers happened to agree, which is exactly why it was worth re-running from inside `backend/` rather than accepting them.

**The SSE integration test could never have passed.** Its local server registered `req.on('close', ...)` to clear the interval writing frames — and in Node 20 the *request* stream's `close` fires as soon as the body has been read. The interval was cleared before it wrote anything, headers never flushed, and the suite hung instead of failing. It is `res.on('close', ...)`, the client-disconnect signal. With that fixed the test drives real bytes over a real socket through the real adapter: frames arrive unaltered, token events accumulate to `Gradient descent`, the source event is captured, and `[DONE]` is delivered verbatim.

**Two failures were changed from hangs into reports.** A regression that re-disables the stream timeout used to stall the suite forever — the least useful way for a test to fail. The dead-connection probe is now raced against a bound and reports `still open after 4s — the timeout is disabled`. A response that arrives buffered instead of streamed is asserted before the drain, so it names itself rather than throwing a `TypeError` about `.on`.

**The summary path now logs its cause.** A 500 whose reason exists nowhere is a 500 nobody can diagnose. The client still sees only `Failed to generate summary from AI Service` with the same status — that wording is the contract — but the underlying error, its status and its message are recorded through the structured logger. No credentials or request headers are logged.

**Test cleanup is guaranteed rather than declared.** The adapter and `Quiz.prototype.save` were restored only on the success path, so the one run where restoration mattered — a failing one — was the run that skipped it. Both now unwind from a `finally`, and the suite asserts afterwards that the adapter in force is the one the process started with.

**Mutation proof, three of them.** Restoring `error.code === undefined` fails 1 assertion; re-disabling the stream timeout fails 5, including the bounded hang report; making `stream()` stop requesting a stream fails 2 and names `typeof data = string`. The client was restored and verified byte-identical by SHA-256 (`a677ab8dbcdcf395`).

**Remediation session, 2026-08-15 (eleventh).** `BE-1` was implemented, verified and deleted from this register. Quiz, flashcard and assignment now keep their business logic in services that can be called without constructing a request, and the eight remaining 0-byte module files are gone. `backend/test_module_services.js` guards it; the runner is now **32 suites and 1668 assertions**.

**`BE-3` did not resolve this, and the record now says so plainly.** `BE-3`'s entry claimed it was "largely resolved together with `BE-1`". Verified against the code before starting: after `BE-3` closed, `quiz.service.js`, `flashcard.service.js` and `assignment.service.js` were still **0 bytes**, with every line of generation, scoring, deduplication, storage and queueing sitting in the controllers. `BE-3` unified the error, validation and logging *mechanisms*; it moved no logic. The two items overlapped in the files they touched and in nothing else.

**Half the entry was already out of date, and the suite asserts the corrections.** It named four controller-heavy modules — quiz, flashcard, assignment and **video**. Video was already conformant: a 4 KB service with five exported functions and its own validator. It listed semester, subject and notification as empty stubs behind live routes; `API-6` and `API-1` implemented semester and subject, and `API-1` removed notification's only route. The real remaining scope was **three modules, not seven**.

**What moved, and what deliberately did not.** Into the services: quiz generation, answer stripping and scoring; flashcard deterministic building, AI enrichment, deduplication and the deck projection; assignment file storage, record creation and queueing. **The ownership checks stayed in the controllers.** They decide whether the work below them may happen at all, and moving one under the logic it guards is precisely the inversion `SEC-3` fixed. `test_ownership_enforcement.js` now asserts the ordering *across* the new boundary, and both suites assert the services contain no authorization at all — so the decision cannot quietly become duplicated in two places that then drift.

**Eight empty files were deleted rather than filled.** `assignment.validator.js`, `flashcard.validator.js`, and the whole controller/service/validator sets for `notification` and `user`. The entry's fix line says to delete empty files rather than leave them as false signposts, and inventing content for them would have been the opposite of what it asked. Both models are kept: `notification.model.js` and `user.model.js` are real, and `user.model.js` is what auth reads.

**Two modules were left without a validator, with reasons rather than files.** Flashcard's only input is a route parameter whose absence is already answered by a 404, so a schema would add a second failure mode for one condition. Assignment's two 400 checks are ordered deliberately and one of them is about `req.file`, which multer populates and a body schema cannot see — splitting a single upload contract across two mechanisms, one covering half of it, would make the module harder to read rather than more conventional.

**Mutation proof, four of them, all on logic that was previously unreachable without a request.** Making every answer score as correct fails 4 assertions; leaking `correctOptionIndex` through `stripAnswers` fails 1; making a failed AI enrichment throw instead of degrading fails 2; removing the file-type guard fails 4. All four files restored and verified byte-identical by SHA-256 (`567d97463632863b`, `a0a811e88ba5ce7a`, `358b12ee7c25e34e`, `9b869e9e47c513fb`).

**Two existing suites were updated, and both got stronger.** `test_ownership_enforcement.js` asserted ordering by looking for `Quiz.findOne` inside the controller; it now asserts the ownership check precedes the *call into the service*, which is the same guarantee at the boundary that would actually break. `test_central_mechanisms.js` asserted the enrichment degradation by reading the catch block; it now calls `enrichWithAi` directly and asserts it returns rather than throws. Neither was weakened — both moved from reading source to observing behaviour.

**Remediation session, 2026-08-15 (tenth).** `FE-9` was implemented, verified and deleted from this register. `npm run lint` runs, reads all 55 files, and reports **0 errors**. `frontend/test_lint_runs.js` guards it; the runner is now **31 suites and 1597 assertions**.

**The entry recorded one of three faults.** It said the config imports `eslint/config`, `@eslint/js` and `globals` while ESLint 8.57 is installed and the latter two are undeclared. True — and only the first failure. `eslint/config` is a subpath 8.57 does not export, so the run died before reading a file. Behind it sat `reactHooks.configs.flat.recommended`, **a shape no released version of that plugin has** — v5 exposes the flat config as `recommended-latest`. And behind *that*, the config had no JSX awareness at all.

**The third fault is the one worth remembering.** With the first two fixed, the linter ran and reported **114 problems — about sixty of them false.** `Routes`, `Link`, `Sidebar`, `MainLayout` and every other component referenced only in markup were reported as unused imports, because `no-unused-vars` does not know that `<Routes>` uses the `Routes` binding. `react/jsx-uses-vars` is what marks a JSX-referenced binding as used, and nothing enabled it. **A linter that is wrong about sixty files is not linting**, and had this been accepted at face value the "fix" would have been sixty deletions that broke the application.

**The versions were moved to the config, not the config to the versions.** `eslint.config.js` was already written as ESLint 9 flat config; the mismatch was the installed version. Four devDependencies changed — `eslint` 8.57→9.39, `@eslint/js` and `globals` declared for the first time, `eslint-plugin-react-hooks` 4.6→5.2 — plus `eslint-plugin-react` added for the single rule above. `eslint-plugin-react-refresh` needed no change; its `configs.vite` already existed. Nothing else in the frontend tree was touched. The alternative — rewriting the config for 8.57 — meant abandoning the config the project had deliberately adopted, for an end-of-life version that supports flat config only behind an environment variable.

**No rule was weakened and no `eslint-disable` was added**; the suite asserts both. The Node-context block added for `*.config.js` and `test_*.js` is not a relaxation — those files were being linted as browser code, which is why `require` and `process` were reported as undefined.

**The remaining 48 errors were real and were fixed.** Forty-four unused `React` imports — genuinely unused, because the project builds with the automatic JSX runtime — plus one dead `quizId` and three unused catch bindings, which became optional catch bindings. Removing the imports changed no behaviour; the build was re-run to confirm.

**Three context files were split, and that was the only structural change.** `AuthContext.jsx`, `UserContext.jsx` and `SemesterContext.jsx` each exported a provider *and* a hook, which `react-refresh/only-export-components` refuses because Fast Refresh cannot reload such a file reliably. The hooks moved to `useAuth.js`, `useUser.js` and `useSemester.js` beside them. The alternative was relaxing the rule, which would have left the reload hazard in place. **This does not touch `FE-2`**: the two mock contexts still hold fabricated data and are still read by nothing.

**A case-only filename collision was caught by the build, not the linter.** The split files were first named `authContext.js` beside `AuthContext.jsx`. On Windows' case-insensitive filesystem `./AuthContext` then resolved ambiguously and Rollup picked the wrong module — `"AuthProvider" is not exported`. Renaming them for what they are (`useAuth.js`) removed the ambiguity. Lint passed throughout that mistake; only `npm run build` caught it.

**Mutation proof.** Introducing an unused variable and an undefined reference into `DashboardPage.jsx` makes `npm run lint` exit 1 with both errors, and fails the suite. Restored and verified byte-identical by SHA-256 (`01942ebdf726d5a4`), after which lint exits 0 again.

**One warning is left outstanding, deliberately.** `FlashcardDeck.jsx` has an `exhaustive-deps` finding about a `useEffect` missing `nextCard` and `prevCard`. It is a real question about that component's behaviour, not about the lint setup, and `eslint .` exits 0 with warnings. Resolving it means reasoning about the effect, which `FE-9` is not the item for.

**Remediation session, 2026-08-15 (ninth).** `BE-3` was implemented, verified and deleted from this register. Quiz, flashcard and chat now use `catchAsync`, `AppError`, the shared validator and the structured logger. `backend/test_central_mechanisms.js` guards it; the runner is now **30 suites and 1572 assertions**.

**The measurable outcome: every controller in the gateway now uses the shared mechanisms.** All ten — assignment, auth, chat, classroom, flashcard, lecture, quiz, semester, subject, video — use `catchAsync`, and across all of them there are now **zero hand-written error responses and zero console calls**. Before this session, quiz, flashcard and chat had 18 manual error responses and 8 console calls between them.

**The entry named four modules and one of them was already fixed.** `video.controller.js` used `catchAsync` and `AppError` throughout, with no try/catch and no console — `SEC-1`'s work had brought it into convention and nobody updated the entry. The real scope was three modules, and the suite asserts video's conformance so the claim is checked rather than assumed.

**One deliberate behaviour change, in the generic catch-all only.** Quiz, flashcard and chat each ended with a catch that answered `Server Error` or `Failed to fetch chat history` to *any* unexpected error. Those now reach the central handler, which answers `Something went very wrong!` and logs the real cause. Every **known** failure kept its exact status and message — 404 "Lecture not found or structured summary not generated yet.", 403 "Not authorized to access this lecture", 500 "AI Quiz Generation failed." and the rest are asserted individually. The distinction is the point: an unknown failure is not an operational one and should not be reported as though it were understood.

**One validation moved, and one deliberately did not.** Quiz's `!answers || !Array.isArray(answers)` became `submitQuizSchema` on the route — the rule and the 400 are unchanged, the message gains the `Validation Error:` prefix every other validated route already produces, and the ordering is unchanged because the inline check already ran first.

**Chat's `message` check stayed in the controller, and the reason is a security one.** Middleware runs *before* the handler, so validating the body there would answer 400 to an unauthorized caller who sent no message — reversing the order `SEC-9` established, that authorization is decided before the body is looked at. The shared mechanism is the wrong shape for that one rule, and the entry's own guidance allows documenting why rather than forcing it.

**`streamChat` is the one handler that cannot use `catchAsync`, and the suite asserts that.** Once the SSE stream is committed — headers sent, `text/event-stream`, bytes written — the central handler would call `res.status().json()` on it and sever the answer mid-sentence. So the catch stays and branches: before the stream starts the error goes to the central handler like everywhere else; after it starts the stream is closed and the failure logged. The SSE proxy, its event protocol and its headers are asserted untouched, as `API-2` left them.

**`chat.service.js` uses the module logger rather than the request one**, because a service has no `req`. All three of its console calls sit on the streaming path, where a thrown error cannot reach the central middleware at all — the logging is the only record of them.

**Mutation proof, four of them.** Restoring an inline error response fails 4 assertions; bypassing the shared validator fails 1; removing the `headersSent` branch fails 2; reintroducing a console call fails 1. All four files restored and verified byte-identical by SHA-256 (`fd5ee27026d7c0c0`, `984c9b6716f18a42`, `3166acc076961e85`, `1db67ed7b80718db`).

**Two suites needed updating, and one of them exposed a harness that did not model Express.** `test_chat_ownership.js` invoked handlers as `handler(req, res)` with no `next` — fine while the controller wrote its own responses, impossible once it raised. The harness now supplies `next` and normalizes both delivery paths; every assertion it makes about 403s and 400s is unchanged. `test_response_envelope.js` captured chat's refusal from the controller; the envelope is now produced one layer later, so it renders the raised error through the real handler before inspecting it. Both changes make the suites model the system more accurately than before.

**One residual is left and registered as `BE-11`.** `lecture.service.js` still has a single `console.error`. Lecture was not among the modules `BE-3` named — the register classifies it as convention-following — so it was reported rather than absorbed.

**Remediation session, 2026-08-15 (eighth).** `FE-13` was implemented, verified and deleted from this register. A student can now create a subject by hand from the semester overview. `frontend/test_subject_creation_ui.js` guards it; the runner is now **29 suites and 1508 assertions**.

**The backend was already finished, and that was the whole point.** `POST /subjects` has been implemented, validated and ownership-checked since `API-6` closed earlier the same day, and no interface called it — so a student whose courses do not come from Google Classroom could not create a subject at all. **No backend file changed.** The work was one service function, one modal, and four edits to a page that already had loading, error and empty states from `API-1`.

**The client sends a name and a semester, and nothing else.** `source`, `googleCourseId` and ownership are the server's to decide: it resolves the semester's owner from the session and stamps `source: 'manual'` itself. A client that sent those fields would be attempting to forge Classroom provenance, so `test_service_clients.js` asserts the request body has **exactly** the two keys — not merely that it has the right two.

**Validation was kept deliberately thin.** The modal trims and refuses an empty name before making a pointless request; everything else is the backend validator's, and its message is displayed as it comes back. The suite asserts the modal invents no messages of its own, because a second set of rules would drift from the first. The authoritative rejection is already proved behaviourally by `backend/test_academic_structure.js`.

**The new suite is a source scanner, and says what that costs.** This project has no React testing framework and `FE-13` is not the item that should add one, so the component wiring is read rather than rendered. The header states plainly which parts are covered elsewhere and behaviourally — the request shape by `test_service_clients.js`, the server-side rejection by `test_academic_structure.js` — so the scanner covers only the gap between them. Comments are stripped, for the reason `TEST-5` records.

**It also sweeps for the regression that would undo `FE-3`.** Every file under `features/subject/` and `features/semester/` is checked for a direct `fetch` or `axios` call, and the sweep is itself proved capable of detecting one. Adding a create surface is exactly the moment someone reaches for `fetch`.

**Mutation proof, three of them.** Removing the empty-name guard fails 1 assertion; replacing the service call with `fetch` fails 3, including the sweep; making the client send `source: 'classroom'` fails 1 in the UI suite **and 2 in the client suite**, which is the provenance-forging case caught from both directions. Both files restored and verified byte-identical by SHA-256 (`ed071a2c85093bca`, `a07025725856ac82`).

**Manual subjects are now labelled.** The overview already said "From Google Classroom" for imported subjects and nothing for the rest; it now says "Added by you", so provenance is visible in both directions rather than inferred from absence.

**Remediation session, 2026-08-15 (seventh).** `API-2` was implemented, verified and deleted from this register. Every JSON response the gateway emits now discriminates with `success`, and every error carries its text under `message`. `backend/test_response_envelope.js` guards it; the runner is now **28 suites and 1456 assertions**.

**Scope: the discriminator, not the payload.** `API-2` said "standardize on one envelope", and that is what was done — 12 auth and classroom sites moved from `status: 'success'` to `success: true`, the global handler from `status: 'fail' | 'error'` to `success: false`, and chat's six JSON errors from `error:` to `message:`. **Endpoints that answer with domain fields beside the discriminator — `{ success: true, assignmentId, fileUrl, status }` — were left exactly as they are.** Nesting them under `data` is a breaking payload change the entry never asked for, and `UploadAssignmentModal` polls `res.status === 'parsed'` against precisely that shape. The remaining inconsistency is recorded as `API-7`.

**The entry was wrong about the count, and the third shape was the one that mattered.** It described "two incompatible envelopes". There were three error shapes: `{ status, message }` from the global handler, `{ success: false, message }` from quiz and flashcard, and `{ success: false, error }` from chat. **The chat shape was invisible to users** — all thirteen frontend error paths read `response.data.message`, so every chat refusal displayed a generic fallback instead of its real reason. Fixing the envelope fixed a user-facing defect nobody had registered.

**No frontend file changed, and that was the test of the choice.** Option A won on evidence rather than taste: seven frontend sites read `.success`, **zero** read `status: 'success'`, and eleven client unwraps use `response.data.data`, which is identical under both envelopes. Standardizing on `status` would additionally have collided with `status` as a *domain* field on assignment and lecture payloads.

**A completeness net was added after the first mutation escaped.** The suite captures real responses from five controllers and the real error handler — but auth has four response sites and classroom eight, and a mutation to `refresh` passed unnoticed because only `getMe` was captured. A comment-stripped scan of `src/modules` and `src/middlewares` now asserts no file still emits `status: 'success'`, `status: 'fail' | 'error'`, or an `error:` key holding a message string. **It supplements the behavioural captures rather than replacing them**; the dev-only `error: err` debug object is explicitly exempt and separately asserted to survive.

**Mutation proof, three of them.** Reverting `refresh` to the status envelope fails only the net (1 assertion); reverting `getMe` fails 4 behavioural checks plus the net; restoring chat's `error:` key fails 4; restoring the handler's `status: 'fail'` fails 5. All three files restored and verified byte-identical by SHA-256 (`66be25efa1aa259c`, `6d951a77cfd1f9e6`, `09aba6cc150f344d`).

**`AppError.status` was removed after verifying it had exactly one reader.** It existed only to be copied into the response body. Every other `.status` in the gateway is a domain field or an axios HTTP status.

**Two registered suites asserted the old contract and were updated — one of them unforeseen.** `test_refresh_rotation.js` asserted `body.status === 'success'`. `test_chat_ownership.js` asserted `body.error === 'Message is required'` — that one only surfaced when the full runner failed, which is the argument for running the whole runner rather than the suite just written.

**`BE-3` remains open and is not reduced to a formality.** `API-2` aligned the *shapes*; `BE-3` is about the *mechanisms* — quiz, flashcard, chat and video still catch locally, validate inline and log to the console rather than using `AppError`, the validator middleware and the structured logger. Its impact line ("API error responses are not uniform in shape") is now satisfied, but its actual criteria are not.

**The SSE protocol was not touched.** The gateway proxies the AI service's stream byte for byte, and its `{ type: 'token' | 'sources' | 'done' | 'error' }` events are parsed by `frontend/src/services/chat.service.js`. Only the JSON 502 fallback beside it was converted, and the suite asserts the stream, its headers and its event protocol are unchanged.

**Remediation session, 2026-08-15 (sixth).** `API-1` was implemented, verified and deleted from this register. Four reads are real, five empty-object stubs are gone, and the subject and semester pages show the student's own records. `backend/test_academic_reads.js` guards it; the runner is now **27 suites and 1408 assertions**.

**The entry's second paragraph was false, and this is the correction it was waiting for.** It read: "The semester and subject records are real and maintained by Classroom synchronization — only the read surface is missing." No such records existed, no `semesters` or `subjects` collection existed, and sync could not create either — it refused for want of an active semester nothing could produce. The write path arrived with `API-6` on the same day; **Classroom sync consumes the hierarchy, it does not create it.** The claim told every reader the data was already there, which is why the gap went unexamined for eleven days. It is preserved here rather than in the deleted entry because the lesson is about the register, not about the routes.

**Missing and forbidden return the same 403.** A 404-for-missing / 403-for-not-yours split turns a read into an oracle for which identifiers exist. This follows `SEC-9`, the most recent security decision here, rather than the older lecture and assignment modules which still split the two — a divergence worth knowing about, since the codebase now demonstrably holds both conventions. The subject record is loaded *after* the check passes, so a refused request never has the data in hand to leak.

**Ownership for subjects is resolved through the semester, in the query.** `getSubjectsForUser` reads the user's semester ids first and queries `semesterId: { $in: ... }`, so another user's subject is never loaded rather than being loaded and filtered. `GET /subjects/:id` uses the existing `resolveSubjectOwner`, which fails closed on a subject whose semester has been deleted.

**Malformed identifiers are refused at the boundary, not by a global handler.** The error middleware has no `CastError` branch, so an unvalidated id reaching Mongoose surfaces as a 500. Both `:id` routes now carry a Zod params schema through the existing `validate` middleware — which already passes `req.params` — turning `GET /subjects/machine-learning` into a 400. That path is not hypothetical: the one in-app link to the subject page is a hardcoded slug.

**Five stub routes were removed after three checks each**: no frontend consumer, no registered-suite consumer, and a working replacement where applicable. `/lectures/:id/status/poll` duplicated `/lectures/:id/status`; `POST /lectures/:id/chat` and `POST /videos/:id/chat` were superseded by `POST /chat/:lectureId/stream`; `POST /lectures/youtube` by `POST /videos/youtube`; `GET /notifications` had no replacement because nothing writes a notification.

**`test_auth.js` caught the notification change, and was right to.** It requires every `*.routes.js` to contain `protect`, and a routeless notification router failed that. Rather than weaken a security guard with an exemption or add a `protect` that guards nothing, the file was deleted — it was unmounted and imported by nothing. **The `Notification` model is deliberately kept**: removing it is a separate decision. This is the first time in this sequence that an existing suite has caught a change the author believed was safe.

**The new suite reads three route tables as source rather than importing them.** `lecture.routes.js`, `video.routes.js` and `api.routes.js` reach controllers that construct BullMQ queues, which open a Redis connection at import. Importing them made the suite take between 5 and 120 seconds depending on whether Redis answered, breaking the runner's guarantee that a suite needs nothing running. Comments are stripped before scanning, because the route files now carry comments naming the very paths the assertions look for — the `TEST-5` trap, avoided by the `FE-7` technique.

**Mutation proof.** Deleting the subject ownership check returns another user's subject with 200: 4 assertions fail, exit 1. Dropping `userId` from the semester query does the same for semesters: 3 fail, including the one asserting missing and forbidden are indistinguishable. Both files restored and verified byte-identical by SHA-256 (`d00662cee1fef138`, `2f2b19e76e16fd2b`).

**`Subject.progress` is returned and never rendered.** It exists on every record and is always 0 (`PROG-1`). The scanner now asserts that neither page reads it — a real field that is permanently meaningless is more dangerous than an invented one, because it survives inspection.

**Remediation session, 2026-08-15 (fifth).** `API-6` was implemented, verified and deleted from this register. A student can now create a semester and a subject, which is the first time the academic hierarchy `User → Semester → Subject → Lecture` has been completable by any route. `backend/test_academic_structure.js` guards it; the runner is now **26 suites and 1337 assertions**.

**Google Classroom sync is usable for the first time.** It refused every user alive with a 409 — "Create an active semester before importing" — because nothing could create the semester it required. That refusal is **unchanged and deliberate**: a sync must never invent academic structure, and `classroom.service.js` was not touched. What changed is that the prerequisite it names can now be satisfied. A feature that had been unusable rather than merely incomplete became reachable without editing the feature.

**The onboarding screen was already there and threw its answer away.** `WelcomePage` has always been headed "Step 1 of 3" and always offered semesters 1–8, and every button called `navigate('/connect-classroom')` while discarding its own number. It now persists the choice before advancing, and the highlight follows the selection instead of being hardcoded to `s === 6`. `SignupPage` sent new users straight to step 3, so nobody reached step 1 in the normal flow; it now enters at `/welcome`.

**Two properties are enforced in the service, not left to callers.** Every other semester is deactivated before the chosen one is upserted, so exactly one stays active — `resolveActiveSemester` reads with `findOne({ userId, isActive: true })` and would otherwise pick an arbitrary row. And the write is an upsert on `(userId, number)`, so re-running onboarding reactivates the existing record rather than accumulating duplicates.

**Subject creation checks the parent, because a subject has no owner of its own.** `resolveSubjectOwner` could not be reused — it starts from a subject that does not exist yet — so `resolveSemesterOwner` was added beside it in `utils/ownership.js` rather than a second ownership mechanism being invented elsewhere. Without that check any signed-in user could attach a subject to another student's semester and have it inherit their ownership: the same defect `SEC-3` fixed one level down, on assignment upload.

**Tested against state, not call shape.** The suite replaces the Mongoose methods with a small in-memory collection implementing real update and upsert semantics, then asserts what the store *contains* — how many rows exist, which is active, whose they are. A suite that asserted which arguments a mock received would pass against a service that computed the right call and discarded the result.

**Mutation proof.** Deleting the ownership check lets another user's semester accept a subject: 4 assertions fail, exit 1. Deleting the deactivation step leaves two active semesters: 4 assertions fail, exit 1. Both files restored and verified byte-identical by SHA-256 (`33dc783e1ddc290d`, `462d1cea256f4dad`).

**No subject-creation UI was built, deliberately.** The intended onboarding path produces subjects through Classroom sync, so the flow this item exists to unblock needs none. The backend capability is required regardless — `Subject.source` defaults to `'manual'` and the sparse indexes exist so manual records work — but a frontend client with no caller would repeat exactly what `FE-1` deleted seven of. Manual subject creation still needs a surface; that is `FE-13`.

**Remediation session, 2026-08-15 (fourth).** `FE-12` was implemented, verified and deleted from this register. `SubjectDetailsPage` now shows the student's real lectures for the subject in the URL, fetched through a new `services/lectureApi.js`. **This is the first item in this sequence that added a capability rather than removing a falsehood** — every closure since `FE-1` made the application more honest; this one made it more useful. No backend changed. The runner is now **25 suites and 1277 assertions**.

**The endpoint had worked all along.** `GET /lectures` is ownership-filtered in its own query — `{ uploadedBy: req.user._id }` — and has returned the signed-in user's lectures since the lecture module was built. Nothing in the frontend had ever called it, so uploaded lectures were stored, extracted, chunked, embedded, indexed, and then displayed nowhere. The gap was one twelve-line client module.

**Client-side filtering, deliberately.** The route is not subject-scoped, so the page narrows the result by `subjectId`. Adding a server-side filter would have been cleaner and was rejected: the endpoint is working, not broken, and changing it would have widened a frontend item into the backend. The cost is recorded rather than hidden — see `PERF-4`.

**Wiring real data exposed two dead links in `LectureCard`, and both were fixed as part of this.** Every action navigated to `/lecture/1` — a fixed id belonging to no real lecture — and the quiz button pointed at `/quiz-start`, which is not a declared route at all. Harmless while the card only ever rendered invented lectures; the moment it renders a student's own, clicking it would have opened someone else's lecture or nothing. A feature that lists real material and then navigates to fabricated material is not finished, which is why this sat inside `FE-12` rather than beside it.

**`pages`, not a duration.** The card's second metadata field showed a time, and the `Lecture` model has no duration — it is a document. It now shows the page count, and renders that row only when extraction has produced a number, so a lecture still processing shows a date and nothing invented.

**A test assertion was deliberately replaced rather than deleted.** `test_no_fabricated_progress.js` asserted the subject page said "Lectures for this subject are not available yet" — correct under `FE-10`, and false once the lectures became real. Deleting it would have left the page unguarded. It was replaced with the stronger property: the page must import `getLectures` and call it, must keep an honest empty state, and must not name a lecture in its source. An assertion that fails because the code improved should be rewritten to describe the improvement, not removed.

**`lectureApi.js` exists again, and the FE-1 guard was not weakened.** `FE-1` deleted a module of that name for fabricating its return value, and `test_service_clients.js` asserted it was gone. That assertion was about behaviour, not a filename: the rebuilt module is held to the same standard as every other client — it must issue a real request — and the mutation proof below shows the guard still catches the original defect. The header records why the name moved from the deleted list to the coverage table.

**Mutation proof, on both new surfaces.** Replacing `getLectures`'s body with `return [];` — exactly what the seven deleted `FE-1` modules did — fails with `no network call was made` and exits 1. Reinstating a hardcoded `{ title: 'Intro to ML' }` list on the page fails three assertions and exits 1. Both files restored and verified byte-identical by SHA-256 (`0882170328781617`, `01f66d8fea8e87ba`).

**Remediation session, 2026-08-15 (third).** `DOC-3` was fixed, verified and deleted from this register. Nine documents now describe the repository as it is: `00-project-overview.md`, `README.md`, `developer-guidelines.md`, `06-frontend.md`, `08-ai-pipeline.md`, `02-repository-structure.md`, `05-ai-service.md`, `features/02-lecture-upload.md` and `features/08-assignments.md`. **No code, test or configuration changed**, and the runner is unchanged at **25 suites and 1271 assertions**.

**Every correction was a closure catching up with its documentation.** `FE-1` (seven stub clients, claimed in six places across two documents), `TEST-1` (four claims that no automated suite or runner exists), `AI-2` (source type recorded as a constant), `AI-3` (five formats accepted, one extractable — asserted in three documents), `DEP-1` (version control described as the immediate next task). None of it was a guess that aged badly; each was true when written and made false by work this register recorded.

**A stale claim survived because it never used the words being searched for.** `02-repository-structure.md` described `docs/` as holding "two superseded status files" — the pair `DOC-1` had deleted the day before. `DOC-1`'s verification searched for the literal string `project_state` and this line names neither file, so it passed a check that looked thorough. **A grep for the identifier finds references; it does not find descriptions.** The same trap caught `08-assignments.md`, which stated "four of five accepted upload formats cannot be extracted" in a Discrepancies section while its own Format Support section, three screens earlier, correctly documented `AI-3`.

**Two documents contradicted themselves rather than merely being out of date**, which is worse: `02-lecture-upload.md` and `08-assignments.md` each carried a corrected section and an uncorrected one. A reader finding the wrong half first has no signal that the right half exists.

**One claim was narrowed rather than deleted, and the distinction matters.** `08-ai-pipeline.md` said "No reprocessing or re-indexing path exists." A re-indexing path *does* exist for video transcripts — correcting one sets `transcriptIndexStale`, which a worker consumes. Nothing equivalent exists for documents. Deleting the claim would have implied documents can be rebuilt; leaving it would have denied that transcripts can. It now says which is which, and names `AI-4`.

**Resolved discrepancies were recorded as resolved, not silently removed.** Where a Discrepancies section listed defects that are now fixed, the entry states what it used to say and which item closed it. A discrepancy that vanishes leaves a reader unable to tell whether it was fixed or overlooked.

**Historical records were left alone throughout.** The dated remediation entries here, `phases.md`, the "nine suites registered at the time" phrasing, `testing.md`'s correction paragraphs, and `02-lecture-upload.md`'s "What the register got wrong" all still say what they said. The rule applied: **undated present-tense claims were corrected; anything scoped to a date was not.** A phrase search alone cannot make that distinction — every remaining hit for "seven of twelve" and "no automated suite" was read in context before being kept.

**`Last verified` stamps moved only on documents actually re-checked.** `08-ai-pipeline.md` carries a split stamp, because only two of its claims were verified this session and three older discrepancies were deliberately not.

**Remediation session, 2026-08-15 (second).** `DOC-1` was fixed, verified and deleted from this register. `docs/project_state.md` and `docs/project_state_reconstructed.md` are gone; `docs/` now contains only `project-memory/`. No code, test or configuration changed, and the runner is unchanged at **25 suites and 1271 assertions**.

**Deleting them was four edits, not one.** Four documents referred to the pair, and deleting the files without repairing those references would have traded two stale documents for four dangling ones. `developer-guidelines.md` carried a "do not trust these two files" warning that becomes meaningless once they are gone; `01-system-architecture.md` and `00-project-overview.md` each deferred to the repository "where these documents disagree"; and `phases.md` cited them as evidence in its opening paragraph and analysed them in a full section. The lesson is that a delete-only fix is rarely delete-only — the register entry said "Delete them" and that was necessary but not sufficient.

**The historical analysis was kept and reframed, not removed.** `phases.md` still records exactly what each document got wrong and what it got right, now under a heading saying plainly that both were deleted. That section is evidence for the phase reconstruction around it — several phase statuses were settled by finding these documents contradicted the code — so deleting it would have removed the reasoning while keeping the conclusions. The prose moved from present to past tense; no fact was dropped.

**The embedding-model disagreement was resolved in writing while closing this.** The two documents named different models, and `phases.md` previously said only that "the code settles it" without saying how. It now records the answer: `app/langchain/embeddings.py` loads `BAAI/bge-base-en-v1.5` at 768 dimensions, matching the configured vector size. The document *named* `_reconstructed` — the one whose name implies it superseded the other — was the one that had it wrong. That is worth keeping now that neither file survives to be re-checked.

**The wider documentation drift found during the investigation was deliberately not fixed.** Fifteen present-tense statements across ten documents still describe a system that changed under `AI-2`, `AI-3`, `FE-1`, `FE-7` and `FE-10` — among them "seven of twelve API clients are stubs" in three places, "there is no automated suite", and "four of five accepted formats cannot be extracted". None of that is `DOC-1`, whose scope is two files. It is registered as `DOC-3`.

**Remediation session, 2026-08-15.** `FE-10` was fixed, verified and deleted from this register. `SubjectDetailsPage` no longer renders an invented course and three invented lectures; `AssignmentWorkspace` no longer renders invented assignments, an invented progress value, or an invented account of the student's own past work. This was **Case B** again, and the honest-unavailable pattern `FE-7` established was reused rather than reinvented. No backend was added. `frontend/test_no_fabricated_progress.js` was extended rather than duplicated; the runner is now **25 suites and 1271 assertions**.

**The data trace was redone, not inherited from `FE-7`.** `GET /subjects/:id` still returns `{}` (`API-1`), there is still no route that lists assignments (`API-3`), and `progress` is still computed nowhere (`PROG-1`). One thing `FE-7` had not examined did turn up: `GET /lectures` is real and returns the signed-in user's lectures. It was **not** wired in, because it is not scoped to a subject, the frontend has no client for it, and the subject whose page would show it has no name to display — connecting it would have been building a feature under a fabrication-removal item. Recorded as `FE-12`.

**One value had a real source all along.** The page passed a hardcoded ObjectId as `subjectId` to the upload modal, so every assignment uploaded from any subject page was attached to one fixed subject. The route is `/subject/:id`, so it now comes from `useParams()`. That is the Case A portion, and it is a correctness fix as much as an honesty one.

**The entry's evidence list was incomplete again, and this time it was absorbed rather than deferred.** `FE-10` named the assignment list and `progress: 35`. The same page also invented a course code, a due date, a point total, a graded result of 98/100, a support library, and an assistant line claiming the student "previously struggled with partial derivatives in Quiz 2". That last one is the most misleading item either session removed — it invites a student to act on a result they never received. All of it is the same defect on the same page, so deferring it would have been bookkeeping rather than discipline. The distinction from `FE-7`: there the extra fabrication sat on *pages the entry did not name*, which is a scope question; here it sat *inside a page the entry did name*.

**The scanner was widened by one matcher, chosen against the corpus rather than guessed.** `{ title: '` is the shape every fabricated list in this codebase took. Run across all 38 page and component files before the fix, it matched the two fabricating pages and nothing else — so it is narrow enough to keep. Two broader candidates were tested and rejected: `.map(` over an array literal has legitimate uses in four files, and an object literal keyed by `name`/`label` matches `SignupPage`. A matcher that fires on honest code is a matcher that gets deleted.

**The hardcoded-ObjectId check is deliberately scoped to one page.** `FlashcardDeck` and `LectureSummaryPage` both fall back to the same fixed test id when the route param is missing. That is a different defect — a wrong identifier rather than invented content shown to a student — so it is registered as `FE-11` and the check is not run corpus-wide. Making it corpus-wide would have failed the suite on two files this item is not fixing.

**Mutation proof, on both pages.** Reinstating a `{ title: 'Neural Network Implementation', progress: 35 }` list on the workspace fails with `percentage 35%; progress: 35; hardcoded list { title: "` and exits 1 — caught independently by three matchers and by the file-specific check. Restoring "Machine Learning" as the subject heading fails with `the subject page no longer names one invented course` and exits 1. Both files restored and verified byte-identical by SHA-256 (`020e2714fa6dc3eb`, `c05d8dc2c09f6e8f`).

**The allowlist is now empty, and the suite asserts that.** It held exactly the two pages this item covered. An empty allowlist that is checked is stronger than no allowlist at all: the next page that needs an exemption has to add one deliberately and name the entry that owns it.

**`AssignmentCard` and `LectureCard` are now unused**, for the same reason `ProgressBar`, `StatCard` and `SubjectCard` are — the only things rendering them were fabrications. Left in place; a real implementation will want them.

**Remediation session, 2026-08-13 (third).** `FE-7` was fixed, verified and deleted from this register. The dashboard and semester overview no longer render invented coursework. This was **Case B**: the repository has no source of academic progress, so the fabricated values were replaced with an honest unavailable state rather than wired to anything. `frontend/test_no_fabricated_progress.js` guards it; the runner is now **25 suites and 1255 assertions**.

**The investigation established there is no data source, rather than assuming it.** Subject and semester reads return `{}` (`API-1`), there is no route to list assignments (`API-3`), and — the decisive finding — `Subject.progress` and `User.streak` are declared, defaulted to `0`, and **never written anywhere**. The only assignment to either is `progress: 0` at Classroom sync. Wiring the UI to those fields would have produced a permanently-zero display dressed up as real tracking, which is the same lie in a different form. That gap is now `PROG-1`.

**One element did have a real source and now uses it.** `/auth/me` returns the signed-in user's name, so "Good morning, Alex" became the actual name, and shows no name at all when unknown rather than falling back to an invented one. That is the whole of the Case A portion.

**The register's evidence list was incomplete, and the scanner found the rest.** `FE-7` named two pages; `SubjectDetailsPage` hardcodes a subject and three lectures, and `AssignmentWorkspace` hardcodes assignments including `progress: 35`. Both were **registered as `FE-10`, not silently folded in** — the guard allowlists them by name against that entry, so the gap is visible in test output rather than only in prose.

**The guard is a source scanner, and the header says why.** Node cannot import `.jsx` and no frontend test framework was added, so the pages cannot be rendered. That is acceptable here because the defect *is* a literal in the source — the same shape as `test_secret_hygiene.js` — and the suite states plainly that it is not a substitute for behavioural testing. Two lessons from earlier items are built in: comments are stripped before scanning, because the explanatory comment the fix added quotes the very numbers it guards against; and `className` attributes are stripped, because Tailwind's `max-w-[85%]` produced four false positives on files that were never fabricating anything.

**Mutation proof.** Reinstating `<ProgressBar progress={85} /> 78% complete` on the dashboard fails the suite with `percentage 78%; progress={85}` and exits 1. Restored and verified byte-identical by SHA-256 (`eb8d9bbbbc56b671`).

**Three components are now unused** — `ProgressBar`, `StatCard`, and `SubjectCard` — because the only things rendering them were fabrications. They are honest, working components that a real implementation would want, so they were left in place rather than deleted; noting it here so a reader does not mistake them for live code.

**Remediation session, 2026-08-13 (second).** `FE-8` was fixed, verified and deleted from this register. **One line.** `SubjectDetailsPage.jsx` opened a `<div>` for the title block and never closed it, so the button block nested inside it and one `</div>` was missing before `</header>`. Adding it makes the page valid and `npm run build` exits 0 — producing a bundle for the first time in this project's recorded history.

**The intended structure decided where the tag goes, not the error message.** esbuild pointed at lines 33, 67 and 72, all downstream of the real defect. The container at line 17 is `flex … justify-between` with `md:items-end`, which only makes sense with **two** children: a title block and a button block. The missing `</div>` therefore belongs after the description paragraph, making the buttons a sibling. Closing it just before `</header>` would also have compiled — and would have left the buttons nested inside the title block, a silently wrong layout no test would catch. A build error says where parsing failed, not where the mistake is.

**No test was added, deliberately.** The production build is the assertion: reverting the line reproduces the identical three errors and exits 1, restoring it returns to exit 0, and the file was verified byte-identical by SHA-256 (`1a701341902beb36`). A unit test for JSX balance would duplicate what `npm run build` already proves.

**Nothing else was wrong.** After the fix the build completed with no further errors and no warnings, bundling all 18 pages. The three esbuild errors were one defect reported three times.

**Remediation session, 2026-08-13.** `FE-1` was closed and deleted from this register, **by deletion rather than implementation**. Seven of twelve service modules exported functions that took arguments, made no request, and returned invented values — empty arrays, placeholder strings, a fixed `{ score: 100 }`. A repository-wide search found **zero importers**, so the register's stated impact — a component appearing to work while showing nothing real — never actually occurred. They were deleted; implementing them would have produced code no component calls, several against endpoints that do not exist, plus a learning-analytics backend nobody requested. `frontend/test_service_clients.js` guards the survivors; the runner is now **24 suites and 1196 assertions**.

**The frontend gained its first registered suite, and the runner its first non-backend group.** Making the clients importable by Node needed three `.js` import specifiers — Vite resolves extensionless paths, Node does not. `chat.service.js` stays out of reach because it reads `import.meta.env`, which is `FE-4`; the suite asserts that fact so the gap stays visible and trips when `FE-4` closes.

**Verifying `FE-1` was more valuable than fixing it.** Three defects surfaced that the register did not carry, and all three were registered rather than fixed: the frontend did not build (`FE-8`, closed above), lint has never run (`FE-9`), and pages render fabricated progress as the student's own (`FE-7`). The last is the fabrication users actually see — `FE-1`'s stubs were invisible. The register grew while an item closed, which is the correct outcome.

**Remediation session, 2026-08-12.** `AI-2` was closed and deleted from this register. **No production code was changed.** Its defect — `document_service.py` writing a constant `"pdf"` into the metadata retrieval filters on — had already been fixed during `AI-3`, which had to correct it because slide-boundary chunking keys off `source_type`. This session added the regression guard that was missing and verified the claim; the runner is now **23 suites and 1137 assertions** — the suite count is unchanged because the guard joined an existing suite rather than adding a registry entry.

**The verification came first, and it changed the plan.** A behavioural probe confirmed the detected type reaches the indexed metadata for all three formats, and an exhaustive search found no remaining constant — `source_type="video"` in `video_service.py` is accurate, not a defect. But reverting the fix and running the whole runner produced **23 suites, 1119 assertions, exit 0**: nothing caught it. Closing on that evidence would have recorded an item as fixed while knowingly leaving it undefended, which is what `TEST-5` exists to prevent. The guard was written first and the entry closed after.

**The first version of the guard was wrong, and the mutation proof is what exposed it.** It built the documents itself and asserted that the real normalizer propagated them — which proves ingestion works, not that `document_service` produces the right value. Re-running the reverted defect against it passed. The guard now drives the real `process_document` and replaces only the Qdrant write, so the metadata under test is the metadata production builds. Against the reverted defect it fails 6 assertions, reporting `{'pdf': 'pdf', 'docx': 'pdf', 'pptx': 'pdf'}` — the collapse the entry described, made visible.

**The `LU-1` reference in the old Impact line was removed as a dangling reference.** It appeared nowhere else in this register, and no `LU-` section has ever existed here. It is most likely residue from a drafting scheme that numbered findings per feature document before they were consolidated, but **the repository supports no interpretation and none was invented** — it is recorded as dangling rather than resolved.

**Historical index data is untouched and remains outstanding.** Chunks written before 2026-08-11 still carry `source_type: "pdf"` whatever their format. That is indexed data, not code; correcting it needs the bulk rebuild that `AI-4` owns. Closing `AI-2` means **the current code records the detected type** — it does not mean every stored vector has been corrected.

**Two things were recorded rather than fixed, neither being what `AI-2` described.** `IngestionSession` still defaults `source_type` to `"pdf"`, which is currently unreachable because both real callers pass it explicitly, but would silently mislabel a future caller that forgot. And two distinct `source_type` vocabularies coexist under one name: `pdf|docx|pptx|video` for ingestion and retrieval, `lecture|video` for summary and flashcard generation. Both are legitimate today and both are misreading hazards.

**Remediation session, 2026-08-11.** `AI-3` was implemented, verified and deleted from this register. The gateway now accepts only PDF, DOCX and PPTX; the AI service routes each to a loader that can read it; and both upload controllers store files under their real extension. `backend/test_upload_formats.js` and `ai-service/test_document_formats.py` guard it; the runner is now **23 suites and 1119 assertions**.

**The recorded root cause was wrong in a way worth preserving.** The entry said four of five formats "fail", and the first investigation appeared to confirm it — a hand-built DOCX and PPTX both raised `FileDataError` through the old code path. Those fixtures were malformed. Rebuilt as **real** files with `python-docx` and `python-pptx`, both extracted fine: **PyMuPDF 1.27 reads OOXML**. The defect was therefore not lost text but lost **structure** — a three-slide deck came back as one flattened page with no slide boundaries and no `slide_number`, so the slide-boundary chunking in `langchain/ingestion.py` stayed unreachable and every imported deck was chunked as flat prose. Only the legacy OLE2 formats, DOC and PPT, genuinely failed; PyMuPDF and Docling both refuse them.

The lesson generalizes past this item: **a synthetic fixture that fails proves nothing about a real file.** The first conclusion was drawn from a fixture that was invalid for reasons unrelated to the defect being investigated, and it survived one round of checking because it matched what the register already claimed.

**DOC and PPT are refused rather than supported.** They are OLE2 containers; nothing in either service reads them, and the only route to support is an external converter such as LibreOffice — a new deployment prerequisite of exactly the kind `DEP-3` was closed to remove. The upload filter now refuses them with a message naming what *is* supported and telling the user to save as DOCX or PPTX. This is a deliberate narrowing of a public contract: an upload that used to return 201 and fail later now returns 400 immediately. No frontend offered those types.

**No dependency was added.** Docling was already declared and imported by nothing — `DEP-2` kept it pinned as "declared but not currently reached" — and it reads DOCX and PPTX natively. It is imported lazily on first use, because the import costs roughly 18 seconds warm and over 100 cold and would otherwise be paid on every AI service start. `python-docx` and `python-pptx` ship with Docling and are used **only** to build test fixtures; production code goes through Docling.

**Classroom was the live victim, and is the reason narrowing to PDF was rejected.** Google Docs export as `.docx` and Slides as `.pptx`, and Classroom sync bypasses the upload filter entirely by calling the storage helper directly. Restricting the filter to PDF would have left every imported Google document degraded while looking like the safe fix.

**Bounded overlap with `AI-2`.** `source_type` was the constant `"pdf"` for every document; it is now the detected type on the lecture path, because slide chunking keys off `source_type in ("ppt", "pptx", "slides")` and a PPTX has to arrive as `"pptx"`. `AI-2` was left open here on the expectation that **several** other call sites still recorded a constant. **That expectation was wrong**: the verification pass on 2026-08-12 found none, so this change had resolved `AI-2` outright, and closing it needed only the guard it lacked.

**Two findings recorded and deliberately not fixed.** The temp-file suffix turned out **not** to be load-bearing: Docling detects format from content, so restoring the hardcoded `.pdf` suffix broke nothing. It is kept truthful as a defensive measure, not as a guarantee. Separately, an unsupported-format error still consumes all three BullMQ retries even though the outcome cannot change; retry classification was left alone as out of scope.

**Old records are not migrated.** Files stored before this change carry a `.pdf` name whatever they were, and the real extension is unrecoverable from the filename. They will be routed to the PDF loader and — since PyMuPDF reads OOXML — will keep extracting as flat pages. **Re-upload is the only way to gain slide structure.** No historical data was altered.

**The full runner caught a regression the new suites could not, for the second time.** Moving the download out of `pdf_loader.py` into `loaders/formats.py` broke three `SEC-2` assertions, which read that file's source for the `X-Service-Token` header. Both AI-3 suites passed throughout. The assertions were pointed at the file that now owns the fetch; their meaning is unchanged. This is the same lesson `SEC-9` recorded — and it is also a standing argument about `SEC-2`'s design, since a behavioural guard would have followed the code rather than the filename. Left as is: redesigning `SEC-2`'s cross-language assertions is not AI-3's work.

**Remediation session, 2026-08-10 (second).** `DEP-4` was implemented, verified and deleted from this register — **at reduced scope, agreed in advance**. `backend/scripts/backup.mjs` and `restore.mjs` protect MongoDB and `backend/uploads/`, the two stores nothing can reconstruct. Redis, Qdrant and Cloudinary are excluded on purpose and named in every manifest. `backend/test_backup.js` guards it; the runner is now **21 suites and 1017 assertions**.

**The scope was narrowed deliberately, not quietly.** The title says "any store"; this closes it for the irreplaceable two, which is what the entry's own Fix specified — *"Back up the database and uploaded files first."* Redis is excluded because restoring transient job state would replay stale transcription and Classroom syncs against restored data. Cloudinary is excluded because `ARCH-2` means it holds nothing. Qdrant was the one real gap and was **split out as `DEP-10`** rather than absorbed silently.

**The entry understated the exposure in one respect.** It described the risk as disk failure. MongoDB's data directory is `data/db` **inside the project tree**, 302 MB, alongside the source. Deleting or moving the project folder destroys the database with it, and `DEP-1` means there is no repository to recover either half from. The two gaps multiply rather than add.

**`mongodump` was rejected on the evidence.** The MongoDB Database Tools are a separate install and are **absent from the development machine** — the only machine that exists. Requiring them would have recreated `DEP-3` one item after closing it: an undeclared external binary that fails at the moment of use. The scripts use the driver that ships with mongoose, so no dependency was added at all.

**No new dependency was declared, after checking.** Canonical EJSON is reachable at `mongoose.mongo.BSON.EJSON`, part of mongoose's own public surface. Adding `bson` to `package.json` would have declared a package the code never names; `DEP-2`'s rule is to declare what you import, and what is imported is `mongoose`.

**Canonical EJSON is the whole correctness argument.** `JSON.stringify` renders an ObjectId as a string and a Date as text, so a restore rebuilds documents whose types no longer match — every `uploadedBy` stops matching the `_id` it points at, and every restored record silently looks unowned. That is a backup that appears to work and cannot restore. Replacing EJSON with `JSON.stringify` fails six assertions, and no others.

**Verified against a real MongoDB, in isolation.** The automated suite proves the logic with no infrastructure; a real mongod 7.0 was started on a **temporary dbpath and port 27099** to prove the integration. A seeded database was backed up and restored into a *different* database, and the documents compared **byte-identical as serialized BSON**, with `ObjectId`, `Date` and `Binary` intact and a cross-collection reference still resolving. The real `backend/uploads/` was backed up read-only and restored to a scratch directory: **13 of 13 files identical**. The development database was never started, never connected to, and `data/db` was left untouched; the temporary instance was shut down and its files deleted.

**The refusal path was proved against the live server too,** not only in the suite: a second restore into the now-populated database exited 1 with `Refusing to merge`.

Last verified against the repository: 2026-08-09.

---

# How to Read This Register

Items carry a stable identifier so they can be referenced from commits, issues, and ADRs without depending on their position here.

**Severity** describes the consequence if left unaddressed. **Priority** describes when to act, which is not always the same thing — a Critical item that is trivially fixable outranks a High item requiring restructuring.

Three categories are kept strictly apart:

| Category | Meaning |
|---|---|
| **Technical debt** | Something is wrong, broken, or was deliberately shortcut. Belongs here. |
| **Future enhancements** | Never started. Not a defect. Listed at the end for separation only — the roadmap owns them. |
| **Intentional design decisions** | Looks like debt, is not. Listed so they are not "fixed" by someone who mistakes them for oversights. |

**When an item is resolved, delete it.** A register that accumulates resolved entries teaches people to ignore it.

**Remediation session, 2026-08-24.** `SEC-10` was implemented, verified and deleted from this register. The AI service now requires the shared service token on every `/api/v1` route, and `ai.client.js` presents it. `backend/test_gateway_auth.js` and `ai-service/test_gateway_auth.py` guard the two halves; the runner is now **35 suites and 1822 assertions**.

**The token the item asked for already existed, pointing the other way.** `SEC-10`'s own entry warned that two configured token names make both directions look covered when only one is. Writing the fix walked into the same trap from the other side: `GATEWAY_SERVICE_TOKEN` is not a free name on the AI service — it is what that service *presents* to the gateway under `SEC-2`. Adding a second secret would have left four names for two secrets across two services.

**One secret for one boundary, decided rather than assumed.** The alternative — a separate credential per direction, allowing independent rotation — was considered and rejected: both endpoints of this boundary are the same pair of services, each already holds a credential the other honours, and compromising either side yields no privilege it did not already have. `AI_SERVICE_TOKEN` on the gateway and `GATEWAY_SERVICE_TOKEN` on the AI service keep their names and their single value, and no new environment variable exists. Recorded as [ADR 0002](../decisions/0002-one-shared-secret-for-the-gateway-ai-service-boundary.md).

**Enforcement is attached at router inclusion, and the suite — not the reviewer — is what keeps it complete.** `app/main.py` passes `dependencies=[Depends(require_gateway_token)]` to all eight `include_router` calls, which puts the whole protected surface in one readable list but would silently leave a ninth router open. So `test_gateway_auth.py` enumerates the application's own route table and calls every `/api/` route without a credential, rather than checking a list written by hand. A router added later without the dependency fails the suite instead of shipping open.

**`/health` and `/ready` stay unauthenticated, after checking rather than assuming.** Nothing in the repository consumes them — no compose file, no Dockerfile health check, no gateway probe — so the decision rests on what they are: both return a static literal and read no configuration, no dependency and no database. There is nothing there for an unauthorized caller to learn, and requiring the token would mean every liveness probe needs the shared secret.

**Every refusal is identical, including the misconfigured one.** Missing header, wrong scheme, wrong token and *no token configured on the server* all return `401` with the same `{"detail": "Not authenticated."}` body and `WWW-Authenticate: Bearer`. Distinguishing them would tell a rejected caller which of those states the service is in. The comparison uses `secrets.compare_digest` over bytes — bytes rather than `str` because `compare_digest` raises `TypeError` on non-ASCII text, and a 500 from a hostile header is its own signal.

**Fail-closed runs both ways.** An unset token refuses inbound requests, and it also stops the gateway making outbound ones: the client rejects before the request leaves the process rather than sending it bare. The AI service would answer 401 either way, but that 401 is indistinguishable from a token mismatch, and a gateway started without the secret would otherwise emit a stream of them with nothing naming the cause.

**The header would have written the token into the logs, and that was measured rather than assumed.** With the credential attached and nothing removing it, `logger.error({ err: error }, ...)` on a failed AI-service call puts the token in the log — and so does `console.error(error)`. Probed against the installed axios **1.16.1** and pino **9.14.0** over a local server, a single failed request carried it in three places at once:

| Carrier | What it is |
|---|---|
| `error.config.headers.Authorization` | the header as axios resolved it |
| `error.request._header` and `._options.headers` | the raw block `follow-redirects` sent |
| `error.response.request` | the same `ClientRequest`, reached by another path |

Five call sites log an AI-service error — the client, quiz, flashcard, chat and the assignment worker — so the scrub is a single response interceptor in `ai.client.js` rather than five edits, and it covers a sixth call site written later. It is registered **after** the retry interceptor, so it only ever sees an error no further attempt will read; a retry re-enters the request interceptor, which sets the header again. `response.status`, `response.data`, `config.url` and `code` all survive: nothing that makes a failure diagnosable was removed.

**A log assertion passed against an empty string on the first attempt.** The check captured `process.stdout.write` and searched what it collected — but pino-pretty runs on a worker thread and writes to the file descriptor itself, so it collected nothing and the search trivially found no token. It was caught only by the companion assertion that the capture was non-empty. The check now produces the log in a child process and searches its real output, and asserts the log is the one the logger wrote for that failure before concluding anything from its contents. This is `TEST-5`'s lesson in a new form: a guard that cannot fail is worse than no guard, and the thing that catches it is asserting the corpus is non-empty.

**Two suites depended on a real `.env` without saying so.** `test_ai_boundary.js` passed under the new credential only because importing the lecture service pulls in Cloudinary, which imports `dotenv`, which happened to load a developer's live token; `test_chat_video_scope.js` had no such accident and failed outright. Both now set a generated test-only value explicitly. Neither suite's assertions changed — `BE-2` still proves 87 and `AI-1` still proves 28.

**Mutation proof, four of them.** Removing the dependency from every router fails 21 assertions; comparing only the first eight bytes of the token fails 4; dropping the `Authorization` header in `ai.client.js` fails 8; removing the log scrub fails 3. All three source files restored and verified byte-identical by SHA-256 (`01c4eb91cb64dc15`, `8d17cdbd7a0b368f`, `671f39a03163a2ca`).

**A finding recorded and deliberately not fixed.** `api-reference.md`'s "Called Two Ways" table still describes the summary, quiz, flashcard and assignment paths as reaching a **hardcoded** address with no retry. `BE-2` made that false eight days earlier — every path now takes its address from configuration through one client. It is `BE-2`'s documentation gap, not `SEC-10`'s, and was left for the item that owns it.

**Remediation session, 2026-08-24 (second).** `ARCH-2` was implemented, verified and deleted from this register, and `BE-7` closed with it. Uploads still go to local disk — deliberately — but the code now says so. `backend/test_local_storage.js` guards it; the runner is now **36 suites and 1885 assertions**.

**The fix was the second branch of the entry's own two, and the first was rejected on evidence.** Implementing against the configured provider would take every uploaded byte out from behind the ownership-checked `/uploads` route that `SEC-2` built and `SEC-10` has just finished hardening; a provider's raw URLs are readable by anyone holding them, so doing it safely needs signed, expiring URLs — a security design decision, not a rename. It is also unverifiable here: the runner needs no infrastructure, and nothing written against a network provider could be proved. `ARCH-3` is the harder coupling and comes next, so the storage strategy should be decided once for video and documents together rather than twice.

**The register overstated one detail, and the correction matters.** It said the provider's client was "genuinely configured". It is not — `backend/.env` holds the environment template's literal placeholders (`name`, `key`, `secret`). So `BE-7`'s deletion call could never have succeeded under any circumstances: every lecture deletion failed into a swallowed `console.error` and left the file on disk. What looked like a call to the wrong object was a call that could not have worked at all.

**What changed.** `uploadToCloudinary` became `storeUploadedFile` and returns `{ filename, url }` instead of the provider's `{ public_id, secure_url }`. The hardcoded `http://localhost:5000` became `GATEWAY_PUBLIC_URL`, read per call, **defaulting to exactly that literal** so every record written before today still resolves and nothing needs migrating. `deleteLecture` now deletes the file it actually created. The dead `streamifier` import and dependency are gone.

**One field kept its misleading name on purpose.** `cloudinaryPublicId` still holds the local filename on the Lecture and Assignment schemas. `DB-4` means there is no migration tooling, and `utils/uploadOwnership.js` resolves every stored file's owner by querying it — renaming it would orphan every existing record and break `SEC-2`'s ownership check. Three call sites and `uploadOwnership.js` now carry a comment saying it is a legacy persisted name and not evidence that a provider is in use.

**Deletion order was chosen, and the first version got its own failure path wrong.** The file goes first and the record second, on the reasoning that a record whose file is missing is visible and retryable while a file whose record is gone is invisible — precisely the orphan `BE-7` described. But the implementation then deleted the record *even when the unlink had failed*, which produced exactly that orphan: bytes on disk with no record, so `resolveUploadOwner` refuses them, unreachable through the uploads route and invisible to every listing. The comment argued against what the code did.

Corrected the same day. **The record is deleted only if the file is gone**; an unlink failure keeps the record and returns a 500 saying the lecture was not deleted, so the student sees it and can retry. A file that is *already absent* is not a failure — the postcondition holds, and treating it as one would make a lecture whose file was removed out of band permanently undeletable, a worse trap than the orphan. Section 6b of the suite proves both, and proves the retry succeeds once the obstruction is gone.

**Mutation proof, five of them.** Hardcoding the origin again fails 4 assertions; removing the local-file deletion fails 2; making Classroom sync bypass the shared helper fails 2 in `test_classroom_sync.js`; restoring a provider call inside the helper fails 3; swallowing an unlink failure and deleting the record anyway — the behaviour shipped in the first version — fails 5. Every file restored and verified byte-identical by SHA-256 (`85809b0dbe12a275`, `478cf76d87d8b59e`).

**The provider mutation exposed a real weakness in the new suite, which is why it is worth recording.** The recorder that proves no provider is contacted was installed at section 5, so a provider call added to the *helper* fired for real in section 1: the suite tried to reach `api.cloudinary.com`, threw, and reported a DNS error instead of naming the defect. The recorder now goes up before the first assertion. The mutation that would have been reported worst is the one closest to the defect the item existed to fix.

**And the suite leaked a file, once.** Cleanup tracked the names `storeUploadedFile` returned — but the bytes are written *before* the function returns, so the mutation run that threw in between left a file nothing knew about. Cleanup now snapshots the upload directory before the run and removes anything new, and the final assertion is that the directory is exactly as it was found, in both directions. A suite that writes into a real directory has to prove it left it alone, not that it remembered to tidy.

**Two suites were renamed through and neither lost an assertion.** `test_upload_formats.js` (`AI-3`, 46) imports the helper and calls it four times; `test_classroom_sync.js` (`Phase 9B`, 145) names it in four assertions, one a regex on its exact signature. Both hold at their original counts.

**Cloudinary is now completely dead and was deliberately left in place.** `src/config/cloudinary.js` is imported by nothing, and the package is unused. Removing it was outside the approved scope and is reported rather than done — see [`01 — System Architecture`](../architecture/01-system-architecture.md#cloudinary-is-not-the-storage-backend). `backup.mjs` still lists the provider as an excluded store, which remains accurate: it holds no data.

**Test-infrastructure repair, 2026-08-24 (third).** No register item was opened or closed. An intermittent failure in `test_classroom_oauth.js` — seen in two separate sessions, always at exactly 52 assertions, always passing in isolation — was traced, reproduced deterministically, and fixed. The runner is now **36 suites and 1890 assertions**.

**The cause was not Redis, which is what it looked like.** The suite logs `Redis Connection Error` continuously because importing the classroom service opens a queue connection, so every failure was framed by Redis noise. Redis was irrelevant. The suite made **two live HTTPS requests to `oauth2.googleapis.com` on every run** — the revoke inside `disconnect` and the token exchange inside `handleCallback` — each measured at 130–350ms and each swallowed by the code's own error handling, so nothing ever looked wrong. Its header claimed no path called Google. Reproduced exactly by making that call hang: 52 assertions, `controller never responded`, exit 1.

**The runner was cleared of suspicion by inspection, not assumption.** Suites run sequentially, each in its own process, and both pipes are drained by `on('data')`, so there is no concurrency, no shared state and no pipe-buffer deadlock. `test_classroom_sync.js` — the other Classroom suite — already stubs the Google APIs, which is why it never flaked.

**Two harness defects, both test-only.** The live calls are now stubbed at `OAuth2Client.prototype`, which is the only reachable interception point because `disconnect` builds its client through a module-local `createOAuthClient()`. And `runController` rejected on a 15s timer it never cleared, with `main()` called without a `.catch()` — so a slow controller became an unhandled rejection that killed the process, reported `exited 1 without reporting a failure`, and lost the 36 assertions after it. A hang is now one named failure and the suite finishes.

**Fixing the first defect moved the flake rather than removing it, which is why both mattered.** With only the revoke stubbed, three full runs gave one pass and two failures — at 75 assertions instead of 52, in the token exchange. Only stubbing both made it hermetic.

**Hermeticity is measured, not claimed.** Every DNS lookup and TCP connect the suite attempts is recorded: none leave the machine. The instrument was proved non-vacuous by disabling one stub, which makes `oauth2.googleapis.com` appear immediately.

**Five assertions were added and none weakened** — 88 to 93. The suite previously performed both Google calls and asserted nothing about either; it now asserts that disconnect requests a revoke with the *decrypted* token rather than the stored ciphertext, and that the callback reaches the exchange with the code it was given.

**Remediation session, 2026-08-24 (fourth).** `ARCH-3` was implemented, verified and deleted from this register. Video now reaches the AI service as a gateway URL fetched through the authenticated uploads route, exactly as documents always have. `backend/test_video_transport.js` and `ai-service/test_video_download.py` guard the two halves; the runner is now **38 suites and 1977 assertions**.

**The dependency was demonstrated before it was removed, at source and at runtime.** `video.worker.js` built `path.join(process.cwd(), 'uploads', basename(url))` and sent it; `video_service.py` handed that string to `ffmpeg -i`. Calling `extract_audio` with the path the worker produces logged `Exists: False` and failed — the AI service resolves the gateway's path against its **own** filesystem. The contract also depended silently on the worker's working directory, which only holds while `ARCH-1` keeps workers inside the API process.

**The audit found a live security defect on the same path, and closing it was part of the migration.** `POST /api/videos/youtube` accepts an unvalidated `url`, stores it, and the worker forwarded anything not beginning `/uploads/` unchanged — so an authenticated student's string reached `ffmpeg -i`. Proved against a loopback server: **ffmpeg fetched the URL**. That is SSRF from the AI service host, and `file://` and ffmpeg's other protocols were reachable the same way. The worker now refuses a record with no stored upload, and the AI service accepts only its configured gateway origin. Two locks, because a URL transport makes the first one load-bearing.

**Object storage was not introduced, and neither were signed URLs.** The transport changed; the storage did not. `Video.url` still holds `/uploads/<filename>` and no record was migrated — the absolute URL is built at job time from `GATEWAY_PUBLIC_URL`, which is why nothing needed rewriting.

**FFmpeg still receives a local path**, deliberately. The AI service streams the download into the `TemporaryDirectory` it already opens for the extracted audio, so `extract_audio` keeps the contract `DEP-3` verifies, both files are removed together on every exit path, and ffmpeg's protocol handlers stay on the safe side of the origin check.

**The download is streamed and capped.** `loaders/formats.download_to_temp` buffers whole responses with `response.content`, which is fine for a 50MB document and not for a recording; video uses a separate helper that writes in 1MB chunks and enforces `MAX_VIDEO_DOWNLOAD_BYTES` **against bytes received**, never against a `Content-Length` the sender controls. Video upload was previously unbounded and is now capped at 2GB — deliberately not the document limit, because an hour of lecture capture is commonly 0.5–1GB.

**The gateway's public address moved into one module.** `ARCH-2` had it private to `lecture.service.js`; the worker needed the same value, and a second copy of the `http://localhost:5000` default would have been that item's defect returning. It now lives in `utils/gatewayUrl.js` with both callers importing it. `ARCH-2`'s suite holds at 63 assertions, unchanged, which is what proves the extraction was behaviour-preserving.

**Two suites deliberately pinned the old contract and both were reversed rather than deleted.** `test_upload_access.js` (`SEC-2`) asserted the worker resolved an absolute path and contained no `http://`; it now asserts the opposite, with comments stripped first so the prose describing the old behaviour cannot satisfy it. `test_ingestion_video.py` (`Phase 8B`) pinned the parameter name `video_path`, now `video_url` — asserted rather than relaxed, because the name **is** the contract.

**Mutation proof, five of them.** Restoring the absolute path fails 8 assertions in the new suite and 1 in `SEC-2`'s; removing the origin allow-list fails 5; removing the size ceiling fails 2; removing the partial-file cleanup fails 1; letting ffmpeg consume the URL directly fails 5. The last one is the one worth keeping: with ffmpeg taking the URL, an off-origin address reached it, which is the defect the design exists to prevent. All three source files restored and verified byte-identical by SHA-256 (`6e5d287a1dc51d4a`, `963a9475eae5523d`, `f79f51a357bf8547`).

**A finding recorded and deliberately not fixed.** `video_service.extract_audio` still logs the full ffmpeg command, the input path and the working directory at INFO on every job. Those paths are now temporary rather than the gateway's, so the leak is smaller than it was, but it is still development residue and belongs to whichever item cleans up `BE-11`'s neighbourhood.

**Remediation session, 2026-08-24 (fifth).** `ARCH-1` was implemented, verified and deleted from this register. The gateway is now two processes: `npm start` serves HTTP and enqueues, `npm run worker` consumes. `backend/test_process_separation.js` guards it; the runner is now **45 suites and 2305 assertions**.

**The workers were not merely imported in the wrong place — they were constructed on import.** Each `*.worker.js` ended with `export const xWorker = new Worker(...)` at module scope, so the Worker existed the moment anything touched the file. `server.js` touched all four. That is why the fix is not a moved import: the construction had to become a factory (`createXWorker()`) before any entrypoint could choose not to call it. A side effect of the same change is that a test importing a job handler no longer opens a Redis consumer — `test_transcript_reindex.js` had been closing one it never needed.

**Registration is a list, not a sequence of imports.** `jobs/index.js` holds `WORKER_REGISTRY` and is the only place a worker is started. The suite reads that list, starts them, and cross-checks the queue name each one listens on against the names the `Queue` objects were built with — so a worker added later without being registered, or registered against a queue nobody produces into, fails the suite rather than silently never running.

**There was no graceful shutdown to preserve; there is one now.** Nothing in `src/` had a `SIGTERM` handler or called `.close()` on anything. That was survivable while one process did everything and was killed wholesale. It is not once the tiers restart independently, so both entrypoints now stop taking work, finish what is in hand, and release the queues, the Redis socket and the Mongo connection. Order is deliberate on both sides: the API closes its HTTP server before the queues so no request can arrive needing one that is closing, and the worker closes workers before Redis so an in-flight job can still report its own completion instead of being retried after having done its work.

**BullMQ was handed an `ioredis` instance rather than a config object**, which means it does not own the connection and closing a queue leaves the socket open. `closeQueues()` quits it explicitly and last. Without that an API process that finished serving would sit with a live Redis connection and never exit — the kind of thing that looks fine until a container refuses to stop.

**The architectural assertion is an import-graph walk, not a substring check.** The suite resolves every relative specifier from each entrypoint and recurses, then asserts no `jobs/*.worker.js` is reachable from `server.js` and that neither `app.js` nor `express` is reachable from `worker.js`. That distinction was proved rather than assumed: a mutation importing a worker into `queue/index.js` — two levels below the API entrypoint — fails the graph walk, while `grep 'jobs/' server.js` finds nothing.

**Mutation proof, five of them.** Importing a worker into the API fails 1 assertion; importing one indirectly, via a module the API already uses, fails the same one; starting Express from the worker entrypoint fails 3; unregistering one worker fails 4; breaking shutdown on both sides fails 2. All four source files restored and verified byte-identical by SHA-256 (`a6ded65b33a1fa93`, `875c61bce56a874f`, `57dd101c9f52cceb`, `eb6a865544f9f4ad`).

**One assertion was too weak and a mutation found it.** "The API closes the queues" was written as `includes('closeQueues')`, which the *import* line satisfied — so deleting the call from the shutdown body left it passing. It now matches the call itself. This is the same failure mode `TEST-5` recorded: a guard that cannot fail is worse than no guard, and only a mutation reveals it.

**Deployment now requires both processes.** An API with no worker accepts uploads and never processes them. That is recorded in [`07 — Deployment`](../architecture/07-deployment.md); no container or orchestration work was done, which remains `DEP-5`.

**Remediation session, 2026-08-24 (sixth).** `DEP-6` and `FE-4` were implemented, verified and deleted from this register. Both were taken together because the `DEP-5` feasibility audit found them to be the two configuration defects that make any deployment impossible, and neither is worth a pass of its own. The runner is now **39 suites and 2057 assertions**.

**`DEP-6`: the documented variable and the read variable were different, which is worse than either being wrong.** `.env.example` documented `REDIS_URL`; `redis.connection.js` read `REDIS_HOST` and `REDIS_PORT`. Setting the documented one did nothing and the connection fell back to localhost, so an API configured for a remote Redis would enqueue into a local one no worker was watching — and the symptom is jobs vanishing, not a configuration error. `REDIS_URL` is now the single canonical setting.

**No URL parsing was written.** ioredis accepts the URL directly and resolves host, port, credentials, database index and TLS from the `rediss://` scheme itself, with `maxRetriesPerRequest: null` surviving the merge — verified against the installed ioredis 5.10.1 across five URL forms before the code was changed, rather than assumed. One variable now covers local, compose and managed Redis.

**`FE-4`: the frontend had three ideas of where the API was.** Six files hardcoded `http://localhost:5000`, one read `VITE_API_URL`, and the shared client itself carried the literal with the comment "Backend URL placeholder". Vite inlines environment values at **build time**, so this was not untidiness — a bundle for any host other than localhost could not be produced at all.

**Two addresses were needed and they are not the same.** `API_BASE_URL` keeps the `/api` suffix `VITE_API_URL` has always had; `BACKEND_ORIGIN` drops it, because `/uploads` is served outside that prefix by `SEC-2`. Deriving the second from the first leaves one value to configure. Substituting the strings mechanically would have produced `/api/uploads/...` and a 404 on every video.

**A tripwire left by `FE-1` fired exactly as intended.** `test_service_clients.js` asserted that `chat.service.js` *could not* be imported by Node, with the note that when `FE-4` gave the frontend one base-URL source this would fail and the module should join the suite. It failed. The module now imports cleanly — `apiConfig.js` tolerates the absence of `import.meta.env` — and is covered like every other client. That suite went from 88 assertions to 105.

**A mutation showed one new assertion was too weak, and the fix is the interesting part.** Bypassing `VITE_API_URL` initially failed only a source-text check, because Node cannot observe Vite's build-time substitution at all. The suite now runs a real `vite build` with a distinctive URL and asserts the value is inlined into the bundle — which is the property `FE-4` actually exists for, and the one that makes a deployed frontend possible. Re-running the mutation fails behaviourally.

**One existing assertion elsewhere needed updating and was strengthened rather than relaxed.** `test_chat_video_scope.js` (`AI-1`) pinned the literal `/api/chat/${videoId}/stream` in the video sidebar. The route did not change; where `/api` comes from did. It now requires `${API_BASE_URL}/chat/${videoId}/stream` **and** that the component imports its origin from configuration, so a component that hardcoded one again fails there as well as in the frontend suite.

**Mutation proof, five of them.** Reverting to `REDIS_HOST`/`REDIS_PORT` fails 5 assertions; ignoring a supplied `REDIS_URL` fails 3; hardcoding an origin back into a component fails 2; failing to strip `/api` when building the upload origin fails 3; bypassing `VITE_API_URL` fails 2, one of them the build. Both source files restored and verified byte-identical by SHA-256 (`a2a79dcaa287b9d5`, `f2048be875204e63`).

**Remediation session, 2026-08-25.** `DEP-5` was implemented, verified against a running stack, and deleted from this register. `docker compose up -d` now starts all seven processes. The runner is **40 suites and 2144 assertions**.

**The deployment file is production behaviour, and nothing else in the runner reads it.** Three closed items are visible in `docker-compose.yml` and can be reverted there without touching a line of application code: `ARCH-1` (api and worker are one image with two commands), `ARCH-3` (ai-service mounts no application volume) and `SEC-10` (the AI service receives a token). `backend/test_deployment_contract.js` — 87 assertions — asserts all three against the **resolved** `docker compose config` rather than the source YAML, because a file that parses but resolves to something else is exactly what a text scan misses.

**Verified running, not just declared.** All seven containers started, five healthchecks reported healthy, and the smoke tests exercised real paths: `/health` 200 from the host on both published ports; the AI service reachable only from inside the network; **SEC-10 answering 401 without a token, 401 with a wrong one, 422 with the right one** (auth passed, body invalid) and `/health` still 200 unauthenticated; Mongoose `readyState 1`, Redis `PONG`, Qdrant `/collections` 200.

**The queue round-trip is the assertion worth keeping.** A job enqueued from the `api` container was consumed by the `worker` container and failed with *"Lecture not found in database"* — a **domain** error, not an infrastructure one. Enqueue → Redis → worker → Mongo works across container boundaries, and `ARCH-1`'s split survives deployment.

**`ARCH-3` was verified live rather than assumed.** From inside `ai-service`: a request to `http://api:5000/uploads/...` with no token returned **401**, the same request with the shared token returned **404** (auth passed, no such file), and the origin allow-list refused `http://evil.example/...`, `file:///etc/passwd` and an off-path URL on the gateway's own origin.

**Redis has no volume, deliberately.** It holds BullMQ job state only, which `DEP-4` already classifies as transient and excludes from backups — restoring it would replay stale jobs against restored data. Losing it on restart costs in-flight jobs, which are retryable. Asserted in the suite so the decision reads as a decision.

**Nothing is bind-mounted from the host.** The suite asserts no service has a `type: bind` mount, which covers the development database, the host's uploads and anything else in one statement. An earlier version of that check scanned for `data/db` and failed on mongo's own **container** path, which is correct and required — matching on mount type is both accurate and stricter.

**Two addresses for the gateway, both correct.** Containers reach each other by service name (`GATEWAY_BASE_URL=http://api:5000`); the browser is outside the compose network and cannot resolve `api`, so the bundle is built with `VITE_API_URL=http://localhost:5000/api`. `FE-4` made that possible — before it, six components hardcoded an origin and no non-localhost build existed.

**One thing found only by building.** `main.py`'s `__main__` block ran `uvicorn.run("main:app")`, which only resolves from inside `app/`. Nothing had ever started the service that way, so it had never failed; a container `CMD` was the first thing to try it. Corrected to `app.main:app`.

**Mutation proof, four of them.** Pointing `REDIS_URL` at localhost fails 2 assertions; mounting `uploads_data` into `ai-service` fails 2; removing the AI service's token fails 2; giving the worker the API command fails 3. `docker-compose.yml` restored and verified by SHA-256 (`ae9799bd2dec52c7`).

**Two items opened, both recorded rather than absorbed.** `DEP-11`, the 6.86GB image carrying an unused CUDA stack — the CPU-only fix was implemented and reverted because `download.pytorch.org` does not resolve from this network. `DEP-12`, the fourteen end-to-end scripts, which `DEP-5` has now unblocked: they were waiting for exactly this.

**Remediation session, 2026-08-25 (second).** `DEP-12` closed. The system is now verified over real HTTP against the deployed stack for the first time — 45 assertions in `tests/e2e/test_stack_e2e.mjs`, in an **opt-in** group reached with `node tests/run.mjs --group e2e`. A plain `node tests/run.mjs` is unchanged at **40 suites and 2144 assertions** and still needs nothing running.

**The register's premise for this item was wrong, and reading the scripts is what showed it.** `DEP-12` said fourteen end-to-end scripts needed converting and registering. They did not, for three independent reasons:

- **There was nothing to preserve.** Across all fourteen scripts there are **seven** assertions in total — six in `test_quiz_e2e.cjs`, one in `test_flashcard_e2e.cjs`. The rest print and a human reads the output. "Convert their assertions" had no referent.
- **Four of them address a database record that only ever existed on one laptop.** Every `backend/*_e2e.cjs` script hardcodes the ObjectId `6a3932cb4a93cfb853ddd928`. Against the isolated Mongo the deployment starts with — which is the whole point of `DEP-5` — all four 404.
- **Every path they exercise needs the language model.** Quiz, flashcard, summary and chat all route through Qwen, and the compose stack deliberately excludes Ollama. Faking a model response would assert nothing about the system.

So the deterministic prefix those scripts *specified* was written as a real suite instead: sign up, build the academic hierarchy, upload a PDF, watch the job cross every container, and check who may read the result. The model-dependent tail stays manual.

**The single most valuable assertion is one none of the fourteen made.** A lecture uploaded through the gateway reaches `completed` — which means the job crossed gateway → Redis → worker container → AI service (authenticated by `SEC-10`) → document extraction → Mongo, with nothing stubbed anywhere. `ARCH-1`, `ARCH-3`, `SEC-2` and `SEC-10` are all load-bearing on that path and all of them are exercised for real.

**It also corrected an assumption of mine.** The suite first asserted the pipeline could *not* reach `completed` without Ollama. It reached it in half a second: extraction and embedding run locally in the AI service, and only summary, quiz, flashcard and chat need the model. The assertion now says what is true and is stronger for it.

**Mutation proof, two of them, both requiring a rebuild** — which is itself the point: the suite tests the deployed image, not the working tree. Removing `SEC-2`'s ownership check from `uploads.routes.js` and rebuilding let **user B fetch user A's file** (200 instead of 403), caught as a named failure. Stopping the `worker` container left the pipeline at `queued`, caught by the completion assertion. Both restored; `uploads.routes.js` verified by SHA-256 (`95a6cb4778388ca9`).

**A limitation found by running it repeatedly.** The gateway rate-limits to 100 requests per 15 minutes globally, and one run spends about a quarter of that. Unhandled, the second run in a window produced a dozen unrelated-looking failures — "a semester is created" failing with no hint that a 429 three requests earlier was the cause. The suite now aborts on the first 429 and reports `INCOMPLETE` with the reason, because "nothing was verified" and "twelve things broke" are different statements. Restarting the `api` container clears the window; `SEC-7` is the open item in that area.

**Cleanup is asserted, not assumed.** Every lecture the run creates is deleted and then re-fetched to confirm it is gone; measured across a passing run, the deployment's lecture count and upload-volume file count both move by **zero**. Accounts cannot be removed — no delete endpoint exists — so they accumulate in the deployment's disposable database; `docker compose down -v` discards it.

**The fourteen scripts were not deleted.** Removing committed development artifacts is `MAINT-1`, and this item had no mandate to do it. Their disposition is recorded in [`testing.md`](testing.md#the-fourteen-end-to-end-scripts) so the next reader does not re-derive it.

**Remediation session, 2026-08-25 (third).** `DEP-11` closed. The AI service image went from **6.86GB to 2.91GB** — **3.95GB smaller, a 57.6% reduction** — with no application change and no behaviour change.

**The cause was one transitive dependency and one default.** Nothing in `requirements.txt` names `torch`; `sentence-transformers==2.7.0` requires `torch>=1.11.0`, and resolved from PyPI that means the CUDA build. The image carried **18 NVIDIA packages plus triton and cuda-toolkit**, measured at **3443MB of a 6.1GB site-packages** — 56% of the installed tree.

**None of it could ever have run.** `torch.cuda.is_available()` was already `False` in the container; `RERANKER_DEVICE` is `"cpu"`; `docker-compose.yml` reserves no GPU device; and a grep for CUDA across every file in `app/` returns nothing. This was dead weight, not a capability.

**The fix is three lines and changes no versions.** `torch==2.13.0` and `torchvision==0.28.0` are installed from `https://download.pytorch.org/whl/cpu` before the requirements resolve, so `torch>=1.11.0` is already satisfied when pip reaches `sentence-transformers`. The versions are **identical** to what PyPI resolved to — only the compiled variant differs — and both are pinned, so the build stays deterministic. `requirements.txt` was deliberately not touched: `torch` is not imported by `app/`, and declaring it there would break `DEP-2`'s declared-versus-imported check.

It has to be its own `RUN`. Chained with `&&` during `DEP-5`, the PyTorch index leaked into the second install and pip went looking for pydantic on a host that only serves torch builds.

**This was attempted during `DEP-5` and reverted, and the reason it works now is worth recording.** `download.pytorch.org` did not resolve from this network then (`Could not resolve host`) while PyPI answered normally. It returns 200 today. The change was recorded rather than half-applied precisely so it could be picked up when the index came back, which is what happened.

**Verified functionally, in the container, not by inspecting the manifest.** `torch 2.13.0+cpu`, `torchvision 0.28.0+cpu`, `torch.version.cuda is None`, **zero** packages matching nvidia/cuda/triton (was 21). A real tensor matmul runs. A real PDF built with PyMuPDF, a real DOCX built with python-docx and a real PPTX built with python-pptx all extract their text back. The embedding model loads and returns a **768-dimension deterministic vector** — that is the path torch actually serves, and it is the one that would have broken.

The service is healthy, the gateway and the worker both reach it, `SEC-10` still answers 401 without a token, and Qdrant is still reachable from it.

**No artificial mutation was invented, and none was needed.** The before state *is* the proof: the same Dockerfile without this layer produced 6.86GB, `2.13.0+cu130` and 21 CUDA packages, all measured. Removing the layer restores exactly that.

**One unrelated failure was found and is not a regression.** With the full stack running, `node tests/run.mjs` failed `test_document_formats.py` with `MemoryError` — raised inside the **host** virtualenv importing `torch.distributed.tensor`, a path this change cannot touch. The host suites load their own torch and transformers while seven containers already hold a copy. With the stack stopped the run is green at 40/2144. Recorded in [`DEPLOYMENT.md`](../../../DEPLOYMENT.md) rather than as a register item, because it is a property of running both at once on one machine.

**Remediation session, 2026-08-25 (fourth).** `DEP-9` closed. Both production branches now run and are asserted — 51 assertions in `tests/e2e/test_production_config.mjs`, in the opt-in `e2e` group. A plain `node tests/run.mjs` is unchanged at **40 suites and 2144 assertions**; the e2e group is now **2 suites and 96 assertions**.

**The entry named two branches, and both were live the moment `DEP-5` shipped.** `docker-compose.yml` sets `NODE_ENV: production`, so `auth.controller.js:6-7` and `error.middleware.js:12` had already been executing for a day before anyone asserted what they did. "Unexercised" became "unobserved" without anyone deciding it.

- **Cookies**: `Set-Cookie` carries `HttpOnly; Secure; SameSite=None` on both the access and refresh tokens. The development `SameSite=Lax` value is asserted absent, so the branch is proved by which value appeared rather than by which variable was set.
- **Errors**: an error body is exactly `{success, message}` — no `stack`, no `error` object — on 401 and 404 alike. The development branch returns both.

**The register predicted the risk correctly and it is real.** It said "sessions would break without TLS". The deployment serves `Secure` cookies over plain HTTP. Browsers treat `http://localhost` as a trustworthy origin and accept them, which is why the deployment works as shipped — **and why the failure is invisible until it is moved.** On any non-localhost host without TLS the browser silently discards the session cookie and every login appears to succeed and then fail. That boundary is now stated in [`DEPLOYMENT.md`](../../../DEPLOYMENT.md) rather than left to be discovered.

Nothing was changed to work around it. Adding TLS is out of `DEP-9`'s scope, and weakening the cookie flags to make a TLS-less deployment convenient would have thrown away the branch this item existed to verify.

**CORS was verified and reads more confusingly than it behaves.** With a fixed `origin` string the middleware answers *every* request with the configured origin, so a hostile origin does receive an `Access-Control-Allow-Origin` header — just not its own, which is what makes the browser refuse the response. The assertion is therefore "the hostile origin is never echoed back", not "no header is present"; the latter would have been wrong.

**Configuration is asserted against running containers, never against files.** Eight service URLs are read from the live process environment and then *used* — Mongoose connects, ioredis answers `PONG`, Qdrant returns 200, the AI service returns healthy. A variable being set is not evidence that the branch it feeds was taken, which is the exact mistake this item existed to prevent.

**Mutation proof, five of them, all through the deployment.** Pointing the worker's `REDIS_URL` at localhost fails 3; breaking the API's `AI_SERVICE_URL` fails 2; emptying the AI service's `GATEWAY_SERVICE_TOKEN` fails 2 — including the *correct* token being refused, which is `SEC-10` failing closed; pointing `FRONTEND_URL` at the wrong origin fails 2; building the frontend against the wrong API origin fails 1. All restored, `docker-compose.yml` verified by SHA-256 (`ae9799bd2dec52c7`).

**One of those mutations exposed a weak assertion of mine, which is why it was worth running.** The frontend check was `bundle.includes(configuredOrigin)` — and `apiConfig.js` keeps `http://localhost:5000/api` as its literal fallback, so that substring is present whatever the build used. A bundle built against `http://wrong-api.example` contained **both** origins and passed. The assertion now requires that *every* API origin in the bundle is the configured one, and the mutation fails it naming both.

**What is NOT verified, stated plainly.** There is no TLS, no reverse proxy and no cloud environment here. What this proves is *production-like under Docker*. Real production remains unverified, and the cookie behaviour above is the specific thing that will differ.

**Remediation session, 2026-08-25 (fifth).** `AI-7` closed. `/ready` now reports whether the AI service can actually work; `/health` still reports only that the process is up. 31 assertions in `ai-service/test_health_readiness.py`. The runner is **41 suites and 2176 assertions**.

**The distinction is the whole fix.** Both endpoints returned a static literal, and `/ready` in particular claimed the service was ready whether or not Qdrant was reachable — the one dependency without which nothing works, since every retrieval and every ingestion path goes through the vector store. A probe that always answers yes is worse than no probe, because it is trusted.

    liveness   /health   the process is up. Consults nothing.
    readiness  /ready    Qdrant answered. 200 or 503, and it says which.

**`/health` was deliberately left alone.** It is the container healthcheck, and a healthcheck that failed because a *peer* was down would restart a perfectly healthy process and fix nothing. Verified in the deployment: with Qdrant stopped, `/health` stayed **200** while `/ready` returned **503** naming the DNS failure, and readiness recovered on its own once Qdrant came back.

**Dependencies were classified from the code, not assumed.**

| | Init | Classification |
|---|---|---|
| FastAPI process | — | liveness |
| Qdrant | lazy singleton | **required** — probed |
| Embedding model | lazy, hundreds of MB | reported if resident, **never loaded by a probe** |
| Ollama / LLM | lazy; `ChatOpenAI()` does no network I/O | **optional** — never probed, can never fail readiness |
| Redis | — | not applicable: declared in requirements.txt, imported by nothing in `app/` |

**Two traps avoided, both of which would have looked reasonable.** Loading the embedding model in the probe would have made readiness a denial of service against itself — asserted explicitly: after a probe, the singleton is still `None`. And probing Ollama would mark a working deployment unready, because it is not in the stack at all and only generation needs it.

The probe also builds its **own** short-timeout client rather than reusing `vectorstore.py`'s process-wide singleton. That singleton is cached for the life of the process, so a probe sharing it would keep reporting success long after Qdrant went away — the exact failure this item existed to remove.

**Mutation proof.** Reverting `readiness_report` to a static always-ready value — the pre-AI-7 behaviour — fails **11** assertions. `health.py` restored and verified by SHA-256 (`2bb6bc54e1d50b80`).

**One existing assertion had to change, and it was strengthened.** `SEC-10`'s suite asserted `/health` and `/ready` both answer **200** without a credential. Once `/ready` became truthful it answers 503 whenever Qdrant is down — which is always, when that suite runs with no stack. Pinning 200 would have meant readiness could never report a real outage without failing a security test. It now asserts the property `SEC-10` actually protects, **never 401**, plus a separate assertion that liveness stays 200 unconditionally.

**Remediation session, 2026-08-25 (sixth).** `DEP-8` closed. Retrieval's measurements now reach the log. 32 assertions in `ai-service/test_retrieval_metrics.py`. The runner is **42 suites and 2208 assertions**.

**The register's finding was wrong in the direction that mattered, and verifying it is what found that.** It said metrics were "emitted for a collector that does not exist", and that the instrumentation was already done — only a collector was missing. In fact **nothing was emitted at all**.

The values were passed only as `extra={...}`, which attaches them to the `LogRecord` as attributes. `app/main.py` configures logging with `logging.basicConfig`, whose default format is `%(levelname)s:%(name)s:%(message)s`: it renders the message and drops every attribute. Calling the real helper produced exactly this, and nothing else:

    INFO:app.langchain.reranker:RAG Retrieval Pipeline Completed

So the recorded fix — attach a collector — would have attached a collector to a stream carrying no measurements. Every retrieval timed itself, counted its documents, and threw the numbers away.

**The fix adds no infrastructure, because none was warranted.** The fields are now part of the message as `key=value` pairs, so they survive any formatter and can be read straight out of `docker compose logs` with grep. `extra=` is kept as well and is not redundant: it costs nothing, and a structured handler would still find the values as typed record attributes.

Standing up Prometheus and Grafana to close a **Priority 4** item would have been the wrong trade. Monitoring is deferred by decision, and `DEP-5` and `DEP-9` both restated that. There is no metrics endpoint, no `prom-client`, no `prometheus_client` and no scrape configuration anywhere in the repository — verified, and now asserted, so the decision cannot be quietly reversed.

**One thing the audit noticed and the suite now guards.** The query text is never logged, only `query_length`. A student's question is their content, and a metrics line is exactly the place it would leak unnoticed.

**Mutation proof, two of them.** Reverting to `extra`-only — the pre-DEP-8 behaviour — fails **13** assertions, with the diagnostic showing the bare line above. Adding a Prometheus service to `docker-compose.yml` fails **2**, which proves the no-observability-stack assertions are load-bearing rather than decorative. Both restored; `reranker.py` verified by SHA-256 (`6c57c3f56cbb3cac`) and `docker-compose.yml` back to `ae9799bd2dec52c7`.

**Six documents repeated the incorrect claim** that metrics were "emitted... for a collector" and have been corrected to say what is now true.

**Remediation session, 2026-08-25 (seventh).** `AI-4` closed. A lecture can be re-indexed in place, and the whole store can be rebuilt from MongoDB and `backend/uploads/`. 47 assertions in `backend/test_lecture_reindex.js` and 28 in `ai-service/test_reindex_overwrite.py`. The runner is **44 suites and 2283 assertions**.

**Almost all of the machinery already existed, which is why the fix is small.** `IngestionSession` has always carried an `overwrite` flag, and `_handle_duplicates_and_purge` has always issued a filtered delete on `lecture_id` + `source_type` before inserting. Point ids are a deterministic `uuid5` over `lecture_id:source_type:index:checksum`, so identical content re-ingested lands on identical ids and upserts in place rather than duplicating.

What was missing was a way to ask. `document_service.process_document` never set the flag, so `POST /api/v1/video/revectorize` was the only caller that could reach overwrite mode at all. The register's phrasing — "re-indexing exists for video transcripts only" — was exactly right.

**Three changes, each reusing what was there.** The AI service's lecture route accepts `overwrite` and forwards it. The gateway gained `POST /lectures/:id/reindex`, ownership-checked through `getLectureById` and answering **202** because embedding is queued work. And `lecture.worker.js` gained job-name routing — `reindex-lecture` sets the flag and falls through to the same handler — mirroring what `video.worker.js` already did. **No new queue, no new worker, no schema change.**

**`scripts/reindex.mjs` is the bulk rebuild**, and what it does NOT do is the important part: it never drops the collection. Each job purges only its own source, so a rebuild is safe against a live store and safe to run twice. Dropping first would make everything unsearchable for the duration and lose it entirely if the rebuild failed part way.

**A failed re-index leaves the lecture no worse off.** `markLectureQueued` deliberately does not clear `cleanText`, `chunkCount` or `vectorizationStatus`: the currently indexed passages stay searchable until new ones replace them, and a failure that sent nothing purged nothing. Asserted.

**One change was written, measured, and removed.** The register's second note — that clearing a source leaves its passages indexed — looked like a one-line fix to the purge's empty-input guard. It is not: both loaders reject empty input *before* the pipeline starts, so nothing can reach that guard. Shipping it would have been dead code carrying a comment that claimed a gap was closed. It was reverted and the gap is now `AI-9`, with the reason recorded so nobody re-derives it.

**Mutation proof, two of them, and the second exposed a mistake of mine.** Removing the overwrite flag from the re-index job fails 2 assertions. Bypassing the ownership check fails 4, with the diagnostic showing a stranger successfully queueing a job against another user's lecture. My first attempt at that second mutation edited the wrong function — a single-occurrence replace hit `getLecture` rather than `reindexLecture` — and the suite passed, which for a moment looked like a gap in the suite rather than a gap in the mutation. Both restored; `lecture.controller.js` (`6bb896dfbafcd5e2`) and `lecture.worker.js` (`fa0d0d089dfec1f9`) verified by SHA-256.

**`DEP-10` is materially reduced but not closed** — see its entry.

---

# 1. Critical Security

~~### SEC-7 — No rate limiting on credential endpoints~~
**Medium** · Priority 3 · `backend/src/app.js`

A single ceiling of 100 requests per 15-minute window applies across the whole API. Sign-in, sign-up, and refresh get no stricter treatment, and the limit is not per-user or per-route.

**Impact:** Credential stuffing and brute-force attempts are constrained only by a limit generous enough for normal browsing.
**Fix:** Apply a stricter, separately-keyed limit to the authentication routes.

---

# 2. Architecture

### ~~ARCH-4 — Chat history is process-local~~
**Medium** · Priority 3 · `ai-service/app/langchain/chains.py`

Conversation history for prompting is held in the AI service process, bounded by turn count and session count.

The code documents this constraint explicitly. It is correct for a single instance and blocks horizontal scaling: a user's requests landing on different processes would see different history.

**Impact:** The AI service cannot be replicated without history becoming inconsistent.
**Fix:** Move the store behind a shared backend when a second instance is needed. Not before — the current design is deliberate and adequate at one instance.

---

# 3. Backend



### ~~BE-10 — Ownership comparison assumes a field that may be absent~~
**Low** · Priority 4 · `backend/src/modules/lecture/lecture.service.js`

Three ownership checks call `lecture.uploadedBy.toString()` with no null guard, at lines 54, 66 and 87. A lecture record predating the `uploadedBy` field throws, and the central error handler returns 500 where 403 belongs.

Found on 2026-08-05 during `SEC-2`, outside the item being worked. Note that this is a failure to *deny cleanly*, not a failure to deny — the request still does not succeed.

**Impact:** A confusing status code on legacy records, and an error path that reads as a server fault rather than an access decision. No access is granted.
**Fix:** Treat a missing `uploadedBy` as unowned and refuse, matching how `utils/uploadOwnership.js` already fails closed on the same condition.

### ~~BE-11 — One service still logs to the console~~
**Low** · Priority 4 · `backend/src/modules/lecture/lecture.service.js`

`deleteLecture` answers a failed storage deletion with `console.error('Cloudinary deletion failed:', error)`. It is the last unstructured log line in `backend/src/modules/`.

Found on 2026-08-15 while closing `BE-3`, which converted every console call in quiz, flashcard and chat. Lecture was **not** in `BE-3`'s scope — the register classifies it as a convention-following module and `BE-3`'s fix named four others — so it was reported rather than folded in.

**Resolution (2026-09-15):** This defect was incidentally resolved during the implementation of **BE-7**, which replaced Cloudinary storage with local disk storage. The `deleteLecture` method was rewritten and now exclusively uses the structured `pino` logger (`logger.warn` and `logger.error`). No `console.*` statements remain in `lecture.service.js`.

**Impact:** Minimal but real. One unstructured line in an otherwise structured stream is enough to break a log parser on the path it sits on, which is the reason `BE-3` existed.

---

# 4. AI Service

### ~~AI-1 — `lecture_id` still carries video identifiers~~
**CLOSED** · Medium · Priority 3 · `ai-service/app/services/video_service.py`

**Resolution (2026-09-27):** The identifier cleanup was completed by removing `lecture_id` entirely from video transcript chunks and using `video_id` for UUIDv5 generation and Qdrant retrieval. `AI-4`'s re-indexing mechanism ensures legacy vectors are cleanly replaced. Backward compatibility for purges was handled by issuing deletes for both `lecture_id` and `video_id`.

**Correction to the original entry:** it recorded video content as unreachable through chat. It was reachable. The video sidebar posts to the lecture chat route with a video id, and `lecture_id` held that same id, so the two errors cancelled. The defect was the overload, not unreachability.

**Impact:** Cleanly separated identifiers across collections. Live video chat is correctly scoped using `video_id`.
**Fix:** Stopped writing `lecture_id` on video chunks, removed `lecture_id` assertions from `test_video_scope.py`, and updated `ingestion.py` / `retriever.py` to prioritize `video_id`.

### ~~AI-9a — Clearing a source leaves its passages indexed~~
**Low** · Priority 4 · `ai-service/app/langchain/ingestion.py`

Clearing a transcript to empty removes it from MongoDB and leaves every one of its passages in Qdrant, still matching queries. Retrieval answers from content the student deleted.

**Found while closing `AI-4`, and it is not the flag it looks like.** Overwrite mode purges before inserting, so "overwrite with nothing" would be the obvious fix — but **both loaders reject empty input at construction**, before the pipeline runs: `DocumentListLoader` raises `NonRetryableIngestionError` on an empty list and `TranscriptLoader` does the same. Nothing can reach the purge that way. `AI-4` briefly carried a guard for it; it was removed once measured, because it was unreachable code with a comment claiming otherwise.

**Resolution (2026-09-27):** Implemented `purge_source` in the AI service's ingestion pipeline. It allows explicit deletion of all passages in Qdrant for a given `lecture_id` and `source_type` without running any document loaders. Verified by `test_reindex_overwrite.py`.

**Impact:** Deleted content stays searchable. Small in practice — it needs a transcript cleared rather than corrected — and dishonest in a way a student would notice.
**Fix:** A purge-only entry point that skips the loader: build the session, call the existing filtered delete, insert nothing. `ai-service/test_reindex_overwrite.py` section 7 already asserts the current boundary and would need inverting.

### ~~AI-5 — Default ingestion leaves superseded passages in place~~
**Medium** · Priority 3 · `ai-service/app/langchain/ingestion.py`

Overwrite mode is implemented and correct, and no standard processing path uses it. Re-ingesting changed content adds new passages without removing the ones they replace.

**Resolution (2026-09-27):** `ingest_langchain_documents` and `ingest_transcript` now default to `overwrite=True`. When a known source is updated, its old passages are purged before new ones are inserted.

**Impact:** Stale content remains retrievable alongside its replacement, and a student can receive an answer grounded in a superseded version.
**Fix:** Use overwrite mode when reprocessing known content. Depends on AI-4.

### ~~AI-6 — The reranking flag on the base retriever does nothing~~
**Medium** · Priority 4 · `ai-service/app/langchain/retriever.py`

The base retrieval factory accepts a reranking parameter, logs that it was requested, and returns the unmodified retriever. Reranking is applied by the wrapping layer.

**Resolution (2026-09-27):** The unused `use_reranking` parameter was completely removed from the `get_retriever` base factory, matching the actual implementation where reranking is handled correctly at the caller level when needed.

**Impact:** A caller passing the flag at the base level silently receives unranked results.
**Fix:** Remove the parameter, or honour it.

### ~~AI-8 — The assignment guidance endpoint has an empty body~~
**Medium** · Priority 3 · `ai-service/app/api/assignment.py`

A registered, callable endpoint that performs no work and returns nothing.

**Resolution (2026-09-27):** The dead `/api/v1/assignment/{assignment_id}/guidance` endpoint was deleted completely from `assignment.py` since it had no frontend callers and no implementation.

**Impact:** The API advertises a capability that does not exist.
**Fix:** Remove it until implemented. See also DB-2.


### AI-9 — Chunk sizes are split between configuration and code
**Medium** · Priority 4 · `ai-service/app/langchain/ingestion.py`, `services/summary_service.py`

Transcript chunking reads its parameters from central configuration. Document chunking, slide chunking, and summarization chunking use inline constants.

**Impact:** Retrieval quality can only be tuned for one content type without a code change, in a service that otherwise centralizes configuration completely.
**Fix:** Move the remaining values into the settings object.

### AI-10 — Two capabilities are built but unreachable
**Low** · Priority 4 · `ai-service/app/langchain/chains.py`, `prompts.py`

Notes generation and concept explanation have complete chains, registered prompts, and pinned active versions — and no endpoint.

**Impact:** Finished work delivers no value and is maintained without being exercised.
**Fix:** Expose them, or remove them.

### ~~AI-11 — A dedicated language-model wrapper is dead code~~
**Low** · Priority 4 · `ai-service/app/services/llm/qwen_service.py`

A service class wrapping the model with streaming and error handling is defined and instantiated at import. Nothing imports it. Generation goes through the framework's chat model directly.

**Resolution (2026-09-15):** Confirmed unreachable. The `qwen_service.py` file was deleted. The active implementation remains LangChain `ChatOpenAI`.

**Impact:** A developer tracing the generation path finds this file first and it is the wrong one.
**Fix:** Delete.

### ~~AI-12 — Superseded module copies and empty package directories~~
**Low** · Priority 4 · `ai-service/app/`

Two `.bak` modules sit beside their live counterparts in the API and services layers. Four package directories — named for embeddings, prompts, LLM, and vector-store concerns — contain only initializers, while all four responsibilities live in the framework layer.

**Resolution (2026-09-25):** Three inactive `.bak` files and five obsolete package directories (`embeddings`, `prompts`, `llm`, `vectorstore`, and `services/llm`) were confirmed completely unreachable and were deleted.

**Impact:** The directory tree points a reader to four wrong locations.
**Fix:** Delete both.

---

# 5. Frontend

### FE-11 — Two pages fall back to a fixed test ObjectId
**Medium** · Priority 3 · `frontend/src/features/flashcards/pages/FlashcardDeck.jsx`, `features/lecture/pages/LectureSummaryPage.jsx`

Both read an id from the route and, when it is absent, substitute the same literal ObjectId `6a3932cb4a93cfb853ddd928`. `FlashcardDeck` is routed at `/flashcards` with no id at all, so the fallback is what it always uses. Both comments say the value is "for MVP testing".

Found on 2026-08-15 while closing `FE-10`, which removed the third occurrence of the same literal.

**Impact:** A request goes out for a record belonging to whoever owns that id. Ownership checks make it a 403 or 404 rather than a leak, so the visible symptom is a page that fails for no stated reason — but it is a request for someone else's material, sent on the student's behalf.
**Fix:** Decide what each page does with no id: `/flashcards` needs either a real deck-selection source or an honest empty state, and the lecture page can simply require the param. This is not the same defect as `FE-10` — nothing invented is displayed — which is why the `FE-10` guard scopes its ObjectId check to the subject page rather than the whole corpus.

### ~~PROG-1 — Academic progress is never computed~~
**Medium** · Priority 3 · `backend/src/modules/subject/subject.model.js`, `modules/user/user.model.js`

`Subject.progress` and `User.streak` both exist as `Number` fields defaulting to `0`. Neither is ever written: the only assignment anywhere is `progress: 0` when Classroom sync creates a subject. No code computes completion from lectures, quizzes, or assignments.

Recorded on 2026-08-13 during `FE-7`, which needed a progress source and found none.

**Resolution (2026-09-27):** Implemented product logic for academic progress and user streak. `Subject.progress` is now dynamically computed in the backend as the ratio of 'parsed' assignments to total assignments. `User.streak` is driven by a new `lastActiveDate` tracker updated on four active study endpoints (quiz submission, assignment upload, lecture viewing, and chat streaming).

**Impact:** Even once `API-1` exposes subject reads, every subject will report 0% and every streak 0 days, because nothing advances them. A client wiring itself to these fields would display a real value that is permanently meaningless — which is how `FE-7`'s fabrication started.
**Fix:** Decide what progress *means* first — lectures processed, quizzes passed, assignments submitted — and compute it from records that already exist. This is a product decision before it is an implementation.

### ~~FE-2 — Two context providers hold mock data and are consumed by nothing~~
**Medium** · Priority 3 · `frontend/src/shared/context/UserContext.jsx`, `features/semester/context/SemesterContext.jsx`

Both are mounted at the application root. One holds a fabricated user identity with a name, major, streak, and remote avatar URL; the other holds a fixed semester and four hardcoded subjects with invented progress values. **No component reads either.**

**Resolution (2026-09-25):** Both `UserProvider` and `SemesterProvider` (along with their associated custom hooks) were genuinely dead prototype contexts. They have been deleted and removed from `App.jsx`.

**Impact:** They present a complete-looking user and course structure that no part of the application uses, and would be the first place a developer looks for user state.
**Fix:** Delete, or wire to the real API.

### ~~FE-3 — Five pages bypass the API client layer~~
**Medium** · Priority 3 · `frontend/src/features/`

Two pages call the shared HTTP client directly; three use native fetch with a **hardcoded backend host and port**.

**Resolution (2026-09-26):** Extracted network operations from five components into their respective service modules (`videoApi.js`, `chat.service.js`, `lectureApi.js`, `flashcardApi.js`, `quizApi.js`) and updated the components to consume the service layer. All newly extracted endpoints were added to `test_service_clients.js` to assert the boundary mechanically.

**Impact:** The services directory does not describe how the application talks to the backend. Features that appear unimplemented there are implemented in pages, and vice versa. The hardcoded hosts break on any address change.
**Fix:** Move all network access into the client layer.

### ~~FE-5 — The assignment client calls an endpoint that does not exist~~
**Medium** · Priority 3 · `frontend/src/services/assignmentApi.js`

A submission function targets an assignment submit route. The backend exposes upload, get, and status only.

**Resolution (2026-09-26):** The frontend `submitAssignment` client method was dead code, its `/assignments/:id/submit` backend endpoint did not exist, and no callers existed. The dead client method was removed rather than creating an unused backend endpoint.

**Impact:** The call always fails.
**Fix:** Remove it, or implement the endpoint.

### ~~FE-6 — The flashcard page fetches a relative path that does not resolve~~
**Medium** · Priority 3 · `frontend/src/features/flashcards/pages/FlashcardDeck.jsx`

It fetches a root-relative `/api/...` path, which resolves against the dev server origin rather than the backend host.

**Resolution (2026-09-27):** FE-6 was already resolved during FE-3. `FlashcardDeck.jsx` was refactored to use `getFlashcardsByLecture` from the flashcard service layer. The service uses the shared API client rather than the old root-relative fetch path. Therefore FE-6 no longer represents active technical debt and no separate implementation was required.

**Impact:** The request does not reach the backend without a proxy, and none is configured.
**Fix:** Use the shared client.

---

# 6. Database

### ~~DB-1 — The assignment solution schema is never written~~
**Medium** · Priority 3 · `backend/src/modules/assignment/assignment.model.js`

A fully specified sub-document — answer, explanation, source citations with chunk references, retrieval metadata — plus two of five status values that are never reached.

**Resolution (2026-09-15):** The unused `solution` sub-document was removed from the `Assignment` schema. The unreachable status values had already been cleaned up previously. The schema now accurately reflects the implemented capabilities.

**Impact:** The schema describes a solving capability that does not exist. A reader concludes the feature is far more complete than it is. Paired with AI-8.
**Fix:** Remove the sub-document and the unreachable statuses until the capability is built.

### ~~DB-2 — Missing indexes on hot lookup paths~~
**Medium** · Priority 3 · `backend/src/modules/auth/auth.model.js`, `chat/chat.model.js`

The refresh token collection has **no index on the token value**, which is the lookup key on every session refresh. The conversation collection indexes lecture and user separately but has no compound index for the pair that every lookup uses.

**Resolution (2026-09-27):** An index was added for `Token.token` to support refresh-token lookup. A compound `{ lectureId: 1, userId: 1 }` index was added for Conversation lookup. No query or authentication behavior was changed.

**Impact:** Both degrade as data grows, on paths exercised by every session refresh and every chat load.
**Fix:** Add both indexes.

### ~~DB-3 — No uniqueness constraint on generated study material~~
**Medium** · Priority 3 · `backend/src/modules/quiz/quiz.model.js`, `flashcard/flashcard.model.js`

Retention rests on an application-level check with a gap between the lookup and the write. Two concurrent first requests can both find nothing and both generate.

**Resolution (2026-09-27):** Quiz and FlashcardDeck schemas now both have unique, sparse indexes on `lectureId` and `videoId`. Existing application-level duplicate checks (`findOne`) remain. The database-level uniqueness constraint closes the concurrency/race-condition gap. Live database index creation was not verified since an actual MongoDB instance was not available during validation.

**Impact:** Duplicate quizzes or decks for one lecture, with no rule for which is authoritative. Notably, Classroom import solves the equivalent problem correctly with sparse unique indexes.
**Fix:** Add a unique index per parent reference.


### ~~DB-4 — No migration tooling~~
**CLOSED** · Priority 3 · Backend

**Resolution (2026-09-27):** Installed and configured `migrate-mongo`. A `migrations` folder and `migrate-mongo-config.js` were added, configured to use `process.env.MONGODB_URI`. An `npm run migrate` script was added to `package.json`.

Schemas are enforced at the application layer only. A schema change applies to new documents while existing ones keep their previous shape. There is no versioning, no migration step, and no seed data.

**Impact:** Any schema evolution silently produces mixed-shape collections.
**Fix:** Adopt a migration tool before the first breaking schema change.

### ~~DB-5 — Refresh tokens accumulate indefinitely~~
**CLOSED** · Priority 4 · `backend/src/modules/auth/auth.model.js`

**Resolution (2026-09-27):** Added the `{ type: Date, expires: 0 }` TTL index declaration to the `expiresAt` property in the `Token` schema. Mongoose will now instruct MongoDB to automatically purge expired tokens in the background.

Expired records are deleted only when a refresh happens to encounter one. Tokens from abandoned sessions are never removed.

**Impact:** Unbounded growth of a collection queried on every refresh. Compounds DB-2.
**Fix:** Add a time-to-live index on the expiry field.

### ~~DB-6 — Two models are defined and unreferenced~~
**Low** · Priority 4 · `backend/src/modules/classroom/classroom.model.js`, `notification/notification.model.js`

One is superseded by the sync run model; the other has no writer and its routes are stubs.

**Resolution (2026-09-25):** The legacy `ClassroomSync` and `Notification` models were completely unreachable and have been deleted. Their legacy existence assertions in tests were removed. The MongoDB collections (`classroomsyncs`, `notifications`) remain untouched as intended.

**Impact:** Both appear active to a reader inventorying the data model.
**Fix:** Delete.

### ~~DB-8 — No uniqueness constraint on a user's semester number~~
**CLOSED** · Priority 4 · `backend/src/modules/semester/semester.model.js`

**Resolution (2026-09-27):** Applied a unique compound index on `{ userId: 1, number: 1 }` in the `Semester` schema. This properly enforces uniqueness at the database level against concurrent upserts.

`Semester` has no index on `(userId, number)`. `setActiveSemester` upserts on that pair, which prevents duplicates for sequential requests — the case onboarding produces — but two simultaneous requests can both miss the existing row and both insert.

Found on 2026-08-15 while closing `API-6`, which did not add the index because that meant changing a model outside the item's scope.

**Impact:** Low and self-limiting. A duplicate would leave a user with two records for the same semester number, and because deactivation runs first, only one would be active — so `resolveActiveSemester` still behaves. The route is a single onboarding click, which is not a realistic concurrency source.
**Fix:** A unique index on `(userId, number)`, matching the pattern `Subject` already uses for `(semesterId, googleCourseId)`. `Semester` is one of the two collections that does not exist in any database yet, so adding it now costs nothing.

### ~~DB-7 — Duplicated and unwritten fields~~
**CLOSED** · Priority 4 · `user.model.js`, `video.model.js`, `quiz.model.js`, `flashcard.model.js`

**Resolution (2026-09-27):** Removed `classroomConnected` from `userSchema` (now derived via `ClassroomConnection`). Removed unused `summary` and `notes` from `videoSchema`. Added Mongoose `pre-validate` hooks to `quizSchema` and `flashcardDeckSchema` to ensure exactly one of `lectureId` or `videoId` is provided.

The user's Classroom-connected flag duplicates state the connection record already establishes, and the two can disagree. Video free-text summary and notes fields are never written. Quiz and flashcard records permit both a lecture and a video reference while requiring neither.

**Impact:** Fields that suggest behavior the system does not have, and one that can contradict its own source of truth.
**Fix:** Derive the flag rather than storing it; remove the unwritten fields; require exactly one parent reference.

---

# 7. API Design

### ~~API-3 — No route to list assignments~~
**CLOSED** · Priority 3 · `backend/src/modules/assignment/assignment.routes.js`

**Resolution (2026-09-27):** Added `GET /api/assignments` to list all assignments belonging to any subject owned by the authenticated user. Added `listAssignmentsForUser` in `assignment.service.js`.

Upload, get-by-identifier, and status exist. There is no list, despite an assignment workspace surface in the client.

**Impact:** The client cannot enumerate a student's assignments.
**Fix:** Add a list route filtered by owner.

### ~~API-4 — Ambiguous not-found responses~~
**CLOSED** · Priority 4 · quiz, flashcard controllers

**Resolution (2026-09-27):** Split the missing lecture check and the missing structured summary check into two distinct error messages in `quiz.controller.js` and `flashcard.controller.js`.

A missing lecture and a lecture without a structured summary return the same message.

**Impact:** A student whose lecture merely needs summarizing is told it does not exist. Since the summary is a hard prerequisite, this is the most common path into the error.
**Fix:** Distinguish the two.

### ~~API-5 — The gateway API is unversioned~~
**CLOSED** · Priority 4 · `backend/src/routes/api.routes.js`

**Resolution (2026-09-27):** Verified that the gateway is properly versioned at `/api/v1` in `app.js` and `apiConfig.js`. No changes were needed, closed as already resolved.

No version segment, no deprecation process, no changelog.

**Impact:** Any breaking change breaks clients silently.
**Fix:** Version before any external consumer exists.

### ~~API-7~~ — Some endpoints put their payload beside the envelope, not inside it
**Low** · Priority 4 · `backend/src/modules/assignment/`, `lecture/`, `quiz/`, `flashcard/`
### ~~TEST-2 - The frontend has no verification of any kind~~
**CLOSED** · Priority 3 · `frontend/`

The frontend repository relies on static analysis for some known-bad patterns (fabricated data, bad linting) but has no verification of its actual logic.

**Impact:** Every component change is a manual testing burden, and logic bugs in authentication, routing, or state transitions will reach users undetected.
**Fix:** Introduced Vitest, React Testing Library, and JSDOM (swapped to happy-dom) as a lightweight verification stack. Added component tests for `ProtectedRoute` and `DashboardPage` mocking the API and context layer to test authentication and state transitions. Integrated into the global test runner.

---

# 8. Testing

### TEST-2 — The frontend has no verification of any kind
**High** · Priority 3 · `frontend/`

No test file, no framework, no manual script.

**Impact:** This is where verification would have caught the most: seven stub clients, two mock providers, and five layer-bypassing pages all shipped undetected.
**Fix:** Add a runner and cover the API client layer first.

### ~~TEST-3 — Several verification scripts are stale~~
**CLOSED** · Priority 4 · Root, `backend/`, `ai-service/`

**Resolution (2026-09-27):** Retired and deleted superseded `.py` and `.cjs` end-to-end scripts. Moved remaining manual test scripts into `scripts/scratch/`.

At least one calls a route without credentials that now requires authentication and would fail for reasons unrelated to its purpose. Several reference hardcoded record identifiers that will not exist in a fresh database.

**Impact:** A failure cannot be distinguished from a stale script, which erodes trust in the whole set.
**Fix:** Repair or retire them; parameterize the identifiers.

### TEST-4 — No retrieval evaluation set
**Medium** · Priority 4 · `ai-service/`

Scripts verify structural properties of retrieval — that filters exclude, that reranking reorders — which is the right approach. What is missing is a fixed corpus of questions with expected results.

**Impact:** Retrieval quality cannot be compared across changes. A change that made answers worse would pass every script.
**Fix:** Build a small labelled evaluation set and measure against it.

---

# 9. Deployment

### DEP-1 — The project is not under version control
**Critical** · Priority 1 · Repository root

No repository, no history, no branches, no tags. Consequently no rollback target, no blame, no review mechanism, and no way to bisect a regression.

**Impact:** There is no recovery path from a bad change other than fixing forward. Every other item in this register is harder to address safely without it. Combined with TEST-1, the project has neither a safety net nor a way to detect it needs one.
**Fix:** Initialize version control. Its prerequisite is met: SEC-6 is closed, the root ignore file exists, and `backend/test_secret_hygiene.js` proves through git's own matcher that no secret, upload, dependency tree or local database would be committed. Run that suite immediately before `git init`.


### ~~DEP-7~~ — The AI service has no environment template
**Medium** · Priority 3 · `ai-service/`

Every setting has a default, so the service starts unconfigured, but the set of overridable variables exists only inside the settings object.

**Impact:** Configuration is undiscoverable without reading source.
**Fix:** Add a template.

---

# 10. Documentation

### ~~DOC-2~~ — Comments contradict the code they describe
**Low** · Priority 4 · `classroom.service.js`, `lecture.service.js`, `assignment.controller.js`

A docstring states the token accessor has no caller; the sync worker uses it. The storage helper's name and comments describe uploading to a cloud provider; it writes locally. An assignment comment describes reusing cloud upload.

**Impact:** Comments are trusted more readily than code and mislead accordingly.
**Fix:** Correct them alongside ARCH-2.

### ~~DOC-4~~ — The assignments feature document denies ownership checks that exist
**Low** · Priority 4 · `docs/project-memory/features/08-assignments.md`

Its Discrepancies section states: "**No route verifies ownership**, and upload does not verify that the target subject belongs to the requesting user."

All three assignment routes verify ownership. `uploadAssignment` resolves the target subject's owner and refuses with 403 before the file is stored or any record written; `getAssignment` and `getAssignmentStatus` both resolve the owner through `assignment.subjectId` and refuse likewise. All use `resolveSubjectOwner` and `isOwnedBy` from `utils/ownership.js` — the helpers `SEC-3` introduced.

Found on 2026-08-15 during `DOC-3`, whose approved scope for this file covered only its format claims, so it was left in place rather than corrected silently.

**Impact:** Lower than most documentation drift, because it understates security rather than overstating it — a reader is not misled into trusting a check that does not exist. The cost is wasted work and lost confidence: a contributor may re-implement a check that is already there, or conclude the document cannot be relied on at all.
**Fix:** Replace the claim with what the routes actually do, and note that ownership is inherited through the subject rather than stored on the assignment. One paragraph, no code. Worth checking the same document's remaining discrepancies at the same time, since this one predates `SEC-3` and others may predate later closures.

---

# 11. Performance

### PERF-1 — No caching layer
**Medium** · Priority 4 · AI service, gateway

No cache in front of embedding, retrieval, or generation. Identical questions are answered from scratch every time.

Reuse of *stored results* exists — a generated quiz is returned rather than regenerated, and duplicate detection avoids re-embedding — but there is no request-level cache.

**Impact:** Repeated questions cost full retrieval and generation on locally-hosted models, where throughput is bounded by the host.
**Fix:** Cache retrieval results by question and scope. Measure first — this is not yet a demonstrated bottleneck.

### PERF-2 — Assignment extraction is serialized
**Low** · Priority 4 · `backend/src/jobs/assignment.worker.js`

Concurrency of one, against five for the other queues.

**Impact:** Assignment extraction queues behind itself. Given that extraction calls the model, this may be deliberate memory protection — but it is unexplained.
**Fix:** Document the reason or raise the limit.

### PERF-3 — No client-side request coordination
**Low** · Priority 4 · `frontend/src/`

Server state is fetched per component on mount with no caching, deduplication, or invalidation. Two components mounting the same resource fetch it twice.

**Impact:** Redundant requests and no shared freshness model.
**Fix:** Adopt a data-fetching layer when the frontend is genuinely wired. This was recorded as blocked by `FE-1`, which closed on 2026-08-13 — but by **deleting** seven unused fabricated clients rather than wiring anything, so the blockage stands. What actually blocks it is `FE-3`: most components still fetch directly instead of through the client layer, and there is no shared surface to add caching to.

### ~~PERF-4~~ — `GET /lectures` returns every lecture's full extracted text
**Medium** · Priority 3 · `backend/src/modules/lecture/lecture.service.js`, `modules/lecture/lecture.controller.js`

`getLectures` runs `Lecture.find(query).sort('-createdAt')` with **no projection**, so each lecture is returned whole — including `rawText`, `cleanText`, `documentMetadata`, and the entire `structuredSummary` with its key concepts, terminology and exam topics. A single 50-page PDF contributes well over 100 KB of text that no list view reads.

Recorded on 2026-08-15 while closing `FE-12`, which made the route live for the first time. The endpoint had always behaved this way; nothing called it, so nothing paid for it.

**Impact:** Grows with the student's library rather than with what is displayed. A term's worth of lectures could make the subject page transfer several megabytes to render a list of titles and dates — on every mount, since there is no caching (`PERF-3`). It also means extracted lecture text crosses the network to a client that has no use for it.

**Fix:** Add a `.select()` listing the fields a list needs — `title`, `subjectId`, `status`, `pages`, `documentType`, `createdAt`. Deliberately **not** done under `FE-12`, which was scoped to the frontend and to an endpoint that was working rather than broken. Worth pairing with a `subjectId` query parameter so the subject page stops fetching every lecture and filtering client-side, which is the other half of the same inefficiency.

---

# 12. Maintainability

### ~~MAINT-1 — Development artifacts committed alongside source~~
**CLOSED** · Priority 3 · Repository root

**Resolution (2026-09-27):** Deleted all orphaned JSON payloads, media files, captured logs, and an unused `uploads/` directory from the repository root. Moved utility and scratch scripts into `scripts/scratch/`.

Roughly two dozen loose files at the root: sample and test media, ad-hoc scripts, captured process output, saved request payloads. A second upload directory exists that no code path references.

**Impact:** The root does not indicate what the project is. SEC-6's ignore rules now keep the media, captured output and saved payloads out of version control, so this no longer affects what a clone contains — but the files are still in the working tree, and the scripts are still loose at the root.
**Fix:** Move scripts into a dedicated directory; delete media and captured output.

**This item also owns the 13 utility and scratch scripts** (`TEST-1`, closed 2026-08-06). They are not verification and cannot be registered: no assertions, hardcoded machine paths such as `C:/Users/.../long_lecture.mp4`, and in one case a write into the vector store. `ai-service/test_chunking.py` is 28 lines that transcribe a hardcoded video and ingest it; `test_prompt.py` is 14 lines that print a template. They are: root `check_qdrant.py`, `download_long_video.py`, `gen_speech.ps1`, `run_upload.py`; `ai-service/audit_script.py`, `fix_imports.py`, `run_audit.py`, `run_test.py`, `test_chunking.py`, `test_process.py`, `test_prompt.py`, `test_prompt2.py`, `test_retrieval.py`.

Note that SEC-6's ignore rules deliberately keep the root `*.py` and `*.ps1` scripts tracked, on the grounds that they were the project's only verification. That is no longer true — 18 registered suites now cover it — so deleting the scratch files no longer costs coverage. Confirm against `tests/registry.mjs` before removing anything.

### ~~MAINT-2 — Generated metadata records hardcoded values~~
**CLOSED** · Priority 4 · quiz, flashcard, lecture controllers

**Resolution (2026-09-27):** Modified AI service schemas (`SummaryResponse`, `QuizGenerationResponse`, `FlashcardEnrichmentResponse`) to include the model name from `llm_settings`. Updated backend controllers to parse and inject the dynamic model name into metadata records instead of hardcoding `qwen2.5:3b`.

The generating model name is written into stored metadata as a literal string rather than reported by the AI service.

**Impact:** Changing the configured model silently makes all stored metadata wrong, defeating the purpose of recording it.
**Fix:** Return the model identity from the AI service and store what it reports.

---

# Not Technical Debt — Future Enhancements

Never started. Not defects. Owned by [`future-roadmap.md`](future-roadmap.md) and listed here only to keep them out of the register.

| Item | Evidence |
|---|---|
| Hybrid retrieval | Annotated extension point in the reranking layer |
| Query expansion | Annotated extension point before base retrieval |
| Metadata boosting, relevance thresholds | Two annotated extension points |
| Cross-lecture and cross-subject retrieval | Filters supported by the pipeline, unused by callers |
| Assignment guidance | Distinct from AI-8, which is the empty endpoint |
| Video study material generation | Fields defined on video, quiz, and deck records |
| Quiz attempt history and progress tracking | Nothing recorded today |
| Spaced repetition for flashcards | No review state recorded |
| Analytics | Client stub only; no backend or model |

---

# Not Technical Debt — Intentional Design Decisions

These resemble debt and are not. Recorded so they are not "corrected" by someone mistaking them for oversights.

| Decision | Rationale |
|---|---|
| Indexing failure does not fail extraction or transcription | An expensive transcript is not discarded because the vector store was briefly unavailable. Content stays readable while unsearchable. |
| Reranking falls back to unranked results | Degraded ordering beats no answer. |
| Retrieval fails closed without an owner | An omitted filter would silently search every user's material. Failing closed converts a leak into a visible error. |
| Classroom import does not enqueue extraction | Coursework carries a description, not a file. There is nothing to parse. |
| Classroom sync tolerates per-item failure | A run importing four of five courses reports partial with errors attached, rather than failing wholesale. |
| Deterministic sync job identifier | Prevents a double-clicked button from racing two syncs into duplicate records. |
| Transcript segments in their own collection | A long recording produces too many to embed in one document. |
| Owner denormalized onto lecture and video | The value must reach vector metadata; the hierarchy is unavailable at query time. |
| Google tokens encrypted and excluded from default queries | Bounds the blast radius of an over-broad query by design. |
| OAuth state signed with a separate secret | Sharing the session secret would make a state value a usable login token. |
| Deterministic flashcard stage before AI enrichment | Produces a usable deck without the model. |
| Quiz answers stripped from responses, scored server-side | The client never holds the answer key. |
| Logout is unauthenticated | A user with an expired access token must still be able to revoke their session. |
| Small transcription model on CPU | A deliberate accuracy trade to run locally without a GPU. |
| Structured-output repair before parsing | Small local models wrap output in formatting predictably. Correcting is better than failing. |
| Classroom integration is read-only and self-restricted on Drive | Broader access is granted than is used, deliberately. |

---

# Summary

## Counts

| Severity | Count |
|---|---|
| **Critical** | 1 |
| **High** | 0 |
| **Medium** | 23 |
| **Low** | 20 |
| **Total** | **44** |

By section: Critical Security 2 · Architecture 1 · Backend 2 · AI Service 9 · Frontend 6 · Database 8 · API Design 4 · Testing 2 · Deployment 2 · Documentation 2 · Performance 4 · Maintainability 2.

Forty-eight entries were resolved and deleted per the rule above: SEC-1, SEC-3, BE-4, SEC-2, SEC-6, TEST-5, TEST-1, SEC-4, SEC-5, SEC-9, DEP-2, DEP-3, DEP-4, AI-3, AI-2, FE-1, FE-8, FE-7, FE-10, DOC-1, DOC-3, FE-12, API-6, API-1, API-2, FE-13, BE-3, FE-9, BE-1, BE-2, SEC-10, ARCH-2, BE-7, ARCH-3, ARCH-1, DEP-6, FE-4, DEP-5, DEP-12, DEP-11, DEP-9, AI-7, DEP-8, AI-4, DEP-10, BE-6, BE-8, BE-9.

**Stage 7 is complete and Stage 8 is under way — the total is 48 and High is 1.** `AI-7`, `DEP-8`, `AI-4` and `DEP-10` are done. `AI-4` closed and opened `AI-9`, so the total was unchanged; `DEP-10` closed without opening anything. The decision on `DEP-10` was to accept Qdrant rebuild/re-indexing as the sole recovery mechanism rather than implementing snapshots, treating the vector store as derived state and accepting the recovery-time tradeoff. Deployment went 6 → 3: `DEP-5`, `DEP-12`, `DEP-11` and `DEP-9` all left, and `DEP-11` was the only one opened. Every one of them was blocked on `DEP-5`, and three of the four were things nobody could see until the stack could actually be built and run. That is the honest arithmetic rather than a win: containerizing the stack revealed an image nobody had ever built and unblocked fourteen scripts that had been waiting for it.

**`DEP-6` and `FE-4` closed together and opened nothing — the total fell to 54.** Deployment dropped from 7 to 6 and Frontend from 7 to 6. Neither was found by reading the register: both came out of the `DEP-5` feasibility audit, which is what a feasibility audit is for.

**`ARCH-1` closed and opened nothing — the total fell to 56 and High to 2.** Architecture dropped from 2 to 1, leaving only `ARCH-4`, which is a deliberate single-instance design rather than a defect. Three of the four structural blockers on `DEP-5` are now gone: the services can run on separate hosts (`ARCH-3`), the tiers can run as separate processes (`ARCH-1`), and storage is honestly described (`ARCH-2`).

**`ARCH-3` closed and opened nothing — the total fell to 57 and High to 3.** Architecture dropped from 3 to 2. It also removed a defect the register had never carried: the unvalidated `youtube` URL reaching `ffmpeg -i`, found while auditing the path and closed inside the migration because a URL transport would otherwise have inherited it in a cleaner form.

**`ARCH-2` and `BE-7` closed together and opened nothing — the total fell to 58 and High to 4.** Architecture dropped from 4 to 3 and Backend from 7 to 6. Two closures in one pass is unusual here and is a property of the pair rather than of the effort: `BE-7` was the single remaining use of the client `ARCH-2` had to stop pretending in, so closing one without the other would have left the most misleading line in the file behind.

**`SEC-10` closed and opened nothing — the total fell to 60 and High to 5.** Critical Security dropped from 3 to 2, its first fall since `BE-2` opened the entry on 2026-08-15. The item was closed with no new environment variable and no new abstraction, because the credential it needed already existed pointing the other way; what it added was enforcement, not configuration.

**`BE-2` closed and `SEC-10` opened, so the total holds at 61 while Backend falls to 7 and Critical Security rises to 3.** The new entry is the missing inbound authentication on the AI service — found by tracing `BE-2`'s token flow and deliberately not absorbed into it, because adding a credential mechanism is a security design decision rather than a refactor. It is the first **High** security item opened since `SEC-9`.

**`BE-1` closed and opened nothing; the total fell to 61 and High to 6.** Backend dropped from 9 to 8. Four of the last five closures have added no entries — the run of items that *connect or repair what already exists* rather than build new surface is still holding.

**`FE-9` closed and opened nothing — the total fell to 62, its lowest recorded.** Frontend dropped from 8 to 7. That is three closures in four that added no entries, and the reason is consistent: this run of items has been *connecting or repairing things that already existed* rather than building new surface.

**`BE-3` closed and `BE-11` opened in its place — Backend holds at 9 and the total at 63.** The new entry is one `console.error` in a module `BE-3` did not name. Medium fell by one and Low rose by one, which is the shape of a closure that resolved a structural problem and left a cosmetic remnant.

**`FE-13` closed and opened nothing, and the total fell to 63 — its lowest since 2026-08-10.** Frontend dropped from 9 to 8. Two consecutive closures have now added no entries, which is what happens when the work is *connecting* things that already exist rather than building new ones: `API-1` and `FE-13` both consumed capability the register had already recorded as present.

**`API-2` closed and `API-7` opened in the same section, so API Design holds at 4 and the total at 64.** The new entry is the payload-placement inconsistency `API-2` deliberately did not fix — a Low, because every current consumer already knows which endpoints nest and which do not. Medium fell by one and Low rose by one; the register has now been at 63–65 for eight consecutive closures, which is what a register looks like when the work is real.

**`API-1` closed and opened nothing — the first closure in seven to do so.** The total fell from 65 to 64 and High from 8 to 7. Every adjacent problem it surfaced was already registered: `PROG-1` for the progress field it now returns, `FE-13` for the subject-creation UI, `API-2` for the error envelope it did not standardise. That is what the register looks like when it is being maintained rather than merely appended to.

**`API-6` closed the day it opened, and opened two more.** `FE-13` records that manual subject creation has a backend and no interface; `DB-8` records that `(userId, number)` has no unique index, so the upsert that prevents duplicate semesters could still be raced. Neither was folded in: one is a UI the unblocked flow does not need, the other a model change outside the item's scope. High fell from 9 to 8 — the register's only remaining High items are now security, architecture and API-shape work, with no missing-capability entry among them for the first time.

**Frontend fell to 8 and Performance rose to 4, with the total unchanged at 63.** `FE-12` closed and `PERF-4` opened — the payload cost of the endpoint `FE-12` made live for the first time. That is six consecutive closures each opening at least one entry. The pattern is now well established enough to state as a rule: **the register grows fastest when work is actually being done**, because nothing surfaces a defect like using the code.

**The total then rose to 64 without any closure.** `API-6` was registered on 2026-08-15 from an investigation alone — no code was written and nothing was closed. It is the largest gap found so far by a considerable margin: **no user can create a semester or a subject by any route**, which makes Classroom sync unusable rather than incomplete and leaves manual lecture upload requiring a `subjectId` that cannot legitimately be obtained. It went unnoticed for eleven days because `API-1` states the records "are real and maintained by Classroom synchronization" — a sentence that told every reader the data existed, so nobody looked.

**`API-1` carries a disproved claim and has deliberately not been rewritten.** Its second paragraph is false: the live database has no `semesters` or `subjects` collections, and nothing can create either. The sentence is left in place so the correction happens when `API-1` is next worked, rather than editing an unrelated open entry while registering this one. **Anyone taking `API-1` should read `API-6` first.**

**Investigation sessions now appear in this log.** Every previous entry records an item being closed. This one records an item being *opened* by an investigation that wrote no code — a deliberate extension of the convention, because the finding is more consequential than several of the closures around it and would otherwise be invisible in the history.

**Documentation stays at 2 and the total at 63.** `DOC-3` closed on 2026-08-15 and `DOC-4` opened in the same section. That is now five consecutive closures that each opened at least one entry, and the mechanism has not changed: closing an item means reading the surrounding material properly, which is when the next defect becomes visible. It happened here even though `DOC-3` changed no code — reading nine documents against the repository was enough.

**The new entry was found by reading, not by searching.** `08-assignments.md` states "No route verifies ownership, and upload does not verify that the target subject belongs to the requesting user." All three assignment routes verify ownership through `resolveSubjectOwner`/`isOwnedBy`, and upload checks the target subject before storing anything — `SEC-3`'s work, from eleven days earlier. The claim is the exact inverse of the code. It matched none of the phrases `DOC-3` was searching for and sat four lines from one that did. It was outside `DOC-3`'s approved scope, which named only the format claims in that file, so it was left in place and registered as `DOC-4` rather than corrected silently.

**These counts were measured, and the previous ones were wrong.** On 2026-08-15 the entry headings were counted programmatically rather than adjusted by hand. The table had drifted: it claimed 63 items when 62 existed, 10 High when 9 did, and a "Progress" section that does not exist — `PROG-1` sits inside Frontend, where it was written. Deployment was listed as 8 and holds 7. Closing `FE-10` (High) and opening `FE-11` and `FE-12` (both Medium) then produced the figures above, which is why the total is unchanged at 63 while High fell by two. A register whose own arithmetic is maintained by hand will drift; counting it is a two-line script and should be done at each closure.

**Frontend rose from 8 to 9 while an item closed.** `FE-10` was deleted and two entries added: `FE-11`, the fixed test ObjectId two other pages fall back to, and `FE-12`, the working lecture endpoint the UI never calls. `FE-12` is the more interesting of the two — it is the opposite of the defect `FE-7` and `FE-10` fixed. Those pages invented data that did not exist; this one hides data that does.

**The total rose despite a closure.** `FE-1` was deleted and **three entries were added** — `FE-7`, `FE-8` and `FE-9`, all found while verifying it. Two of them are more serious than the item being closed: the frontend does not build at all, and the fabricated numbers a student actually sees were never registered. A register that only shrinks is a register that is not being read. AI-1 dropped from High to Medium and AI-4 was narrowed; both remain because both are only partly addressed.

The total is unchanged at 63 because closing `DEP-4` **added** one entry: `DEP-10`, the vector-store gap it deliberately did not cover. A register that absorbed that silently would have recorded more protection than exists.

TEST-1 narrowed twice before closing — High to Medium on 2026-08-06 when the runner landed, then closed the same day once an inventory showed no script remained that could be migrated. Its residue was reassigned rather than dropped: the 14 end-to-end scripts to `DEP-5`, the 13 utility and scratch files to `MAINT-1`. Both entries name the files explicitly.

Of the three entries **added** on 2026-08-06, one remains open: `BE-10`. `SEC-9` was closed on 2026-08-09 and `TEST-5` was added and closed on the day it was found. Both `SEC-9` and `BE-10` were discovered during `SEC-2` on 2026-08-05 and carried unregistered for a day.

Separately recorded: 9 future enhancements, 16 intentional design decisions — neither counted as debt.

## Critical Items

| ID | Title |
|---|---|
| DEP-1 | Project is not under version control — **deferred by decision**, see Stage 2 |

## Recommended Implementation Order

Items struck through are resolved and deleted from the register above; they are left in the sequence so the ordering still reads as written.

**Stage 2 is complete.** `DEP-4` closed on 2026-08-10, so the irreplaceable data can now be backed up and restored by hand. Every Stage 2 item is done except `DEP-1`, which is deferred by decision rather than blocked.

**`SEC-10`, `ARCH-2`/`BE-7`, `ARCH-3` and `ARCH-1` all closed on 2026-08-24.**

`DEP-5`, `DEP-9`, `DEP-10`, `DEP-11`, `DEP-12`, `AI-4`, `AI-7`, and `DEP-8` are all CLOSED as of the roadmap verification session.

**`TEST-2` closed.** The total fell to 44 and High is 0.

~~**Next item: `SEC-7`, Express assumes `x-forwarded-for` is authoritative without configuring a trust boundary.** It is **Medium**, Priority 3. It is the highest-severity unblocked item (DEP-1 is Critical but deferred).~~

`DEP-1` is **deferred by decision**, not blocked — version control will be initialized manually once development stabilizes. Its prerequisite remains met, so it can be taken at any time.

**Stage 1 — Stop the bleeding.** Cross-user data exposure, fixable immediately and independently.
~~`SEC-1`~~ → ~~`SEC-3`~~ → ~~`SEC-2`~~

SEC-1 is a one-line filter and should be done first. SEC-2 requires giving the AI service an authenticated fetch path, so it lands third.

**Stage 2 — Establish a safety net. Complete, except the deferred item.**
~~`SEC-6`~~ → `DEP-1` *(deferred)* → ~~`DEP-2`~~ → ~~`DEP-3`~~ → ~~`DEP-4`~~

Ignore rules **before** version control, or live secrets are committed permanently. Then the dependency files and FFmpeg, without which no one else can run the project. Then backups.

`DEP-4` closed at reduced scope and spawned `DEP-10` for the part it did not cover. `DEP-10` is **not** placed in this stage: the vector store is derived, and the better fix for it is `AI-4`'s bulk rebuild rather than a snapshot, so it belongs with the operational work in Stage 8 rather than with the safety net.

The ordering held: SEC-6 found a live token sitting in a shared settings file that a `git init` would have captured in its first commit.

`DEP-1` is deferred to manual execution rather than dropped. Everything it costs still applies until it is done — no rollback target, no history, and no CI to run the new test runner.

**Stage 3 — Make regressions detectable. Complete.**
~~`TEST-5`~~ → ~~`TEST-1`~~ → ~~`SEC-4`~~ → ~~`SEC-5`~~ → ~~`SEC-9`~~

TEST-5 ran first because a guard that passes when the defect is present makes every other suite suspect, and registering more suites before fixing the pattern would have spread it. The audit found one assertion at fault rather than a family, so the rest needed no change. TEST-1 then closed: six suites that already asserted were registered, and an inventory showed nothing else could be. SEC-4 then closed the password-hash exposure, SEC-5 the refresh-token lifetime, and SEC-9 the one route family SEC-3 did not reach.

Closing SEC-9 last was the right order for a reason worth keeping: it is the item whose fix most depended on the runner being trustworthy. The check broke a sibling suite that the new suite could not have detected, and only the full runner surfaced it.

**Stage 4 — Repair broken user-facing features. Complete, apart from the reduced `AI-1`.** Each was independently shippable.
`AI-1` (reduced) → ~~`AI-3`~~ → ~~`BE-4`~~ → ~~`AI-2`~~

AI-1 first: the entire video pipeline currently produces content no user can reach, which is the largest amount of working machinery delivering zero value.

*That rationale did not hold — the content was reachable. See the corrected AI-1 entry. What remains of AI-1 is a naming cleanup and no longer belongs at the front of this stage; `AI-3` is the next unstarted item here.*

**Stage 5 — Remove what misleads.** Cheap, and each one currently costs every reader time.
~~`FE-1`~~ → `DOC-1` → `API-1` → ~~`DB-1`~~ → ~~`AI-11`~~ → ~~`AI-12`~~ → ~~`DB-6`~~ → ~~`FE-2`~~

Deletions, mostly. Highest ratio of clarity gained to effort spent in the register.

**Stage 6 — Restore architectural consistency.**
`BE-2` → `BE-1` → `BE-3` → `API-2` → `FE-3` → `FE-4`

BE-2 first because it is contained. BE-1 is the largest single piece of work here and resolves BE-3 and API-2 substantially as a side effect.

**Stage 7 — Unblock deployment.**
~~`ARCH-2`~~ → ~~`ARCH-3`~~ → ~~`ARCH-1`~~ → `DEP-5` → `DEP-9`

Storage must become real before the services can be separated, and they must be separable before deployment is meaningful. This is the longest-running stage and the one with the most sequencing constraints.

`ARCH-2` closed on 2026-08-24 without making storage external, which changes what the rest of this stage inherits. Local disk is now the **stated** storage layer rather than a disguised one, and moving to a provider is recorded as a future option requiring signed URLs rather than as pending work. `ARCH-3` is therefore the item that still blocks separating the services, and it is unchanged by the closure.

**Stage 8 — Operational maturity.**
`AI-7` → `DEP-8` → `AI-4` → ~~`DEP-10`~~ → `AI-5` → `DB-2` → `DB-3` → `DB-4`

`DEP-10` sat immediately after `AI-4` deliberately: closing `AI-4`'s bulk rebuild resolved it outright, since a vector store that can be regenerated does not strictly require a snapshot. We accepted the recovery time tradeoff. Taking `DEP-10` first would have built a backup for data that should not have needed one.

Everything else is Low priority and can be addressed opportunistically alongside work already touching the relevant code.
