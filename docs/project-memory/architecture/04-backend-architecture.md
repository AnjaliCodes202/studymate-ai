# Backend Architecture

## Status

**Implemented and operational.** The API gateway is a modular Express application organized around domain modules, with background workers running in the same process.

The intended structure is a five-file module convention with logic in services and controllers acting as thin adapters. That convention is **declared consistently but observed in only three modules**. Elsewhere, service and validator files exist as empty placeholders and their logic sits in the controller. Both shapes are present in the codebase and a developer will encounter each.

For the gateway's place in the system and its boundaries against the AI service, see [01 — System Architecture](01-system-architecture.md). For the data it owns, see [03 — Database Design](03-database-design.md).

Last verified against the repository: 2026-08-05.

---

# Overview

The gateway is a single Node.js process with three concerns running inside it:

1. **An HTTP application** serving the client, mounted under one API prefix.
2. **Four background workers** consuming from separate queues.
3. **Outbound integration clients** for the AI service and Google.

The process does not begin serving until the database connection succeeds. If that connection fails, it exits rather than starting in a degraded state — the gateway has no useful behavior without its system of record.

Workers are started by importing them at process start. They are therefore not independently deployable, and background load and request load compete for the same event loop. This is the architecture's principal structural limitation and is covered in [01 — System Architecture](01-system-architecture.md#scalability).

---

# Layering

Five layers, from the outside in. Each may call inward, never outward.

| Layer | Responsibility |
|---|---|
| **Application assembly** | Builds the request pipeline: security headers, cross-origin policy, parsing, logging, rate limiting, static file serving, route mounting, error handling. |
| **Routes** | Declare paths, attach middleware, bind handlers. No logic. |
| **Controllers** | Read the request, call inward, shape the response. Own HTTP concerns and nothing else. |
| **Services** | Business logic, expressed without reference to HTTP. |
| **Models** | Schema definition and persistence. |

Two layers sit alongside rather than within this stack:

- **Middlewares** — cross-cutting request concerns applied across modules.
- **Outbound services** — clients for systems outside the process.

The rule the layering encodes: a controller should be readable as a description of an endpoint's contract, and a service should be testable without constructing a request. Where the convention is not followed, both properties are lost together.

---

# Request Pipeline

Every request passes through a fixed sequence before reaching a handler:

1. **Security headers**.
2. **Cross-origin policy** — restricted to the configured frontend origin, with credentials permitted so session cookies are accepted.
3. **Body and cookie parsing**.
4. **Request logging** — structured, one record per request.
5. **Uploaded file serving** — authenticated and ownership-checked. Must stay below cookie parsing, since the session guard reads the access token from a cookie.
6. **Rate limiting** — a fixed ceiling per window applied to the whole API surface, not per route or per user.
7. **Route dispatch** under the API prefix.
8. **Error handling** — terminal.

Uploaded file serving used to be step 1 — an `express.static` mount ahead of every layer above, which made all uploaded material public to anyone holding a URL (`SEC-2`). It is now a route rather than a static mount, and its position in this sequence is load-bearing: moving it back above cookie parsing would leave the session guard unable to see an access token, and moving it above the route dispatch entirely would restore the original defect. `backend/test_upload_access.js` asserts the ordering.

---

# Module Structure

Modules are the primary organizing unit. Twelve exist, one per domain concept.

## The Convention

| File | Role |
|---|---|
| `*.routes.js` | Paths, middleware, handler binding |
| `*.controller.js` | Request/response handling |
| `*.service.js` | Business logic |
| `*.model.js` | Schema |
| `*.validator.js` | Request schema validation |

## How Consistently It Is Applied

| Module | Shape |
|---|---|
| **classroom** | Full convention. The largest module by a wide margin; logic lives in the service, controller is thin. |
| **auth** | Full convention. Service owns credential and token logic. |
| **lecture** | Full convention. Service owns storage, ownership checks, and retrieval. |
| **chat** | Service holds streaming and persistence logic; no validator. |
| **quiz**, **flashcard**, **assignment**, **video** | Controller holds all logic. Service and validator files exist but are **empty**. |
| **semester**, **subject**, **notification** | Routes return empty responses. Controller and service files are empty. Models exist and are written by other modules. |
| **user** | Model only. No routes; consumed by other modules. |

