# 1. Service token for AI service access to uploaded files

**Status:** Accepted
**Date:** 2026-08-05

## Context

Uploaded files were served by an `express.static` mount registered as the first middleware in the gateway, ahead of every security layer. All uploaded material — lecture documents, imported Classroom files, assignments and video — was readable by anyone holding the URL. This was recorded as `SEC-2`, Critical.

Closing it was not simply a matter of moving the mount. The AI service depends on that route being open: it fetches documents over HTTP to extract text for lectures and assignments. Any authentication placed in front of the route has to admit the AI service, which by deliberate design holds no user session, no database credentials, and makes no authorization decisions. It receives ownership as a parameter and applies it as a filter.

A second constraint came from the data model. Uploaded files carry no owner of their own. Ownership has to be resolved backwards, from the file to the record that stored it.

## Decision

The static mount was replaced with an authenticated route that accepts two kinds of caller:

- A **student**, authenticated by session cookie or bearer header, who must own the file.
- The **AI service**, authenticated by a shared secret in an `X-Service-Token` header, treated as a trusted internal caller.

Ownership is resolved from the file back to its record — lecture and video by their own `uploadedBy`, assignment by traversing subject and semester — and a file with no record behind it is refused to everyone, including the AI service.

The token is held as `AI_SERVICE_TOKEN` on the gateway and `GATEWAY_SERVICE_TOKEN` on the AI service. An unset token **disables** the service path rather than opening it.

## Alternatives considered

**Signed URLs.** The gateway would mint a short-lived signed URL and pass it to the AI service with the job. This is the more standard answer and has real advantages: no shared long-lived secret, each grant is scoped to one file and expires on its own, and it degrades naturally toward object storage, which is where `ARCH-2` and `ARCH-3` eventually point.

It was rejected for this change because it moves part of the access decision out of Express and into a signature the gateway must mint, distribute, and validate — introducing a second authorization mechanism alongside the ownership checks the codebase had just standardized in `SEC-3`. It also requires a URL-generation step in every worker that hands a file location to the AI service, which is a wider change than the defect warranted. Keeping Express as the single security boundary was judged more valuable than the finer granularity.

**Network-level trust** — binding the uploads route to localhost, or trusting a source address. Rejected: it authenticates a network position rather than a caller, silently becomes wrong the moment the services are separated (which `ARCH-1` and `ARCH-3` intend), and leaves no evidence in the request of who asked.

**Giving the AI service a real user session.** Rejected outright. It would require the AI service to hold credentials and would invert the containment property that makes it the least-privileged component in the system.

## Consequences

**Negative.** A long-lived shared secret now exists in two places and must be kept in step; a mismatch fails every document fetch with 401. It is not rotated automatically, and rotating it requires touching both services. The service token is coarse — it grants read access to any file that resolves to an owner, not to one specific file, so a leaked token is worth more than a leaked signed URL. This added a second live secrets file to the working tree, which widened `SEC-6` before `SEC-6` was closed.

**Positive.** Express remains the only place an access decision is made. The AI service gained a credential for reading files the gateway had already authorized, not authority of its own. Ownership resolution reuses the existing helper rather than introducing a second concept, and fails closed. The change is contained: one route, one helper, one setting, and one header at the single point where the AI service fetches a document.

**Superseding.** If object storage becomes real (`ARCH-2`) or the services are separated onto different hosts (`ARCH-3`), signed URLs should be revisited — that is the context in which their advantages start to pay and their cost falls. A change of approach means a new ADR superseding this one.
