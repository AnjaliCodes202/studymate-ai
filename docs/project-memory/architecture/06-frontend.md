# Frontend

## Status

**Partially wired.** The application shell, routing, authentication, and several feature surfaces are implemented against the real API. A substantial portion of the data layer is not.

Five API client modules exist and **all five perform real network calls**; the seven stub clients that returned fabricated values were deleted on 2026-08-13 (`FE-1`). Two of the three global context providers still hold **hardcoded mock data** and are consumed by nothing. Four files bypass the API client layer and call the backend directly — three pages and one component — three of them with hardcoded hostnames.

A developer reading this codebase must check whether a given surface is connected before trusting it. The distinction is documented below rather than left to be discovered.

For the frontend's boundaries and what it deliberately does not own, see [01 — System Architecture](01-system-architecture.md#frontend).

Last verified against the repository: 2026-08-15.

---

# Technology

| Concern | Choice |
|---|---|
| Framework | React 18 |
| Build | Vite |
| Routing | React Router |
| Styling | Tailwind CSS with forms and container-query plugins |
| HTTP | Axios, with native fetch for streaming |
| Markdown | React Markdown, for rendering assistant answers |
| Linting | ESLint with React hooks and refresh plugins |

There is no state management library, no component library, and no TypeScript. State is handled with React's own primitives.

There is no in-browser test framework either — no Vitest, Jest, or React Testing Library, so no component renders under test. Frontend verification does exist: two Node suites, `frontend/test_service_clients.js` and `frontend/test_no_fabricated_progress.js`, are registered with the repository runner and execute on every `node tests/run.mjs`. See [Testing](../development/testing.md).

---

# Application Structure

## Composition

The root composes three context providers around the router, in a fixed order: authentication outermost, then user, then semester. Only the outermost is functional.

## Directory Organization

Organized by feature rather than by technical role.

| Directory | Contents |
|---|---|
| `routes/` | Route table and the authentication guard |
| `features/<name>/` | One directory per feature, each with `pages/`, `components/`, and where needed `context/` or `utils/` |
| `shared/` | Layouts, cross-feature components, and shared context |
| `services/` | API clients — the intended single point of network access |
| `assets/` | Bundled static assets |

Eleven feature directories exist: assignment, auth, dashboard, flashcards, lecture, onboarding, quiz, semester, settings, subject, and video.

The rule the structure encodes is that a feature owns its own UI and does not reach into another feature's directory. This holds throughout.

---

# Routing

Nineteen routes are declared. Every page is **lazily loaded**, so each route is also a code-splitting boundary, with a shared spinner as the loading fallback.

Routes fall into three groups:

| Group | Routes | Layout |
|---|---|---|
| **Public** | Landing, login, signup, welcome | None |
| **Protected, full-screen** | Classroom connect and sync, quiz results | Guard only |
| **Protected, in shell** | Dashboard, semester, subject, lecture, lecture chat, flashcards, quiz, assignments, videos, video player, settings | Guard plus application shell |

The Classroom onboarding routes sit behind the guard deliberately: the OAuth flow is bound to the signed-in user, because the backend signs the state parameter with their identifier and rejects a callback that does not match. They render full-screen rather than inside the shell.

## Route Protection

The guard waits on a loading state before deciding. This matters because the session lives in a cookie the client cannot read — on a page refresh the application has not yet learned whether it is signed in, and redirecting during that window would eject an authenticated user to the login page. While waiting it renders a spinner; once resolved it either renders the route or redirects to login, preserving the intended destination so the user can be returned there.

This is a usability mechanism, not a security boundary. Enforcement is at the gateway.

---

# Authentication

The frontend never stores or reads a token. The backend issues HTTP-only cookies, which the browser attaches automatically because the shared HTTP client is configured to send credentials. Nothing is kept in local storage, and JavaScript cannot read the cookies in any case.

Because of this, the only way to know whether a session exists is to ask the server. The authentication context does exactly that once at startup, then holds the result. It exposes the current user, a derived authenticated flag, the loading state, and sign-in, sign-up, and sign-out operations.

Sign-out clears local state even when the request fails, so the interface never claims a session that has been discarded.

