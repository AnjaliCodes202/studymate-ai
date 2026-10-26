# Repository Structure

## Status

**Accurate as of 2026-08-15.**

The repository is a monorepo containing three independently runnable services in sibling directories, with no workspace tooling, no root manifest, and no build orchestration tying them together. Each service is installed, configured, and started on its own.

The repository is **not under version control** — there is no `.git` directory. A root `.gitignore` now exists (`SEC-6`, 2026-08-05), so initializing version control will not capture secrets, uploaded material, dependency trees or the local database. Development artifacts still sit in the working tree alongside source; removing them is `MAINT-1`.

For what the services are and how they interact, see [01 — System Architecture](01-system-architecture.md).

---

# Top-Level Layout

```
Study Budy/
├── backend/            Express API gateway (Node.js)
├── ai-service/         FastAPI AI service (Python)
├── frontend/           React single-page application (Vite)
├── docs/               Project documentation
├── tests/              Regression runner and suite registry
├── data/               Local database data directory
├── uploads/            Root-level upload directory
├── .claude/            Tooling configuration
└── <root-level scratch files>
```

Three of these are service source, plus `tests/`. The rest are runtime or development residue.

| Path | Kind | Notes |
|------|------|-------|
| `backend/` | Source | The API gateway. Owns identity, records, and orchestration. |
| `ai-service/` | Source | The AI service. Owns extraction, indexing, retrieval, and generation. |
| `frontend/` | Source | The web client. |
| `docs/` | Documentation | Contains `project-memory/` (this suite) and nothing else. Two superseded status files sat beside it until `DOC-1` deleted them on 2026-08-15. |
| `tests/` | Source | `run.mjs` and `registry.mjs` — the regression runner and the list of suites it executes (`TEST-1`). The only thing at the root that is not residue. |
| `data/db` | Runtime | Local database data directory. Not source; not portable. |
| `uploads/` | Runtime | Root-level upload directory, distinct from `backend/uploads/`. |
| `.claude/` | Tooling | Local tool settings. |

## Root-Level Scratch Files

The repository root holds roughly two dozen loose files that are not part of any service: sample and test media (`.mp4`, `.wav`, `.pdf`), ad-hoc verification scripts (end-to-end runners, upload drivers, query helpers), captured process output, and saved request/response payloads used while testing retrieval.

These are development artifacts, not source. Nothing in the three services imports them, and no service requires them to run. They are present because the working tree has never been filtered by version control.

**Where new code belongs:** never as a loose file at the root. The one root location that is source is `tests/`, and it holds only the runner and its registry — verification suites themselves live in the service they test.

---

# Backend Structure

```
backend/
├── src/
│   ├── server.js              Process entry point
│   ├── app.js                 HTTP application assembly
│   ├── config/                Third-party client configuration
│   ├── middlewares/           Cross-cutting request handling
│   ├── modules/               Feature modules — the bulk of the code
│   ├── jobs/                  Background workers
│   ├── queue/                 Queue definitions and connection
│   ├── routes/                Route aggregation
│   ├── services/              Outbound integrations
│   └── utils/                 Shared helpers
├── scripts/                   Operational scripts — backup.mjs, restore.mjs
├── uploads/                   Local storage for uploaded video
├── .env / .env.example        Configuration
├── package.json
└── test_*.js / test_*.cjs     Ad-hoc verification scripts
```

## Directory Responsibilities

