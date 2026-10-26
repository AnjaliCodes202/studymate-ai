# Feature 09 — Authentication

## Status

**Implemented and operational.** Registration, sign-in, renewable sessions, sign-out with revocation, and route protection all work end to end. It is one of three backend modules that fully follow the intended architecture, and it is fully wired to the frontend.

**Authentication is solid. Authorization is not.** The system reliably establishes *who* a user is, and applies *what they may access* inconsistently — enforced rigorously in retrieval and the lecture module, absent entirely from quizzes, flashcards, and assignments.

Because this document carries the system's access-control model, it is the reference for any change touching identity, sessions, or ownership.

Last verified against the repository: 2026-08-04.

---

# Purpose

Establish who a user is, and keep each student's material private to them.

The second half matters more than it usually would. All students' indexed content occupies **one shared vector collection**, so isolation is not a property of storage layout — it is a property of every query being correctly scoped. Identity is the input to that scoping.

---

# User-Facing Behavior

A student registers with a name, email, and password, and is signed in immediately. Sessions persist across visits and page refreshes without re-authentication. Signing out ends the session on the server, not only in the browser.

Every surface beyond the landing, sign-in, and sign-up pages requires a session.

---

# Credential Handling

Passwords are hashed with **Argon2**, a memory-hard algorithm designed to resist parallel hardware attack. This is a deliberately strong choice — stronger than the algorithms typically reached for by default.

Validation is declarative and applied as middleware, one of the few modules where this is true:

| Field | Rule |
|---|---|
| Name | 2–50 characters |
| Email | Valid format, unique |
| Password | Minimum 8 characters at registration |

Sign-in returns an identical error for an unknown email and a wrong password, so the response does not reveal whether an account exists.

---

# Session Model

Two tokens with different lifetimes and different trust properties.

| Token | Lifetime | Storage | Revocable |
|---|---|---|---|
| Access | 1 hour | Signed, stateless | No |
| Refresh | 7 days | Signed **and persisted** | Yes |

The asymmetry is the design. The access token is stateless, so verifying a request requires no database lookup for the token itself. The refresh token is recorded, and **its presence in the database is what makes it valid** — which is what makes sign-out a real revocation rather than a client-side gesture.

Each token type is signed with its own secret.

## Delivery

Both tokens are delivered as **HTTP-only cookies**, which JavaScript cannot read. Nothing is stored in local storage. The browser attaches them automatically because the frontend's HTTP client is configured to send credentials.

