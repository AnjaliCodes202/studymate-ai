/**
 * The regression suite registry (technical debt TEST-1).
 *
 * This is the ONLY place a suite is named. `run.mjs` executes whatever is
 * listed here and knows nothing else about any individual suite.
 *
 * ADDING A SUITE
 *   Add one entry to the `suites` array of the group whose runtime it needs.
 *   Nothing else changes. A suite qualifies when it:
 *
 *     - asserts, rather than printing for a human to read
 *     - exits non-zero on failure and zero on success
 *     - needs no MongoDB, Redis, Qdrant or running AI service
 *
 * WHY THE OTHER SCRIPTS ARE NOT HERE
 *   The remaining ~27 scripts fall into two groups, and neither is a candidate.
 *
 *   End-to-end scripts drive real HTTP against a running gateway and AI service,
 *   and several connect to MongoDB or Qdrant directly. Registering one would
 *   break the property that makes this runner useful — that it needs no
 *   infrastructure — and it would fail on any machine without the stack up.
 *   Automating those needs orchestration, which is DEP-5.
 *
 *   The rest are utilities and development scratch: hardcoded machine paths, no
 *   assertions, sometimes writing into the vector store. Removing them is
 *   MAINT-1. There is nothing to register.
 *
 * WHAT `item` AND `guards` ARE FOR
 *   `item` is what the suite defends, so a failure names the thing that has
 *   broken rather than only a filename. For suites written against the debt
 *   register that is a debt identifier; for the six that predate it, it is the
 *   development phase they were written to prove. `guards` is the one-line
 *   description used in the summary. Both mirror the table in
 *   docs/project-memory/development/testing.md.
 *
 * REQUIREMENTS
 *   Named prerequisites, resolved once per run by `run.mjs`. A suite whose
 *   requirements are unmet is SKIPPED with the reason shown, never silently
 *   dropped and never counted as a pass.
 */

export const DEFAULT_TIMEOUT_MS = 300_000;