**`server.js`** — Loads configuration, connects to the database, starts the HTTP listener, and imports the background workers. Importing the workers here is what causes them to run inside the API process; see [01 — System Architecture](01-system-architecture.md#architectural-discrepancies-affecting-understanding).

**`app.js`** — Assembles the HTTP application: security headers, cross-origin policy, body and cookie parsing, request logging, rate limiting, static file serving for uploaded video, route mounting, and the error handler. It defines the request pipeline; it contains no feature logic.

**`config/`** — Configuration of third-party clients. Currently holds the object-storage client.

**`middlewares/`** — Cross-cutting request concerns: authentication, request validation, upload handling, and centralized error translation. Anything that applies across features rather than to one.

**`modules/`** — The primary organizing unit. One directory per domain concept, each self-contained. This is where the majority of backend code lives and where most changes belong.

**`jobs/`** — Background workers, one per deferred workload. A worker sequences a long-running process and records its outcome; it holds no domain rules of its own.

**`queue/`** — Queue definitions and the shared connection. Each queue carries its own retry, backoff, and retention policy.

**`routes/`** — Mostly aggregation. `api.routes.js` mounts each module's routes under its path prefix and contains no handlers. `uploads.routes.js` is the exception: it defines a handler that serves an uploaded file to its owner or to the AI service presenting a service token (`SEC-2`), and is mounted at `/uploads` rather than under `/api`. It lives here rather than in a module because the files it serves belong to several of them.

**`services/`** — Outbound integrations, grouped by external system. Holds the shared AI-service client and the Google API client. This is the layer that knows how to talk to something outside the process.

**`utils/`** — Small shared helpers: the error type, the async wrapper, the logger.

## The Module Pattern

Every feature module follows the same five-file convention:

| File | Role |
|------|------|
| `*.routes.js` | Path definitions, middleware attachment, and handler binding. |
| `*.controller.js` | Request handling: reads input, calls into logic, shapes the response. |
| `*.service.js` | Business logic, independent of HTTP. |
| `*.model.js` | Data schema and persistence definition. |
| `*.validator.js` | Request schema validation. |

The convention is declared consistently but **observed inconsistently**. Several modules have empty service and validator files with their logic residing in the controller instead. The pattern is aspirational in those modules, not descriptive. Which modules those are, and what that costs, is recorded in [04 — Backend Architecture](04-backend-architecture.md).

## Where New Backend Code Belongs

| Adding | Goes in |
|--------|---------|
| A new domain concept | A new directory under `modules/`, following the five-file convention. |
| An endpoint on an existing concept | That module's routes and controller. |
| Logic reused across modules | That module's service, or `services/` if it calls outward. |
| A new deferred workload | A queue in `queue/` and a worker in `jobs/`. |
| A cross-cutting request concern | `middlewares/`. |
| A new external integration | A subdirectory under `services/`. |

---

# AI Service Structure

```
ai-service/
├── app/
│   ├── main.py                Application entry and router mounting
│   ├── api/                   HTTP endpoints, one module per capability
│   ├── config/                Centralized settings
│   ├── langchain/             The retrieval and generation pipeline
│   ├── loaders/               Document loading and extraction
│   ├── schemas/               Request and response contracts
│   └── services/              Capability orchestration
├── requirements.txt           Declared dependencies
├── requirements-lock.txt      Pinned dependency snapshot
└── test_*.py, audit*.py, ...  Ad-hoc verification scripts
```

## Directory Responsibilities

**`main.py`** — Creates the application, mounts one router per capability under a versioned path prefix, and exposes health and readiness endpoints. It contains no logic.

**`api/`** — HTTP boundary. One module per capability: chat, summary, flashcards, quiz, assignment, video, lecture, and a retrieval test surface. These modules translate requests into service calls and shape responses. They hold no pipeline logic.

**`config/`** — A single settings object holding every tunable value: model identities, service addresses, retrieval parameters, chunking sizes, generation temperatures, and active prompt versions. This is the layer that makes models and parameters replaceable without structural change.

**`langchain/`** — The core of the service. Embedding, vector store access, retrieval, reranking, ingestion, prompt definitions, and chain composition. This is where retrieval and generation behavior is decided.

**`loaders/`** — Document loading and text extraction.

**`schemas/`** — Typed request and response contracts for the HTTP boundary.

**`services/`** — Capability orchestration sitting between `api/` and `langchain/`: document processing, video processing, and the four generation capabilities.

## Residual Files

Four empty package directories exist — `embeddings/`, `llm/`, `prompts/`, and `vectorstore/` — each containing only an initializer. Their responsibilities live in `langchain/` instead. They are residue from an earlier layout and define nothing.

Three `.bak` files sit alongside live modules — `api/chat.py.bak`, `api/video.py.bak`, and `services/video_service.py.bak`. They are not imported and are not part of the application.

## Where New AI Service Code Belongs

| Adding | Goes in |
|--------|---------|
| A new capability endpoint | A module in `api/`, plus a router mount in `main.py`. |
| Orchestration for a capability | `services/`. |
| Retrieval or generation behavior | `langchain/`. |
| A new tunable value | `config/` — never inline at the call site. |
| A new request or response shape | `schemas/`. |

---

# Frontend Structure

```
frontend/
├── src/
│   ├── main.jsx               Entry point
│   ├── App.jsx                Root component
│   ├── routes/                Route table and route protection
│   ├── features/              Feature-scoped UI
│   ├── shared/                Cross-feature UI and context
│   ├── services/              API clients
│   └── assets/                Static assets
├── public/                    Served as-is
├── index.html                 Vite entry document
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
├── eslint.config.js
└── package.json
```

## Directory Responsibilities

**`routes/`** — The route table and the guard that redirects unauthenticated users. Every page is lazily loaded, so a route is also a code-splitting boundary.

**`features/`** — Feature-scoped UI, one directory per feature, each holding its own `pages/`, `components/`, and where needed `context/` or `utils/`. A feature's UI does not reach into another feature's directory.

**`shared/`** — Components, layouts, and context used across features: the application shell, navigation, and cross-cutting providers.

**`services/`** — API clients, one per backend area. By convention this is the only layer that performs network calls, and components consume these clients rather than calling directly. Four files currently break that convention and call the backend themselves; they are the exception to follow away from, not toward, and are listed in [06 — Frontend](06-frontend.md#api-integration).

**`assets/`** and **`public/`** — Bundled assets and served-as-is files respectively.

## Where New Frontend Code Belongs

| Adding | Goes in |
|--------|---------|
| A new screen | `features/<feature>/pages/`, plus a route entry. |
| A component used by one feature | That feature's `components/`. |
| A component used by several | `shared/components/`. |
| A backend call | The matching client in `services/`. |
| Cross-feature state | `shared/context/` or the feature's own `context/`. |

---

# Naming Conventions

| Scope | Convention |
|-------|-----------|
| Backend module files | `<module>.<role>.js` — role is one of routes, controller, service, model, validator. |
| Backend workers | `<workload>.worker.js` |
| Backend queues | `<workload>.queue.js` |
| AI service modules | Lowercase snake_case, named for capability. |
| AI service settings | Uppercase constants in a single settings object. |
| Frontend components and pages | PascalCase `.jsx`. |
| Frontend API clients | camelCase `<area>Api.js` or `<area>.service.js`. |
| Metadata written to the vector store | snake_case, with legacy camelCase accepted on read. |

The metadata convention is the one with cross-service consequences: the canonical form is snake_case, and the retrieval layer accepts the older camelCase form so that previously indexed content remains findable.

---

# Configuration and Environment Files

| File | Service | Purpose |
|------|---------|---------|
| `backend/.env` | Backend | Live configuration. Not a template. |
| `backend/.env.example` | Backend | Documented template covering ports, database and queue addresses, token secrets and lifetimes, object-storage credentials, the AI service address, the frontend origin, and the five Google OAuth values. It is unusually well annotated and is the authoritative reference for backend configuration. |
| `ai-service/requirements.txt` | AI service | Declared dependencies. |
| `ai-service/requirements-lock.txt` | AI service | Pinned snapshot of the resolved environment. |
| `frontend/vite.config.js` | Frontend | Build and dev-server configuration. |
| `frontend/tailwind.config.js`, `postcss.config.js` | Frontend | Styling pipeline. |
| `frontend/eslint.config.js` | Frontend | Lint rules. |

**The AI service has no environment template.** Its settings object supplies defaults for every value, so the service starts without configuration, but the set of overridable variables is documented nowhere outside the settings object itself.

---

# Generated and Ignored Paths

| Path | Nature |
|------|--------|
| `*/node_modules/` | Installed dependencies. |
| `ai-service/.venv/` | Python virtual environment. |
| `frontend/dist/` | Build output. |
| `**/__pycache__/` | Python bytecode. |
| `backend/uploads/` | **All** uploaded material — documents, imported Classroom files, and video. Written at runtime and read back by the AI service. |
| `uploads/` (root) | A second upload directory, unreferenced by any code path. |
| `data/db/` | Local database data directory. |

Every path above is covered by the root `.gitignore` added by `SEC-6`. `frontend/.gitignore` remains and is now largely redundant with it; both are harmless together.

`backend/uploads/` is a special case twice over. It is generated at runtime but is also a **load-bearing integration point**, because the AI service reads uploaded video from it directly — so it cannot be treated as disposable build output while that path exists. And its *contents* are ignored while the directory itself is kept, via `backend/uploads/.gitkeep`: video upload uses multer's `diskStorage`, which does not create its destination, so a clone without that directory fails on the first video upload.

The root verification scripts and their small PDF fixtures are deliberately **not** ignored. They are the project's only verification today.

---

# Discrepancies Affecting Repository Understanding

Recorded because each would mislead someone reading the tree. Not fixed here.

**Declared dependencies are incomplete.** Several packages the AI service imports at runtime — the transcription engine, the PDF extraction library, and three LangChain integration packages — appear in neither `requirements.txt` nor `requirements-lock.txt`. Installing from either file produces an environment that cannot start the service.

**The lock file is UTF-16 encoded.** Standard dependency installation expects UTF-8 and will not read it as written.

**Backend queue configuration names differ between template and code.** The environment template documents a single combined queue connection URL, while the connection is built from separate host and port variables. A value set from the template alone is not read.

**Two upload directories exist.** One at the repository root and one under the backend. The backend writes to and serves from its own; the root directory is residue.

**Four AI service package directories are empty.** Their names suggest responsibilities that in fact live in `langchain/`. Reading the tree alone would place embeddings, prompts, and vector-store code in the wrong place.

*Previously listed here: `docs/` contains two superseded status files describing implemented features as pending. Both were deleted by `DOC-1` on 2026-08-15; `docs/` now holds only `project-memory/`. What they got wrong is recorded in [`phases.md`](../development/phases.md#the-two-status-documents-that-were-deleted).*