Cookie flags adapt to environment: not marked secure with a lax same-site policy in development, marked secure with a cross-site policy in production. The production branch requires TLS, which nothing in the repository provides. See [07 — Deployment](../architecture/07-deployment.md#environments).

## Refresh

Refreshing verifies four things in order: that a token was supplied, that it exists in the database, that it has not expired, and that its signature is valid. An expired record is deleted as it is encountered. The user is then re-loaded, and a new access token is issued.

The stored record is checked **before** the signature, so a revoked token is rejected even though its signature is still valid.

## Sign-Out

The stored refresh token is deleted and both cookies are overwritten with short-lived placeholder values. The session cannot be resumed.

---

# Route Protection

Authentication is middleware applied per module, not globally. It reads a token from the access cookie, falling back to a bearer header, verifies the signature, **confirms the user still exists**, and attaches them to the request.

The existence check matters: a valid token for a deleted account is rejected rather than accepted on the strength of its signature alone.

Every module mounted under the API applies it, including the modules whose routes are stubs.

## Client-Side Protection

The frontend guard waits on a loading state before deciding. This is necessary because the session lives in a cookie the client cannot read — on a page refresh the application has not yet learned whether it is signed in, and redirecting during that window would eject an authenticated user.

The guard also preserves the intended destination so the user returns there after signing in.

**This is a usability mechanism, not a security boundary.** Enforcement is entirely server-side.

---

# Authorization Model

There are no roles, permissions, or scopes. There is exactly one rule: **a user may access their own material.**

How that rule is enforced varies dramatically by module.

| Area | Enforcement |
|---|---|
| **Retrieval** | **Strongest.** The AI service rejects any retrieval without an owner. The user identifier comes from the session, never the request body. |
| **Lecture** | **Consistent.** Ownership verified on read, delete, and both status routes. |
| **Chat** | **Consistent** since `SEC-9`. Conversations are keyed by user and lecture, the user comes from the session, and both routes resolve the owner of the id in the route before opening anything. |
| **Classroom** | **Consistent.** All state is user-scoped, and the OAuth callback verifies the returning user matches the one who began the flow. |
| **Quiz** | **Consistent** since `SEC-3`. Both routes resolve the owner through the parent lecture or video. |
| **Flashcards** | **Consistent** since `SEC-3`. Resolved through the parent lecture or video. |
| **Assignments** | **Consistent** since `SEC-3`. All three routes traverse subject → semester; upload verifies the target subject. |
| **Video** | **Consistent** since `SEC-1`. The list is scoped to the requester, and the single-video, status and transcript routes resolve ownership first. |
| **Uploaded files** | **Consistent** since `SEC-2`. Each file is resolved back to the record that stored it and compared against the requester. The AI service authenticates with a service token instead of a session. |

The pattern behind the split was structural. Records that carry an owner directly — lectures, videos, conversations — have checkable ownership. Records that inherit it through the hierarchy — quizzes, decks, assignments — require traversal, and originally no module performed it. `utils/ownership.js` now does, and `utils/uploadOwnership.js` does the same for uploaded files, which carry no owner at all. See [03 — Database Design](../architecture/03-database-design.md#relationships-and-ownership).

There is still no authorization middleware. Every check is written by hand inside a service or controller, which is why the enforcement above had to be added module by module rather than once.

One gap remains, recorded in [`phases.md`](../development/phases.md#known-gaps-carried-forward): `lecture.service.js` reads `uploadedBy` without a null guard, returning 500 instead of 403 for a record predating the field (`BE-10`). That is a failure to deny *cleanly*, not a failure to deny.

The chat gap that sat beside it closed on 2026-08-09 (`SEC-9`). Its fix is worth noting for anyone adding a check to that module: the `:lectureId` parameter is overloaded and carries a **video** id for video chat, so the id is resolved as either a lecture or a video. Resolving it only as a lecture would fail closed on the rightful owner of every video.

---

# Ownership Propagation to Retrieval

The one authorization path that is enforced systematically.

Lecture and video records carry their owner **directly**, duplicating what the hierarchy already implies. This is deliberate: that value is copied into every indexed passage as metadata, and it is the only ownership signal available at query time — the AI service has no access to the database and knows nothing beyond the metadata stamped on each passage.

At query time the owner becomes a mandatory filter, and a request without one is refused rather than silently widened. An omitted filter would produce a data leak rather than a visible error, so failing closed converts a silent breach into a loud failure.

---

# Google Credentials

Google credentials receive materially more care than the system's own.

| Property | Google tokens | Password hash |
|---|---|---|
| Storage | Separate collection | On the user record |
| Encryption at rest | AES-256-GCM | Hashed, not encrypted |
| Excluded from default queries | **Yes** | **No** |

The OAuth state parameter is signed with a **dedicated secret, never the session secret** — because the authentication middleware accepts any token signed with the session secret as a valid session, so sharing it would turn an OAuth state value into a usable login credential. The environment template documents this constraint explicitly.

Full detail in [Feature 01 — Google Classroom](01-google-classroom.md#credential-storage).

---

# Failure Handling

| Condition | Response |
|---|---|
| Email already registered | Client error |
| Validation failure | Client error naming the fields |
| Unknown email or wrong password | Identical unauthorized error |
| No token supplied | Unauthorized |
| Invalid or expired token | Unauthorized |
| User no longer exists | Unauthorized |
| Refresh token missing, unknown, or expired | Unauthorized, with the expired record deleted |
| Refresh signature invalid | Unauthorized |

Errors are raised as typed operational errors and translated centrally, so responses are consistent in shape — unlike the modules that handle errors locally.

---

# API Surface

| Route | Authenticated | Purpose |
|---|---|---|
| Signup | No | Register and sign in |
| Login | No | Sign in |
| Refresh | No | Exchange a refresh token for a new access token |
| Logout | No | Revoke the refresh token and clear cookies |
| Me | Yes | Current user |

Sign-out is unauthenticated by design: a user with an expired access token must still be able to revoke their refresh token.

Full detail is in [API Reference](../development/api-reference.md).

---

# Implementation Pointers

| Concern | Location |
|---|---|
| Credential and token logic | `backend/src/modules/auth/auth.service.js` |
| Handlers and cookie policy | `backend/src/modules/auth/auth.controller.js` |
| Routes and validation | `backend/src/modules/auth/auth.routes.js`, `auth.validator.js` |
| Route protection | `backend/src/middlewares/auth.middleware.js` |
| Account and token records | `backend/src/modules/user/user.model.js`, `auth/auth.model.js` |
| Session context and guard | `frontend/src/features/auth/context/AuthContext.jsx`, `routes/ProtectedRoute.jsx` |
| Client | `frontend/src/services/authApi.js` |

---

# Known Risks and Discrepancies

**Authorization coverage is uneven.** Quiz, flashcard, and assignment routes verify only that a caller is authenticated, not that the material is theirs. Any authenticated user can read another user's generated study material by identifier. This is the most significant gap in the system's isolation model, and it exists alongside a retrieval layer that fails closed rather than widen a query.

**The password hash is returned by default queries.** Google tokens are field-excluded; the password hash is not. Any code path loading a user receives it — including the authentication middleware, which loads the full user on every request.

**Refresh tokens have no index and no automatic expiry.** The token value is the lookup key on every refresh and is unindexed. Expired records are removed only when a refresh happens to encounter one, so the collection accumulates.

**Refresh tokens are not rotated.** A refresh issues a new access token and leaves the refresh token unchanged, so a stolen refresh token remains valid for its full seven days.

**Placeholder secrets ship in the environment template.** The session signing secrets are literal placeholder strings.

**Production cookie settings require TLS that does not exist.**

**No rate limiting protects sign-in specifically.** A single global limit covers the whole API surface rather than applying a stricter one to credential endpoints.

**There is no password reset, email verification, or account deletion.** The account lifecycle ends at registration.

**The user's Classroom-connected flag duplicates state** the connection record already establishes, and the two can disagree.

**Uploaded files were served before authentication until 2026-08-05.** The static route was mounted first in the pipeline, so all uploaded material was readable by anyone with the URL — authentication protected the API surface, not the stored content. `SEC-2` replaced it with an authenticated, ownership-checked route positioned below cookie parsing. See [04 — Backend Architecture](../architecture/04-backend-architecture.md#request-pipeline).
