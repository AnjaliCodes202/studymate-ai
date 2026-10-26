# Deployment

## Status

**Not deployed. No deployment mechanism exists.**

This document describes what is present, which is a local development setup, and states plainly what is absent. It does not describe an intended or planned deployment — nothing in the repository specifies one.

Absent from the repository:

- No `Dockerfile`, `docker-compose` file, or container definition of any kind
- No continuous integration or deployment configuration
- No infrastructure-as-code, orchestration manifests, or provisioning scripts
- No process manager configuration, service definitions, or startup scripts
- No reverse proxy or TLS configuration
- No monitoring, alerting, log aggregation, or metrics collection
- No version control — the project is not a Git repository
- No staging or production environment definitions

Two empty files at the repository root are named for captured container output. Both are zero bytes and no container definition accompanies them.

The system runs on one machine, started by hand, with every service address resolving to a local host and port.

Last verified against the repository: 2026-08-04.

---

# Environments

**One environment exists: local development.**

There is no staging or production environment, and no configuration distinguishing them beyond a single environment-name variable. That variable is read in two places, and its effects are worth knowing because they are the only environment-conditional behavior in the system:

| Setting | Development | Production |
|---|---|---|
| Error responses | Full message, error object, and stack trace returned to the client | Message only for expected errors; a generic message otherwise |
| Session cookies | Not marked secure; lax same-site policy | Marked secure; none same-site policy |

The production branches have never been exercised. Setting the environment name to production would change cookie behavior in a way that requires TLS, which nothing in the repository provides.

---

# Runtime Topology

Five processes plus three data services, all on one host.

```mermaid
graph TD
    subgraph host["Single Host"]
        Vite[Vite Dev Server<br/>:5173]
        Node[Node Process<br/>:5000<br/>API + 4 workers]
        Py[Uvicorn<br/>:8000<br/>AI service]
        Ollama[Ollama<br/>:11434]

        Mongo[(MongoDB<br/>:27017)]
        Redis[(Redis<br/>:6379)]
        Qdrant[(Qdrant<br/>:6333)]
        Disk[/backend uploads/]
    end

    Vite --> Node
    Node --> Mongo
    Node --> Redis
    Node --> Py
    Node --> Disk
    Py --> Qdrant
    Py --> Ollama
    Py --> Disk
    Py -->|fetch documents| Node
```

Two coupling facts define this topology:

**The API and its workers share one process.** Background workers are started by importing them at API startup. There is no separate worker process to deploy, scale, or restart independently.

**The gateway runs as two Node processes.** `npm start` runs the API (`src/server.js`), which serves HTTP and enqueues jobs; `npm run worker` runs the background tier (`src/worker.js`), which consumes the four BullMQ queues and serves no HTTP. Both need MongoDB and Redis; only the API needs a port. Before `ARCH-1` closed on 2026-08-24 the API started the workers by importing them, so the two tiers could not be started, stopped, restarted or scaled independently. **Both must be running** for uploads to be processed — an API with no worker accepts work and never performs it.

**The gateway holds all uploaded material on its own disk, and the AI service reads none of it directly.** Documents and video are both fetched back over HTTP from the gateway's authenticated uploads route. Until `ARCH-3` closed on 2026-08-24 video was read by absolute filesystem path, which meant the two services could not be placed on different hosts without changing code; that constraint is gone.

What replaces it is a network requirement. `GATEWAY_PUBLIC_URL` must be an address the **AI service** can actually reach, and `GATEWAY_BASE_URL` on the AI service must hold the same value — it is the only origin that service will fetch a video from, so a mismatch fails closed rather than fetching from somewhere unexpected. The gateway's disk remains the only copy of every uploaded byte, so it still must not be ephemeral.

Together these mean the system is not currently separable into independently deployable units, regardless of how the service boundaries are drawn.

---

# Startup

No script starts the system. Each part is started manually, and ordering matters.

| Order | Component | Notes |
|---|---|---|
| 1 | MongoDB | The gateway exits if this is unreachable |
| 2 | Redis | Queues fail without it; the gateway still starts |
| 3 | Qdrant | The AI service creates its collection on first use if absent |
| 4 | Ollama, with the configured model pulled | All generation fails without it |
| 5 | AI service | First request loads the embedding and reranking models |
| 6 | Gateway | Connects to the database, then listens and starts workers |
| 7 | Frontend dev server | |