The four controller-heavy modules are where most feature logic actually lives, despite the convention placing it elsewhere. A developer looking for quiz or video behavior will not find it in the service file.

The three stub modules are reachable and authenticated but functionally empty. Their models are real and maintained — subjects and semesters are created by Classroom synchronization — so the gap is a missing read surface, not a missing data model.

---

# Background Workers

Four workers, one per deferred workload, each bound to its own queue with its own policy.

| Worker | Queue | Concurrency | Attempts | Backoff |
|---|---|---|---|---|
| Lecture processing | LectureQueue | 5 | 3 | Exponential from 1s |
| Video processing | VideoQueue | 5 | 3 | Exponential from 1s |
| Assignment extraction | assignment-extraction | 1 | 3 | Exponential from 2s |
| Classroom sync | ClassroomQueue | 5 | 5 | Exponential from 5s |

Policies differ because failure modes differ. Classroom synchronization gets more attempts and a longer initial delay because external rate limits are common and clear slowly. Assignment extraction is serialized to one at a time.

All queues discard completed jobs and **retain failed ones**, so a failure remains inspectable after the fact.

## Worker Responsibilities

A worker sequences a long-running process and records its outcome. Uniformly, each one:

- Writes progress, stage, and status to the record as it advances, which is what the client polls.
- Calls the AI service for the actual work.
- Persists results.
- On failure, marks the record failed and re-raises, so the queue's retry policy applies.

A worker holds no business rules of its own. Where it appears to, that logic belongs in the module's service.

## Retry Classification

Only the Classroom worker distinguishes retryable from permanent failure. It terminates the job outright — rather than consuming its five attempts — when the failure cannot succeed on retry: a revoked grant, a malformed request, a missing scope, or a client-side error other than rate limiting. A revoked grant additionally marks the connection disconnected, since the user must reconsent.

The other three workers treat every failure as retryable.

## Job Identity

The Classroom queue derives a deterministic job identifier from the user. Because a queue ignores an added job whose identifier already exists, this is what prevents a repeatedly-clicked sync button from starting concurrent runs that would race into duplicate records. No other queue uses this mechanism.

---

# Error Handling

Three components, working together.

**A typed application error** carrying a message and status code, marking itself operational — meaning expected and safe to report. Anything thrown that is not this type is treated as a programming fault.

**An async wrapper** used to wrap route handlers so a rejected promise reaches the error handler rather than becoming an unhandled rejection. Modules following the convention use it; the controller-heavy modules use per-handler try/catch instead.

**A terminal error handler** that branches on environment. In development it returns the message, the error object, and the stack. In production it returns the message for operational errors and a generic message for everything else, logging the detail rather than exposing it. The distinction between the two is the operational flag.

The pattern is only as good as its adoption. In the controller-heavy modules, errors are caught locally and turned into responses directly, so the central handler never sees them and their shape differs from the rest of the API.

---

# Validation

Schema-based validation is available as middleware that validates body, query, and path parameters together and converts a failure into a client error before the handler runs.

It is applied in the auth, lecture, and classroom modules. The remaining modules validate inline in the controller, or not at all — several controllers check for required fields with explicit conditionals and return errors directly.

---

# Logging

Structured JSON logging with a configurable level, rendered human-readably in development. HTTP request logging is attached as middleware, producing one record per request.

Adoption is again partial: the modules following the convention log through the logger, while the controller-heavy modules use direct console output. Log output is therefore a mix of structured records and unstructured lines, which matters for anything that would parse it.

No log aggregation or telemetry backend is configured. The AI service emits retrieval metrics as `key=value` fields on one log line; no collector exists, by decision (`DEP-8`).

---

# Configuration

All configuration is read from the environment, loaded at process start, with defaults supplied inline at each read site.

The environment template is thorough and unusually well annotated — it documents each Google OAuth value, explains why the OAuth state secret must differ from the session secret, and warns that changing the token encryption key makes every stored Google credential undecryptable.