export const GROUPS = [
    {
        name: 'e2e',
        label: 'End to end — against the deployed stack',
        cwd: '.',
        runtime: 'node',
        // OPT-IN. Excluded from a plain `node tests/run.mjs`, which must stay
        // runnable with nothing installed and nothing running. Reach it with:
        //
        //   docker compose up -d
        //   node tests/run.mjs --group e2e
        //
        // DEP-12 opened this group. The register expected fourteen existing
        // scripts to be converted; reading them showed there was nothing to
        // convert -- seven assertions across all fourteen, four of them
        // addressing a hardcoded ObjectId from the author's own development
        // database, and every meaningful path needing a language model the
        // deployment deliberately excludes. This suite asserts the
        // deterministic prefix they specified instead.
        optIn: true,
        requirements: ['stack-running'],
        timeoutMs: 300_000,
        suites: [
            {
                file: 'tests/e2e/test_stack_e2e.mjs',
                item: 'DEP-12',
                guards: 'auth, ownership and the upload pipeline over real HTTP against the deployment'
            },
            {
                file: 'tests/e2e/test_production_config.mjs',
                item: 'DEP-9',
                guards: 'the production cookie and error branches run, and configured URLs resolve'
            }
        ]
    },

    {
        name: 'backend',
        label: 'Backend — API gateway',
        cwd: 'backend',
        runtime: 'node',
        // Every backend suite imports the real modules under test, so the
        // gateway's dependencies must be installed.
        requirements: ['backend-dependencies'],
        suites: [
            {
                file: 'test_lecture_ownership.js',
                item: 'BE-10',
                guards: 'lecture reads and deletes are scoped to the requester and null-safe'
            },
            {
                file: 'test_video_ownership.js',
                item: 'SEC-1',
                guards: 'video list and reads are scoped to the requester'
            },
            {
                file: 'test_auth_rate_limit.js',
                item: 'SEC-7',
                guards: 'authentication endpoints enforce rate limiting'
            },
            {
                file: 'test_ownership_enforcement.js',
                item: 'SEC-3',
                guards: 'inherited ownership on quiz, flashcard, assignment'
            },
            {
                file: 'test_transcript_integrity.js',
                item: 'BE-4',
                guards: 'transcript edits reach the schema'
            },
            {
                file: 'test_transcript_reindex.js',
                item: 'AI-4',
                guards: 'corrected transcripts are re-indexed'
            },
            {
                file: 'test_chat_video_scope.js',
                item: 'AI-1',
                guards: 'video_id plumbing through chat'
            },
            {
                file: 'test_upload_access.js',
                item: 'SEC-2',
                guards: 'authenticated, ownership-checked uploads'
            },
            {
                file: 'test_secret_hygiene.js',
                item: 'SEC-6',
                guards: 'no secret can be committed',
                // Creates a throwaway repository in the temp directory and asks
                // git's own matcher. It never initializes this project — that is
                // DEP-1, and it is deliberately not done here.
                requirements: ['git']
            },
            {
                file: 'test_password_exposure.js',
                item: 'SEC-4',
                guards: 'the password hash is excluded from queries by default'
            },
            {
                file: 'test_refresh_rotation.js',
                item: 'SEC-5',
                guards: 'refresh tokens rotate, and replaying one revokes the family'
            },
            {
                file: 'test_chat_ownership.js',
                item: 'SEC-9',
                guards: 'conversations open only on material the requester owns'
            },
            {
                file: 'test_auth.js',
                item: 'Phase 1',
                guards: 'registration, sessions, and route protection'
            },
            {
                file: 'test_classroom_oauth.js',
                item: 'Phase 9A',
                guards: 'OAuth state signing, token encryption, connection records'
            },
            {
                file: 'test_backup.js',
                item: 'DEP-4',
                guards: 'backup preserves BSON types and files; restore refuses unsafe operations'
            },
            {
                file: 'test_academic_structure.js',
                item: 'API-6',
                guards: 'semester and subject creation, scoped to the requester'
            },
            {
                file: 'test_academic_reads.js',
                item: 'API-1',
                guards: 'semester and subject reads are owner-scoped and leak no existence'
            },
            {
                file: 'test_response_envelope.js',
                item: 'API-2',
                guards: 'every response discriminates with success; errors carry message'
            },
            {
                file: 'test_central_mechanisms.js',
                item: 'BE-3',
                guards: 'known failures use AppError; validation and logging use the shared mechanisms'
            },
            {
                file: 'test_module_services.js',
                item: 'BE-1',
                guards: 'business logic lives in the services and runs without a request'
            },
            {
                file: 'test_ai_boundary.js',
                item: 'BE-2',
                guards: 'every AI-service call goes through the shared client; retry policy is correct'
            },
            {
                file: 'test_lecture_reindex.js',
                item: 'AI-4',
                guards: 'failed lecture ingestion can be re-queued without upload'
            },
            {
                file: 'test_lecture_cascade.js',
                item: 'BE-5',
                guards: 'lecture deletion cascades to Qdrant and derived Mongo records'
            },
            {
                file: 'test_gateway_auth.js',
                item: 'SEC-10',
                guards: 'the gateway presents its service token, and no failure writes it to a log',
                // Section 4 spawns a child node process, because pino-pretty
                // writes from a worker thread and cannot be captured in-process.
                timeoutMs: 120_000
            },
            {
                file: 'test_upload_formats.js',
                item: 'AI-3',
                guards: 'only extractable formats are accepted, and the real extension is stored'
            },
            {
                file: 'test_local_storage.js',
                item: 'ARCH-2, BE-7',
                guards: 'uploads are stored locally under a servable name, and deletion removes them'
            },
            {
                file: 'test_video_transport.js',
                item: 'ARCH-3',
                guards: 'video crosses to the AI service as a gateway URL, never a filesystem path'
            },
            {
                file: 'test_process_separation.js',
                item: 'ARCH-1',
                guards: 'the API enqueues and the worker process consumes; neither starts the other',
                // Section 5 spawns a real worker process.
                timeoutMs: 120_000
            },
            {
                file: 'test_deployment_contract.js',
                item: 'DEP-5',
                guards: 'the compose definition still encodes ARCH-1, ARCH-3 and SEC-10',
                // Reads the RESOLVED compose configuration, so it needs the
                // docker CLI. It skips with a reason when Docker is absent
                // rather than failing, because the runner must not require it.
                requirements: ['docker']
            },
            {
                file: 'test_classroom_sync.js',
                item: 'Phase 9B',
                guards: 'sync pagination, idempotency, partial-failure semantics',
                // Importing the sync worker opens the BullMQ queue connection, so
                // this one logs Redis ECONNREFUSED when Redis is absent. It
                // tolerates that rather than requiring it — every assertion still
                // runs and it still exits 0. The runner captures output and shows
                // it only on failure, so the noise stays hidden.
                timeoutMs: 120_000
            },
            {
                file: 'test_chat_statelessness.js',
                item: 'ARCH-4',
                guards: 'Express payload generation includes chat history for statelessness'
            },
            {
                file: 'test_db_indexes.js',
                item: 'TEST-3',
                guards: 'database schemas declare TTL and unique indexes'
            }
        ]
    },
    {
        name: 'frontend',
        label: 'Frontend — service clients',
        cwd: 'frontend',
        runtime: 'node',
        // The suite imports the real client modules, which import axios.
        requirements: ['frontend-dependencies'],
        suites: [
            {
                file: 'test_service_clients.js',
                item: 'FE-1, FE-12',
                guards: 'every exported client function performs a real request'
            },
            {
                file: 'test_subject_creation_ui.js',
                item: 'FE-13',
                guards: 'manual subject creation goes through the service layer'
            },
            {
                file: 'test_lint_runs.js',
                item: 'FE-9',
                guards: 'npm run lint loads its config, reads the tree and reports no errors'
            },
            {
                file: 'test_no_fabricated_progress.js',
                item: 'FE-7, FE-10',
                guards: 'no rendered page hardcodes progress, subjects, lectures or assignments'
            },
            {
                file: 'test_vitest.js',
                item: 'TEST-2',
                guards: 'frontend components render correctly and protected routes enforce authentication'
            }
        ]
    },
    {
        name: 'ai-service-deps',
        label: 'AI service — dependency declarations',
        cwd: 'ai-service',
        runtime: 'python',
        // Deliberately NOT in the `ai-service` group below. That group requires
        // `python-imports`, which is only met once the dependencies are already
        // installed — so this suite would skip on exactly the machine it exists
        // to diagnose. It reads requirements.txt, the lock file and the source
        // with nothing but the standard library, and needs only an interpreter.
        requirements: ['python'],
        suites: [
            {
                file: 'test_dependencies.py',
                item: 'DEP-2',
                guards: 'every imported package is declared, pinned, and locked in UTF-8'
            }
        ]
    },
    {
        name: 'ai-service',
        label: 'AI service — retrieval and generation',
        cwd: 'ai-service',
        runtime: 'python',
        // These import the real retrieval stack, so they need an environment
        // with the AI service's dependencies installed. On a machine without
        // one they skip, naming the module that would not import. That is an
        // environment precondition, not a defect — the dependency files
        // themselves are guarded by the `ai-service-deps` group above.
        requirements: ['python', 'python-imports'],
        // Importing the retrieval stack pulls in the embedding and reranking
        // frameworks, which is slow on a cold start.
        timeoutMs: 600_000,
        suites: [
            {
                file: 'test_video_scope.py',
                item: 'AI-1',
                guards: 'video_id filtering in retrieval'
            },
            {
                file: 'test_chat_filters.py',
                item: 'SEC-1, AI-1',
                guards: 'owner scoping and the videoId filter'
            },
            {
                file: 'test_gateway_auth.py',
                item: 'SEC-10',
                guards: 'the AI service refuses any caller without the shared gateway secret'
            },
            {
                file: 'test_health_readiness.py',
                item: 'AI-7',
                guards: 'liveness stays cheap; readiness reports the truth about Qdrant'
            },
            {
                file: 'test_retrieval_metrics.py',
                item: 'DEP-8',
                guards: 'retrieval measurements reach the log, and no observability stack appeared'
            },
            {
                file: 'test_reindex_overwrite.py',
                item: 'AI-4',
                guards: 'overwrite replaces a source vectors, scoped, without duplicating'
            },
            {
                file: 'test_session_isolation.py',
                item: 'Phase 8D',
                guards: 'every chat request gets its own conversation history'
            },
            {
                file: 'test_ingestion_video.py',
                item: 'Phase 8B',
                guards: 'transcript chunking, ingestion, deterministic identity'
            },
            {
                file: 'test_video_download.py',
                item: 'ARCH-3',
                guards: 'video is fetched from the gateway only, streamed, capped, and cleaned up'
            },
            {
                file: 'test_chains.py',
                item: 'Phase 7',
                guards: 'chain composition, prompt versions, structured-output repair'
            },
            {
                file: 'test_retrieval_accuracy.py',
                item: 'TEST-4',
                guards: 'retriever fetches relevant docs over irrelevant ones'
            },
            {
                file: 'test_document_formats.py',
                item: 'AI-3',
                guards: 'documents route to a loader that can read them; PPTX keeps slide provenance',
                // Loads Docling on first use, which is slow on a cold start.
                timeoutMs: 600_000
            },
            {
                file: 'test_ffmpeg_dependency.py',
                item: 'DEP-3',
                guards: 'FFmpeg is resolved before use and its absence is legible',
                // Simulates both a present and an absent FFmpeg by controlling
                // PATH, so it never requires the real executable — requiring it
                // would skip the suite on exactly the machine DEP-3 describes.
                // It is here rather than in `ai-service-deps` because it imports
                // video_service, which pulls in the transcription stack.
                timeoutMs: 120_000
            }
        ]
    }
];
