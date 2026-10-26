# API Reference

## Status

**Accurate as of 2026-08-05.** Two HTTP surfaces exist: the gateway's public API, and the AI service's internal API.

The gateway API is the only surface the browser talks to. The AI service API is internal, unauthenticated, and reachable only from the gateway — it must not be exposed.

**Response shapes are not uniform.** The gateway uses two different envelope conventions depending on which module answers, because error handling is implemented twice. Both are documented below rather than presented as one.

Nine routes are registered, authenticated, and return empty responses. They are listed explicitly so they are not mistaken for working endpoints.

---

# Gateway API

## Conventions

**Base path:** all routes are mounted under `/api`.

**Authentication** is by HTTP-only cookie, sent automatically by the browser. A bearer header is accepted as a fallback. Identity always comes from the session — no route accepts a user identifier from the client.

**Rate limiting** applies one ceiling across the entire API surface: 100 requests per 15-minute window. It is not per-route or per-user, and credential endpoints get no stricter limit.

**Cross-origin** requests are permitted from the configured frontend origin only, with credentials.

## Response Envelopes

Two conventions coexist.

| Convention | Used by | Success | Failure |
|---|---|---|---|
| **Status envelope** | auth, classroom | `{ status: "success", data: {...} }` | `{ status: "fail"\|"error", message }` |
| **Success flag** | quiz, flashcard, assignment, chat, lecture, video | `{ success: true, data: {...} }` or fields at top level | `{ success: false, message\|error }` |

The first comes from the central error handler; the second from modules that build responses locally. A client cannot assume one shape.

Error detail also varies by environment: full messages and stack traces in development, message-only for expected errors in production.

## Status Codes

| Code | Meaning |
|---|---|
| 200 | Success |
| 201 | Created — signup, lecture upload, video upload, assignment upload |
| 202 | Accepted — sync started |
| 400 | Validation failure, missing required field |
| 401 | Not authenticated, invalid or expired token |
| 403 | Authenticated but not the owner |
| 404 | Not found |
| 409 | Classroom not connected |
| 500 | Server or downstream failure |
| 502 | AI service unreachable, or Google rejected the exchange |

---

## Authentication

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/signup` | No | Register. Body: name, email, password. Sets both cookies. Returns the user. |
| POST | `/auth/login` | No | Sign in. Body: email, password. Sets both cookies. |
| POST | `/auth/refresh` | No | Exchange the refresh cookie for a new access token. |
| POST | `/auth/logout` | No | Revoke the refresh token and clear cookies. |
| GET | `/auth/me` | Yes | Current user. |

Validation: name 2–50 characters, valid email, password minimum 8 at registration. Sign-in returns an identical error for unknown email and wrong password.

Logout is deliberately unauthenticated so a user with an expired access token can still revoke their session.

Detail: [Feature 09 — Authentication](../features/09-authentication.md).

---

## Lectures

All routes authenticated. Ownership verified on every implemented route.

| Method | Path | Purpose |
|---|---|---|
| POST | `/lectures/upload` | Multipart upload. Body: title, description, semesterId, subjectId. Returns identifier and queued status. |
| GET | `/lectures` | List. |
| GET | `/lectures/:id` | One lecture. |
| DELETE | `/lectures/:id` | Delete. |
| POST | `/lectures/:id/reindex` | Re-indexes the lecture's vectors in place (`AI-4`). Owner only. Queued, so it answers **202**; the response carries the job id. Replaces the lecture's existing points rather than adding to them. |
| GET | `/lectures/:id/status` | Processing status, progress, stage. |
| GET | `/lectures/:id/vector-status` | Indexing status — independent of the above. |
| GET | `/lectures/:id/summary` | Generate on first call, return stored thereafter. |

Upload accepts PDF, DOCX and PPTX up to 50 MB, and all three are extractable since `AI-3` closed on 2026-08-11. Legacy DOC and PPT are refused with 400 — see [Feature 02 — Lecture Upload](../features/02-lecture-upload.md#format-support).

The two status routes report different things and can disagree. A lecture reporting `completed` may still be unsearchable.

**Stubs on this module:** `GET /lectures/:id/status/poll`, `POST /lectures/:id/chat`, `POST /lectures/youtube`.

---

## Chat

| Method | Path | Purpose |
|---|---|---|
| GET | `/chat/:lectureId/history` | Conversation for this user and lecture. Creates an empty one if absent. |
| POST | `/chat/:lectureId/stream` | Body: message. Returns a server-sent event stream. |

Both verify ownership of the id in the route since `SEC-9` and return **403** when it does not resolve to the requester. A record that does not exist and one owned by someone else are deliberately indistinguishable, so the response does not disclose which ids exist. The parameter accepts a **lecture or a video** id — video chat posts a video id into the same slot — and is resolved as either.

The stream emits four event types:

| Event | Payload |
|---|---|
| `token` | An incremental content fragment |
| `sources` | Retrieved passages with text and metadata |
| `error` | A failure that occurred mid-stream |
| `[DONE]` | Terminal marker |

A failure before headers are sent returns a 502; a failure afterwards is written into the stream as an error event.

Detail: [Feature 04 — RAG Chat](../features/04-rag-chat.md).

---

## Videos

All routes authenticated. Ownership verified on every implemented route since `SEC-1`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/videos/upload` | Multipart upload. Body: title, subjectId, duration. |
| POST | `/videos/youtube` | Body: title, url, subjectId, duration. **Creates a record but cannot succeed.** |
| GET | `/videos` | List, scoped to the requester. |
| GET | `/videos/:id` | One video. |
| GET | `/videos/:id/status` | Processing status. |
| PUT | `/videos/:id/transcript` | Correct transcript text. Writes `TranscriptSegment` and queues a re-index. |