Two gaps affect how configuration should be read:

- **The queue connection is configured differently than documented.** The template describes a single combined connection URL; the code builds the connection from separate host and port variables. A value set only from the template is not read.
- **The AI service address is centralized in one client but hardcoded elsewhere.** A shared client resolves the address from configuration and applies retry with backoff. Four call paths — summary, quiz, flashcard, and assignment extraction — bypass it and address the service directly with a literal local address and no retry.

---

# Outbound Integration

Two integration clients, with markedly different maturity.

**The AI service client** centralizes the base address, sets a five-minute timeout appropriate to model work, and retries up to three times with increasing delay. It is used by the lecture and video workers only.

**The Google client** wraps both the Classroom and Drive APIs. It is the more carefully built of the two: it classifies HTTP status codes into permanent and transient failures, retries with backoff, paginates automatically, distinguishes a revoked grant as its own error type, and treats unsupported or oversized files as skipped rather than failed.

The gap between these two clients and the four hardcoded call sites is the clearest inconsistency in the backend. The same boundary is crossed three different ways depending on which feature is calling.

---

# Authentication and Authorization

**Authentication** is middleware applied per module, reading a token from a cookie or falling back to an `Authorization` header. It verifies the signature, confirms the user still exists, and attaches the user to the request. A missing, invalid, or expired token is rejected.

Sessions are delivered as HTTP-only cookies with a short-lived access token and a longer-lived refresh token. Refresh tokens are persisted, and existence in that collection is what makes one valid — so sign-out is a deletion, not just a cookie clear.

**Authorization** is not a layer. It is performed inside services and controllers by comparing the record's owner against the requesting user. The lecture module does this consistently on read, delete, and status. Records that inherit ownership through the hierarchy are resolved by `utils/ownership.js`, and uploaded files — which carry no owner at all — are resolved back to the record that stored them by `utils/uploadOwnership.js`. Both fail closed.

**One caller is authenticated without a session.** The AI service presents a shared token to fetch uploaded documents, because it has none of the things a session implies: no account, no credentials, no authorization judgement. The gateway accepts the token on the uploads route only, and treats the caller as internal — the decision that the file could be processed was already made when the job was enqueued. An unset token closes that path rather than opening it.

The system's isolation guarantee therefore rests on two different mechanisms: consistent ownership filtering in retrieval, which is enforced at the AI service boundary, and per-handler ownership checks in the gateway, which are not uniformly applied.

---

# Extension Patterns

| Adding | Pattern |
|---|---|
| An endpoint on an existing concept | Add a route, a controller handler, and logic in the service. Attach validation and the auth middleware. |
| A new domain concept | New module directory following the five-file convention; mount its routes in the aggregator. |
| A deferred workload | Define a queue with an explicit retry policy, add a worker, import it at process start, and give the record status/progress/stage fields. |
| A cross-cutting request concern | Middleware, registered in application assembly in the correct position relative to authentication. |
| A new external integration | A client under outbound services, owning its own retry and error classification. |
| A new configuration value | Environment variable with a default at the read site, plus an entry in the template. |

When following any of these, prefer the shape used by the classroom, auth, and lecture modules. They are the modules where the intended architecture is actually realized.

---

# Discrepancies Affecting Backend Understanding

Recorded because each changes how the codebase should be read. Not fixed here.

**The module convention is aspirational in a third of modules.** Four modules have empty service and validator files with logic in the controller. Three more are empty stubs behind live routes. Reading the file layout suggests a consistency the code does not have.

**Three different patterns cross the AI service boundary.** A retrying client with centralized configuration; a direct call using centralized configuration without retry; and four call sites with a hardcoded address and no retry.

**Error handling, validation, and logging each have two implementations.** The central mechanism exists and is used by the convention-following modules; the others handle each concern locally. API error responses are consequently not uniform in shape.

**Authorization is per-handler and unevenly applied.** There is no middleware or systematic mechanism enforcing record ownership.

**The queue connection variable documented in the template is not the one the code reads.**

**A queue and worker pair exist as empty files**, superseded by the lecture pipeline.