This is the one context provider that is fully wired.

---

# State Management

Three layers, with no state library.

**Server state** is fetched per component, typically in an effect on mount, and held in local component state. There is no caching, deduplication, or invalidation layer. Two components mounting the same resource fetch it twice.

**Global state** is React context. Three providers exist; one works.

| Provider | Status |
|---|---|
| Authentication | **Functional.** Fetches the real user, drives route protection. |
| User | **Mock.** Holds a hardcoded name, major, streak, and avatar URL. Consumed by nothing. |
| Semester | **Mock.** Holds a hardcoded semester number and four hardcoded subjects with fixed progress values. Consumed by nothing. |

Both mock providers are mounted in the root but never read. They are inert — no component would break if they were removed — but they are also the most misleading files in the frontend, because they present a complete-looking user and course structure that no part of the application uses.

**Local state** is component-level, using standard hooks.

---

# API Integration

## Intended Pattern

A shared HTTP client fixes the base URL, sets JSON content type, and enables credentials so session cookies travel with every request. Feature-specific clients build on it, and components consume those clients rather than calling the network directly.

## Actual Pattern

Two patterns coexist.

**Fully wired clients.** Four modules make real calls through the shared client: authentication, assignments, Classroom, and chat streaming. These follow the intended design. Seven further modules used to sit beside them returning fabricated values with no network call; all seven were deleted on 2026-08-13 (`FE-1`), having never had an importer.

**Direct calls bypassing the layer.** Four files call the backend themselves — the flashcard deck, the lecture summary page, the video player room, and the video chat sidebar. Three use native fetch with a **hardcoded hostname and port**, which is the only place in the frontend where the backend address is not centralized; the flashcard deck uses a relative path that does not resolve to the API host.

The consequence is that the `services/` directory does not fully describe how the application talks to the backend. Several features that appear unimplemented in that directory are in fact implemented in their pages.

---

# Streaming

Chat is the only streaming surface, and it is implemented separately from the Axios-based clients because Axios cannot consume a streamed response in the browser.

It uses native fetch with credentials included, reads the response body as a stream, decodes incrementally, and parses the event protocol. Three event types are handled — content tokens, source citations, and a completion marker — with callbacks for chunk arrival, completion, and error.

The result is that answers render progressively as the model produces them, rather than appearing after the full response is assembled. Sources arrive as their own event and are attached to the completed message.

---

# Component Conventions

| Convention | Detail |
|---|---|
| Components and pages | PascalCase `.jsx`, one component per file, default export |
| Pages | Live under a feature's `pages/`, mapped to a route |
| Components | Live under a feature's `components/`, or `shared/components/` when reused |
| Styling | Tailwind utility classes inline; no CSS modules or styled components |
| Theming | Semantic colour tokens rather than literal colours |
| Icons | A shared sprite in the public directory |
| Loading | Local state with a spinner; the route-level fallback covers lazy loading |

The chat interface is the most decomposed area — room, history, input, sidebar, and message item are separate components — reflecting that it is the most interactive surface.

## Layout

A single application shell provides a navigation bar and sidebar, wrapping every in-shell protected route. Full-screen routes opt out by not using it.

---

# Discrepancies Affecting Frontend Understanding

Recorded because each would mislead someone reading the code. Not fixed here.

**Two of three context providers hold hardcoded mock data and are consumed by nothing.** They present a fully-formed user identity — including a name, major, streak, and remote avatar URL — and a four-subject semester structure, none of which comes from or reaches the backend. This is `FE-2` and is still open.

**Four files bypass the API client layer.** Three of them hardcode the backend host and port, so the base URL configuration does not apply to them.

**One client reads an environment variable for the base URL; the shared client hardcodes it.** The two disagree about where configuration comes from.

**The assignment client calls a submission endpoint that does not exist** on the backend.

**There is no analytics surface, backend, or data model.** The client-side stub that used to stand in for one was deleted with the other six on 2026-08-13, so nothing in the frontend now suggests the capability exists. See [00 — Project Overview](00-project-overview.md#current-project-status).

**Two routes exist for surfaces backed by stub endpoints.** The backend returns empty responses for the semester and subject reads that those pages would need.