**Stub:** `POST /videos/:id/chat`.

Detail: [Feature 03 — Video Processing](../features/03-video-processing.md).

---

## Quizzes

All routes authenticated. Both resolve ownership through the parent lecture or video since `SEC-3`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/quizzes/lecture/:lectureId` | Generate on first call, return stored thereafter. **Answers and explanations stripped.** |
| POST | `/quizzes/:quizId/submit` | Body: answers array of selected indices. Returns score, total, and per-question results with explanations. |

Requires the lecture to have a structured summary. A missing lecture and a missing summary return the same 404.

Attempts are not persisted.

Detail: [Feature 06 — Quiz](../features/06-quiz.md).

---

## Flashcards

| Method | Path | Purpose |
|---|---|---|
| GET | `/flashcards/lecture/:lectureId` | Generate on first call, return stored thereafter. |

Authenticated; ownership resolved through the parent lecture or video since `SEC-3`. Requires a structured summary. Returns deck identifier, generation timestamp, source type, card count, and cards.

Detail: [Feature 07 — Flashcards](../features/07-flashcards.md).

---

## Assignments

All routes authenticated. All three resolve ownership through subject and semester since `SEC-3`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/assignments/upload` | Multipart. Body: title, category, subjectId, dueDate, points, instructions. |
| GET | `/assignments/:id` | One assignment with extracted questions. |
| GET | `/assignments/:id/status` | Status, extraction metadata, failure reason. |

**There is no list route.** The frontend also calls a submit route that does not exist.

Detail: [Feature 08 — Assignments](../features/08-assignments.md).

---

## Google Classroom

All routes authenticated, including the callback — Google redirects the browser as a top-level navigation, which carries the session cookie.

| Method | Path | Purpose |
|---|---|---|
| GET | `/classroom/auth-url` | Returns a consent URL. |
| GET | `/classroom/callback` | Completes the exchange. **Redirects to the frontend**, never returns JSON. |
| GET | `/classroom/status` | Connection state. |
| DELETE | `/classroom/disconnect` | Remove the connection. Imported material is retained. |
| GET | `/classroom/courses` | Available courses. |
| POST | `/classroom/sync` | Optional body: courseIds (max 200) to narrow the run. Returns 202. |
| GET | `/classroom/sync/status` | Current run, or `hasRun: false`. |
| GET | `/classroom/sync/history` | Query: limit 1–50. |

The callback redirects with a `classroom` parameter of `connected` or `error`, and on failure a `reason` — declined consent, missing code or state, invalid state, state mismatch, or connection failure. It redirects rather than returning JSON because it is reached by a browser navigation, not a fetch.

`courseIds` is a filter, never a grant — the worker still lists only what the connected account can see.

Detail: [Feature 01 — Google Classroom](../features/01-google-classroom.md).

---

## Health

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | No | Returns ok. **Does not check dependencies.** The gateway's own probe, unchanged by `AI-7` — that item covered the AI service. |

Mounted outside the API prefix and outside rate limiting.

---

## Uploaded Files

| Method | Path | Auth |
|---|---|---|
| GET | `/uploads/:filename` | **Yes** — session, or service token |

All uploaded material — documents, imported Classroom files, and video — is served here. Two callers are accepted and everything else is refused:

| Caller | Credential | Check |
|---|---|---|
| Student | Session cookie, or bearer header | Must own the file |
| AI service | `X-Service-Token` header | Trusted internal caller; token compared in constant time |

Ownership is resolved from the record that stored the file — lecture and video by `uploadedBy`, assignment through subject and semester. A file with no record behind it has no owner and is refused, to students and to the AI service alike.

