# 2. One shared secret for the gateway ↔ AI service boundary

**Status:** Accepted
**Date:** 2026-08-24

## Context

The FastAPI AI service authenticated nothing. None of its eight routers declared a dependency, a security scheme, or middleware, so `POST /api/v1/chat/stream`, `/quiz/generate`, `/summary/generate`, `/assignment/extract` and the rest would run for any caller able to open a socket to port 8000. This was recorded as `SEC-10`, High.

The exposure is not only wasted model time. Per-student isolation rests on the `filters` object the caller supplies — Core Principle 2 — and an unauthenticated caller supplies its own. On a developer machine bound to loopback that is small; the moment the two services sit on separate hosts, it is a direct path to other students' indexed material.

**A shared secret between these two services already existed, running the other way.** [ADR 0001](0001-service-token-for-uploaded-file-access.md) gave the AI service a credential to fetch uploaded documents back from the gateway, held as `AI_SERVICE_TOKEN` on the gateway and `GATEWAY_SERVICE_TOKEN` on the AI service — two names for one value. `SEC-10`'s own register entry named the trap this creates: a reader who sees two token names configured reasonably assumes both directions are covered.

So the question was not whether to use a shared secret. It was whether the reverse direction gets its own.

## Decision

**One secret authenticates both directions of this boundary.**

The AI service requires `Authorization: Bearer <GATEWAY_SERVICE_TOKEN>` on every route under `/api/v1`, validated by `app/security.py` with `secrets.compare_digest`. `ai.client.js` — the single gateway → AI service entry point since `BE-2` — attaches it to every outbound request. The value is the one `SEC-2` already configured. **No new environment variable exists in either service.**

Consequences that follow from it:

- **Misconfiguration closes the boundary, never opens it.** An unset token is checked before the credential, so no configuration makes the comparison optional. The gateway also refuses to *make* a call without one rather than sending it bare — the AI service would answer 401 either way, but that 401 is indistinguishable from a mismatch, and a gateway started without the secret would otherwise emit a stream of them with nothing naming the cause.
- **`/health` and `/ready` stay unauthenticated.** Both return a static literal and read no configuration, no dependency and no database. Requiring the token would mean every liveness probe needs the shared secret, for nothing.
- **Every refusal is identical**, including the misconfigured one. Distinguishing a wrong token from an unconfigured server tells a rejected caller which state the service is in.
- **This is authentication, not authorization.** The credential proves the caller is the gateway and says nothing about which student a request is for. `filters.userId` is still required by `chat.py` on top of it, and the AI service remains the least-privileged component.

## Alternatives considered

**A separate credential per direction.** The textbook answer: each direction gets its own secret, and either can be rotated without touching the other.

It was rejected because the privilege separation is illusory here. Both endpoints of this boundary are the same pair of services, and each already holds a credential the other honours. An attacker who compromises the gateway can read uploaded files directly — impersonating the AI service to fetch them is strictly less than what they already have. An attacker who compromises the AI service is already inside the process that serves the AI endpoints. Neither direction gains anything from a second secret.

What it would have cost is concrete. `GATEWAY_SERVICE_TOKEN` is not a free name on the AI service, so a second pair would have needed invented directional names — four token names for two secrets across two services — which is precisely the confusion `SEC-10`'s entry was written to warn about. It would also have added a key to `backend/.env.example` and an edit to `SEC-6`'s hygiene suite.

If the two services ever stop being one trust unit — separate teams, separate deployment authority, an AI service that serves a second consumer — this decision should be revisited with a new ADR. That is the condition that would make the separation real rather than nominal.

**Middleware over router dependencies.** Enforcing at `@app.middleware("http")` would protect everything not explicitly exempted, so a router added later would be closed by default rather than open by default.

It was rejected because it is invisible in the OpenAPI document, harder to reason about per route, and sits awkwardly with FastAPI's own idiom. The fail-open-by-default risk it addresses is real, so it was closed a different way: `test_gateway_auth.py` enumerates the application's own route table and calls every `/api/` route without a credential, rather than checking a list written by hand. A router mounted later without the dependency fails the suite instead of shipping open. The property is guarded by a test rather than by the framework, which is a weaker guarantee than middleware and is recorded here as such.

**mTLS, or a signed per-request token.** Both are stronger and both are the right answer if these services ever cross a network boundary that is not private. Both were rejected as disproportionate to an item whose fix the register described as "require the shared secret on inbound AI-service requests, mirroring what `SEC-2` already does in the opposite direction" — and neither would have been reachable without certificate or key distribution that this project has no mechanism for.
