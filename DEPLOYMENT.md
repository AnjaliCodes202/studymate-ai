# Running StudyMate with Docker Compose

A reproducible way to start all seven processes together (technical debt `DEP-5`).

**This is a deployment mechanism, not a production-hardened deployment.** There is no TLS, no reverse proxy, no monitoring, no centralized logging, no secret manager and no backup schedule. Those are separate roadmap items and are deliberately absent. What this gives you is a single command that brings the whole system up the same way on any machine with Docker.

## Prerequisites

- Docker Engine 24+ with Compose v2 (`docker compose version`)
- Roughly **6 GB of free disk**. The AI service image is 2.91 GB — see [Known limitations](#known-limitations).
- **Ollama running on the host**, if you want generation. It is not part of this stack: it is a large local model runtime with its own lifecycle, and containers reach it through `host.docker.internal`.

## Setup

```bash
cp .env.example .env
```

Then fill in the three required values. Compose refuses to start without them:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

| Variable | Why |
|---|---|
| `JWT_SECRET` | Signs sessions. Must differ from `JWT_REFRESH_SECRET` and from `GOOGLE_OAUTH_STATE_SECRET`. |
| `JWT_REFRESH_SECRET` | Signs refresh tokens. |
| `GATEWAY_SERVICE_TOKEN` | The shared gateway ↔ AI service secret. Both sides **fail closed** without it. |

Everything else has a working default. Google Classroom needs its five values; leave them empty to run without it.

## Build and start

```bash
docker compose build      # the first build downloads the ML stack and takes a while
docker compose up -d
docker compose ps         # all services should be running/healthy
```

Then open **http://localhost:8080**.

## Ports

Only what the browser needs is published. MongoDB, Redis, Qdrant, the worker and the AI service are reachable **only from inside the compose network**.

| Service | Host port | Why |
|---|---|---|
| `frontend` | `8080` → 80 | The application |
| `api` | `5000` → 5000 | The browser calls it directly |
| everything else | *not published* | No reason to expose them, and doing so would put an unauthenticated database on your host |

## Two addresses for the gateway, both correct

This trips people up, so it is worth stating plainly.

- Containers reach each other by **service name**: the AI service is told `GATEWAY_BASE_URL=http://api:5000`.
- The browser is **outside** the compose network and cannot resolve `api`, so the frontend bundle is built with `VITE_API_URL=http://localhost:5000/api/v1`.

They are not inconsistent — they have different audiences.

`VITE_API_URL` is inlined by Vite at **build time** (`FE-4`), so changing it needs `docker compose build frontend`, not just a restart.

## Data

All state lives in Docker-managed named volumes. **Nothing is bind-mounted from the host**, so this deployment cannot see or damage your development database or your local `backend/uploads`.

| Volume | Holds |
|---|---|
| `mongo_data` | MongoDB |
| `qdrant_data` | The vector collection |
| `uploads_data` | Uploaded documents and video, shared by `api` and `worker` |
| `model_cache` | Embedding and reranker artifacts, so a restart does not re-download them |

**Redis has no volume, on purpose.** It holds BullMQ job state only, which `DEP-4` already classifies as transient and deliberately excludes from backups — restoring it would replay stale jobs against restored data. Losing it on restart costs in-flight jobs, which are retryable.

**The AI service mounts no application volume at all.** That is `ARCH-3`: it fetches uploaded files over authenticated HTTP from the gateway rather than reading a shared disk. Mounting `uploads_data` into it would silently undo that, which is why `backend/test_deployment_contract.js` asserts the mount is absent.

## Logs and shutdown

```bash
docker compose logs -f            # everything
docker compose logs -f worker     # one service
docker compose ps                 # health status

docker compose down               # stop, keep the data
docker compose down -v            # stop AND delete the volumes
```

`down -v` destroys the deployment's database and vector store. It does not touch your host development data, which was never mounted.

## What runs where

```
frontend (nginx, static bundle)
    │  browser → localhost:5000
    ▼
api (node src/server.js)  ──────┐  Express only, never workers (ARCH-1)
    │                            │
    ├── mongo   (mongodb://mongo:27017)
    ├── redis   (redis://redis:6379)  ◄── worker (node src/worker.js)
    └── ai-service (http://ai-service:8000)   BullMQ only, never Express
             │
             ├── qdrant (http://qdrant:6333)
             ├── api    (http://api:5000/uploads/…, authenticated — ARCH-3)
             └── ollama (host.docker.internal:11434)
```

## Verifying the deployment

With the stack up, the end-to-end suite drives it over real HTTP:

```bash
node tests/run.mjs --group e2e
```

It is opt-in and never runs during a plain `node tests/run.mjs`, which stays runnable with nothing installed and nothing running. It signs up two accounts, builds a semester and subject, uploads a PDF, waits for the job to cross every container, and checks who may read the result — then deletes everything it created and asserts the deletion.

Two things to know: the gateway rate-limits to 100 requests per 15 minutes and one run spends about a quarter of that, so a few runs in a row will trip it (the suite says so plainly; `docker compose restart api` clears it). And it tests the **built image**, so a source change needs `docker compose build api worker` first.

## What "production-like" means here, and what it does not

The deployment runs with `NODE_ENV=production`, so the production branches are genuinely live: session cookies are issued `Secure; SameSite=None`, and error responses carry only `{success, message}` with no stack trace. `tests/e2e/test_production_config.mjs` asserts both (`DEP-9`).

**There is one gap and it is invisible until you move the deployment.** `Secure` cookies are being served over plain HTTP. Browsers treat `http://localhost` as a trustworthy origin and accept them, which is why this works as shipped. **On any other host without TLS the browser silently discards the session cookie** — every login appears to succeed and then behaves as though logged out.

So:

| | Status |
|---|---|
| Local (`npm run dev`) | verified by the host suites |
| Docker, on localhost | **verified** — this is what the e2e group exercises |
| Any other host, with TLS | unverified; expected to work, nothing here proves it |
| Any other host, without TLS | **expected to break** — sessions will not persist |

Adding TLS is deliberately out of scope. Do not "fix" this by removing the `Secure` flag: that would trade a visible boundary for an invisible one.

## Known limitations

- **The AI service image is 2.91 GB**, most of it the ML stack (`torch`, `sentence-transformers`, `docling`, `faster-whisper`). It was 6.86 GB until `DEP-11` closed on 2026-08-25: `torch` resolved to its CUDA build and shipped 3.4 GB of NVIDIA libraries into a container with no GPU. The Dockerfile now installs `torch==2.13.0+cpu` from PyTorch's CPU index before the requirements resolve. **This is a CPU-only deployment** — adding GPU support means reversing that pin deliberately, not by accident.
- **The first build still takes a while**, mostly downloading the ML stack. Subsequent builds reuse the layer.
- **Ollama is not in the stack.** Without it, generation fails; retrieval, ingestion, upload and the rest still work.
- **Running the stack and `node tests/run.mjs` at the same time can exhaust memory.** The host suites load their own copy of torch and transformers, and the containers are already holding one. On a memory-constrained machine `test_document_formats.py` dies with `MemoryError`. Stop the stack before a full host run.
- `GATEWAY_PUBLIC_URL` is set to the container address `http://api:5000` because the AI service is the consumer that matters (`ARCH-2`, `ARCH-3`). A lecture's stored `fileUrl` therefore holds an address the **browser** cannot resolve. Nothing in the frontend fetches it today — video playback uses the relative `/uploads/...` path resolved against the browser-facing origin — but a future feature that surfaced `fileUrl` directly would need this reconsidered.
- No TLS, reverse proxy, monitoring, log aggregation, backup schedule or secret management. Out of scope by decision.

---

## Cloud VPS Deployment with HTTPS & Auto-Deploy (`docker-compose.prod.yml`)

For a free-of-subscription cloud VM (such as **Oracle Cloud Always Free** or **Azure for Students** Ubuntu VM), use the production overlay alongside [docker-compose.yml](docker-compose.yml):

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
```

What the production overlay adds:
- **`proxy` (`proxy/Caddyfile`):** Automatic Let's Encrypt HTTPS on ports `80`/`443` (works with your custom domain or a free `<PUBLIC_IP>.sslip.io` domain), unbuffered SSE streaming for `/api/*`, and `/uploads/*` routing so `Secure` session cookies work cleanly.
- **Unpublished internal ports:** Direct HTTP ports (`5000` and `8080`) are cleared in production so all external traffic terminates TLS at Caddy.
- **Free Cloud LLM (Groq):** Configure `QWEN_BASE_URL=https://api.groq.com/openai/v1` and `QWEN_API_KEY` in `.env` (see `.env.prod.example`) so AI features run 24/7 without host Ollama.
- **First-time server bootstrap:** Run `bash scripts/deploy-vps.sh` on the VM to install Docker, generate strong random secrets in `.env`, set your domain, and launch the stack.
- **Zero-touch auto-updates on push:** Push the repo to GitHub and configure `VPS_HOST`, `VPS_USER`, and `VPS_SSH_KEY` (and optional `VPS_APP_DIR`) in **GitHub Repository Settings → Secrets and variables → Actions**. Every push to `main` triggers [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) to verify, pull, rebuild, and restart updated containers automatically.