| Code | Meaning |
|---|---|
| 401 | No session and no valid service token |
| 403 | Authenticated, but not the owner |
| 404 | Unknown filename, unresolvable owner, or a path traversal attempt |

This route was an unauthenticated `express.static` mount until `SEC-2` was closed on 2026-08-05.

---

## Registered Stubs

Nine routes are mounted and authenticated and return an empty object. They are indistinguishable from working endpoints to a client.

| Path | Module |
|---|---|
| `GET /semesters`, `GET /semesters/:id` | Semester |
| `GET /subjects`, `GET /subjects/:id` | Subject |
| `GET /notifications` | Notification |
| `GET /lectures/:id/status/poll` | Lecture |
| `POST /lectures/:id/chat` | Lecture |
| `POST /lectures/youtube` | Lecture |
| `POST /videos/:id/chat` | Video |

The semester and subject records are real and maintained by Classroom synchronization — only the read surface is missing.

---

# AI Service API

**Internal only.** No rate limiting, and no ownership concept beyond the filters it is given. It should not be exposed.

**Every route under `/api/v1` requires the shared service token** (`SEC-10`, closed 2026-08-24):

```
Authorization: Bearer <GATEWAY_SERVICE_TOKEN>
```

`ai.client.js` attaches it to every outbound gateway request. The value is the same shared secret `SEC-2` uses in the opposite direction — one boundary between one pair of services, one secret.

| Failure | Code |
|---|---|
| No `Authorization` header | 401 |
| A header that is not `Bearer <token>` | 401 |
| The wrong token | 401 |
| **No token configured on the service** | 401 — misconfiguration closes it, never opens it |

Every refusal returns the same body, `{"detail": "Not authenticated."}`, with `WWW-Authenticate: Bearer`. The response does not distinguish a wrong token from an unconfigured server: each distinction is a fact about the service's configuration a rejected caller has no business learning.

All routes are under `/api/v1`.

| Method | Path | Called by | Purpose |
|---|---|---|---|
| POST | `/chat/stream` | Gateway | Body: query, filters, sessionId, stream. Returns an event stream. |
| POST | `/summary/generate` | Gateway | Body: text, source_type. Returns a structured summary. |
| POST | `/quiz/generate` | Gateway | Body: summary. Returns 10 questions. |
| POST | `/flashcards/enrich` | Gateway | Body: summary. Returns 5–10 additional cards. |
| POST | `/assignment/extract` | Worker | Body: fileUrl. Returns questions, instructions, metadata. |
| POST | `/assignment/{id}/guidance` | — | **Empty body. Does nothing.** |
| POST | `/lecture/process` | Worker | Body: lectureId, fileUrl, ownership. Returns text, statistics, indexing outcome. |
| POST | `/video/process` | Worker | Body: videoId, videoUrl, ownership. Returns transcript and indexing outcome. |
| POST | `/retrieval/test` | — | Diagnostic. |
| GET | `/health` | — | **Liveness.** The process is up; consults no dependency. Always 200. This is the container healthcheck — it must not fail because a peer is down. |
| GET | `/ready` | — | **Readiness** (`AI-7`). Probes Qdrant with a 3s timeout: **200** when it answers, **503** when it does not, naming the failure. Reports the LLM and embedding model as optional — neither is probed, and neither can make the service unready. |

## Chat Filters

The chat endpoint accepts filters on user, lecture, subject, semester, and content type. **Only user and lecture are supplied by any caller** — the rest are available and unused.

**The endpoint rejects any request without a user filter**, returning a 400. This is the system's only fail-closed enforcement: an absent filter would silently search every user's material rather than produce an error.

`sessionId` keys conversation history. A request omitting it receives a fresh isolated history rather than joining a shared one.

## Called Two Ways

Three call paths reach this service, with different reliability:

| Path | Address | Retry |
|---|---|---|
| Lecture and video processing | From configuration | 3 attempts with backoff |
| Chat | From configuration | None |
| Summary, quiz, flashcards, assignment | **Hardcoded** | None |

See [04 — Backend Architecture](../architecture/04-backend-architecture.md#outbound-integration).

---

# Versioning and Compatibility

The gateway API is **unversioned**. The AI service API carries a version segment that has never changed.

Three compatibility mechanisms exist:

- **Retrieval metadata** accepts both current snake_case and legacy camelCase keys, so previously indexed content stays findable.
- **Ownership fields are optional in request schemas** to tolerate an older caller, while the paths requiring them fail closed rather than proceeding unscoped.
- **Prompt versions are pinned in configuration** with superseded versions retained.

There is no deprecation process and no changelog.