The gateway's dependency on the database is the only enforced one — it does not listen until the connection succeeds, and exits on failure. Every other dependency fails at request time rather than at startup.

Two additional runtime requirements cannot be satisfied by a package manifest:

- **FFmpeg must be installed and on the path.** It is a command-line tool, so pip cannot install it. Video transcription invokes it as an external command to extract audio; **nothing else in either service uses it**. It is declared in the header of `ai-service/requirements.txt` and in [Developer Guidelines](../development/developer-guidelines.md#installation) with per-platform install commands. Since `DEP-3` closed on 2026-08-10 the AI service **logs a warning at startup** when it is absent and starts anyway, and video processing fails with an explicit error naming FFmpeg instead of a bare command-not-found. `ai-service/test_ffmpeg_dependency.py` guards both behaviours.
- **Model artifacts must be downloadable on first use.** The embedding and reranking models are fetched from a model registry the first time they load.

---

# Build

| Component | Build |
|---|---|
| Frontend | Vite production build; default configuration, no customization |
| Gateway | None. Runs from source. |
| AI service | None. Runs from source. |

The frontend build produces static output, but nothing serves it — there is no static hosting configuration and no proxy in front of the API.

The gateway's development mode uses a file watcher configured to ignore the uploads directory and test artifacts, which prevents an upload from triggering a restart mid-processing.

---

# Configuration and Secrets

## Backend

Configuration comes from environment variables loaded at process start, with defaults supplied inline at each read site.

The environment template is thorough and unusually well annotated. It documents each required value, explains why the OAuth state secret must differ from the session signing secret — because sharing them would let an OAuth state value be replayed as a session cookie — and warns that changing the token encryption key makes every stored Google credential permanently undecryptable.

The template's defaults are development placeholders. Notably, the session signing secrets are literal placeholder strings, which would be a live secret in any deployed instance.

One value is documented but not read: the template specifies a combined queue connection URL, while the code builds the connection from separate host and port variables.

## AI Service

**No environment template exists.** Every setting has a default in the central settings object, so the service starts unconfigured, but the set of overridable variables is discoverable only by reading that object.

One setting is no longer optional in practice. `GATEWAY_SERVICE_TOKEN` must match `AI_SERVICE_TOKEN` on the gateway, and since `SEC-10` it guards traffic in both directions: without it every document fetch is refused with 401, taking lecture processing and assignment extraction with it, **and** the gateway refuses to call the AI service at all. An `ai-service/.env` file now exists holding that one value; it is a live secrets file and is covered by `SEC-6`.

**The AI service must still not be exposed.** `SEC-10` closed the open door — every `/api/v1` route now requires the shared secret — but the service holds indexed material for every user and should stay bound to loopback or a private network regardless. `/health` and `/ready` remain unauthenticated so a liveness probe does not need the secret; both return a static literal and read nothing.

## Frontend

The base API URL is hardcoded in the shared HTTP client. One module reads it from a build-time environment variable instead, and three pages hardcode it again independently. There is no single place to change where the frontend points.

## Secret Handling

| Secret | Storage |
|---|---|
| Session signing secrets | Environment |
| **How the stack is started** | `docker compose up -d` from the repository root, using `docker-compose.yml` and a `.env` copied from `.env.example` (`DEP-5`, closed 2026-08-25). Full instructions, ports, volumes and limitations are in [`DEPLOYMENT.md`](../../../DEPLOYMENT.md) at the repository root. It is a reproducible deployment **mechanism**, not a hardened production deployment — no TLS, reverse proxy, monitoring, log aggregation, backup schedule or secret manager. |
| Redis connection | Environment, `REDIS_URL` on the gateway — one variable, read by both the API and the worker. Takes the full URL, so `redis://localhost:6379`, `redis://redis:6379` and a managed `rediss://user:password@host:6380` all work without code changes; ioredis parses host, port, credentials, database index and TLS from it. Until `DEP-6` closed on 2026-08-24 the template documented this variable and the code read `REDIS_HOST`/`REDIS_PORT`, so setting it did nothing and the queue silently fell back to localhost. |
| Frontend API address | Environment, `VITE_API_URL` in `frontend/`, **at build time**. Vite inlines it, so a bundle cannot be repointed after it is built — set it before `npm run build` for any deployment that is not localhost. Includes the `/api` suffix; the origin used for `/uploads` is derived from it in `src/services/apiConfig.js`. Until `FE-4` closed on 2026-08-24 six components hardcoded `http://localhost:5000`, which made a non-localhost build impossible. |
| Gateway public URL | Environment, in **both** services — `GATEWAY_PUBLIC_URL` on the gateway and `GATEWAY_BASE_URL` on the AI service, which must match. The absolute URL on each lecture and assignment record is built from it, video URLs are built from it at job time (`ARCH-3`), and it is the only origin the AI service will fetch a video from. Both default to `http://localhost:5000`, the literal `ARCH-2` replaced, so records written before then still resolve. Set it together with `PORT`. |
| Maximum video size | Code, not environment. 2GB, set in `video.routes.js` and mirrored by `MAX_VIDEO_DOWNLOAD_BYTES` in the AI service. Video is deliberately not held to the 50MB document limit — an hour of lecture capture is commonly 0.5–1GB — but it is capped, because since `ARCH-3` an unbounded upload would become an unbounded download and an unbounded temporary file on the other host. |
| Shared gateway ↔ AI service token | Environment, in **both** services — `AI_SERVICE_TOKEN` on the gateway and `GATEWAY_SERVICE_TOKEN` on the AI service. They must match. It authenticates both directions: uploads fetched by the AI service (`SEC-2`) and every gateway call into the AI service (`SEC-10`). Unset, both fail closed with 401. |
| Object storage credentials | Environment, though the service is not used for storage |
| Google OAuth client credentials | Environment |
| Google OAuth state secret | Environment |
| Google token encryption key | Environment |
| Google refresh and access tokens | Encrypted at rest in the database, excluded from default queries |
| User passwords | Hashed with Argon2 |

Google credentials are the best-handled secret in the system: encrypted at rest, field-excluded so a routine query cannot return them, and isolated in their own collection.

No secret manager is used, and secrets are not rotated on a schedule. Two live environment files exist in the working tree alongside the backend template. Both are covered by the root `.gitignore` added by `SEC-6`, so introducing version control will not commit them.

The backend template ships its session signing secrets **empty**. That is deliberate: `jsonwebtoken` throws `secretOrPrivateKey must have a value` on the first sign-in, so an unconfigured instance fails immediately rather than signing every session with a value published in the repository, which is what the previous `supersecret` placeholder did.

---

# Data Persistence

| Store | Location | Durability |
|---|---|---|
| MongoDB | Local instance, with a data directory in the repository tree | Survives restart |
| Redis | Local instance | Queue state only; loss costs in-flight jobs |
| Qdrant | Local instance | Derived index; reproducible by reprocessing |
| Uploaded files | Gateway's local disk | Survives restart; not replicated |

**A manual backup exists for the two irreplaceable stores, since `DEP-4` closed on 2026-08-10.** It is not automatic and does not cover everything — the distinction matters, so it is stated explicitly:

| Store | Covered | Notes |
|---|---|---|
| MongoDB | **Yes** | Every collection, canonical EJSON, BSON types preserved |
| Uploaded files | **Yes** | `backend/uploads/`, byte for byte, hash-verified on restore |
| Redis / BullMQ | **No — deliberately** | Transient. Restoring stale jobs would replay transcription and syncs |
| Qdrant | **No — open gap** | Derived, but `AI-4` means it cannot be rebuilt either |
| Cloudinary | **No — nothing to cover** | `ARCH-2`: configured but bypassed, holds no data |
| Secrets / `.env` | **No — by design** | Must be provisioned separately when restoring |

```
node scripts/backup.mjs                    # from backend/, into ~/studymate-backups
node scripts/restore.mjs <dir> [--force]   # --force is required to overwrite
```

Every backup writes a `manifest.json` recording collection counts, per-file hashes, and the excluded stores with reasons, so the artifact can never imply coverage it lacks.

**Three limits are load-bearing.** The backup is **not point-in-time** — collections are read sequentially from a running database, so stop the gateway first if you need consistency. It is **not scheduled and not offsite**; automating it needs the operational layer `DEP-5` owns. And a restored database is unusable until `backend/.env` is provisioned with the *same* `CLASSROOM_TOKEN_ENCRYPTION_KEY`, or every stored Google token is undecryptable. Qdrant is completely derived state and is recovered by running `node scripts/reindex.mjs` against the restored MongoDB and uploads.

`mongodump` is deliberately not used: the MongoDB Database Tools are a separate install and absent from the development machine, so requiring them would repeat `DEP-3`. The scripts use the driver that ships with mongoose.

The vector store remains the one loss that is recoverable in principle, since it is derived from material held elsewhere — but no reprocessing command exists (`AI-4`), so recovery would still be manual.

---

# Database Migrations

**No migration tooling exists.** Schemas are enforced at the application layer only, and a schema change takes effect for new documents while existing ones keep their previous shape.

There is no migration step in any startup path, no schema versioning, and no seed data. Index definitions are declared on the schemas and created by the driver on connection.

---

# Monitoring and Observability

| Capability | State |
|---|---|
| Structured logging | Partial. The gateway logs structurally in convention-following modules and with unstructured console output elsewhere. |
| Request logging | Present. One record per HTTP request. |
| Retrieval metrics | Emitted as `key=value` fields on one log line — document counts, latencies, model identity, fallback activation — readable with `docker compose logs ai-service \| grep 'RAG Retrieval'`. |
| Metrics collection | **None, by decision.** The metrics go to the log and stay there. `DEP-8` closed by making them legible rather than by adding Prometheus — there is no metrics endpoint and no scrape configuration anywhere, and `ai-service/test_retrieval_metrics.py` asserts none has appeared. |
| Health endpoints | Present on both services, but **static**. They report that the process is running, not that its dependencies are reachable. |
| Error tracking | None. |
| Alerting | None. |
| Distributed tracing | None. Explicit extension points exist in the retrieval pipeline; nothing is attached. |

Health checks warrant emphasis: a successful response from either service does not indicate that the database, queue, vector store, or language model is reachable. Neither endpoint would fail if every dependency were down.

---

# Rollback

**No rollback procedure exists**, and no mechanism supports one.

There is no version control, so there is no previous revision to return to. There are no build artifacts, tags, or releases, and no migration history to reverse. A database and upload backup can now be restored alongside a revert (`DEP-4`), but only if one was taken by hand beforehand — nothing takes them on a schedule.

Recovery from a bad change currently means correcting it forward in the working tree.

---

# Operational Runbook

The repository supports no operational procedures. The following describes what is *possible*, not what is documented or automated.

| Situation | Available response |
|---|---|
| Gateway will not start | Confirm the database is reachable. This is the only startup dependency that halts the process. |
| Processing jobs not running | Confirm Redis is reachable and the gateway process is running, since workers live inside it. |
| Job failed | Failed jobs are retained in the queue and inspectable. Records carry a failure status and, for assignments, an error detail field. |
| Generation failing | Confirm Ollama is running with the configured model available. |
| Retrieval returning nothing | Confirm Qdrant is reachable and the material's indexing status is complete — indexing can fail while processing reports success. |
| Reranking degraded | Retrieval logs record whether fallback activated. |
| Classroom sync failing | Sync run records carry status, stage, per-resource counts, and per-item errors. A revoked grant marks the connection disconnected. |

Sync run records are the closest thing to operational tooling in the system: structured, queryable, and designed to explain partial failure.

---

# Scaling Constraints

Restating what the current topology permits, from [01 — System Architecture](01-system-architecture.md#scalability):

- The API and its workers cannot scale independently, sharing one process.
- Gateway instances are not interchangeable — uploaded files live on individual instance disks with no shared storage.
- The AI service reads video by absolute local path, requiring co-location with the gateway.
- Chat history is held in the AI service process, so a second instance would not share it.
- The language, embedding, and reranking models all execute locally, bounding throughput by the host.
- No caching layer exists in front of retrieval or generation.

Sessions are the one thing that would scale cleanly: they travel in signed tokens rather than server-side storage, so any instance could serve any request.
