# Architecture Decision Records

> **Status: Placeholder** — framework only. No decisions have been recorded yet.

## Purpose

This folder holds Architecture Decision Records (ADRs): one file per significant decision, capturing what was decided, why, what was rejected, and what it cost.

The rest of `project-memory/` describes the system **as it is now** and is rewritten as the system changes. ADRs describe **a moment of choosing** and are never rewritten. That distinction is the whole point: current-state documents lose their history every time they are updated, and "why is it like this?" is the question that costs the most time to re-answer.

An ADR is worth writing when someone six months from now might reasonably ask "why did they do it that way?" — or, more dangerously, might undo the decision without knowing what it was protecting against.

## When to Write One

Write an ADR when the decision:

- Is expensive or disruptive to reverse
- Constrains future work in a way that isn't obvious from the code
- Was chosen over a serious alternative that a newcomer would likely propose again
- Sets a precedent others will follow
- Is a deliberate **rejection** — deciding *not* to do something is a decision worth recording

Do **not** write one for routine choices with an obvious default, or for anything the code states plainly on its own.

## Numbering and Naming

`NNNN-short-kebab-case-title.md`, sequentially from `0001`, zero-padded to four digits.

```
0001-use-postgres-for-primary-storage.md
0002-separate-ai-service-from-backend.md
```

Numbers are permanent and never reused. Gaps are fine. Order records the sequence in which decisions were made — it carries no priority.

## Status Values

| Status | Meaning |
|--------|---------|
| `Proposed` | Under discussion; not yet in effect. |
| `Accepted` | In effect. The system reflects this. |
| `Deprecated` | No longer applies, and nothing replaced it. |
| `Superseded by [ADR-NNNN]` | Replaced by a later decision. |

## Immutability

**Once an ADR is `Accepted`, its content is not edited.** Reversing a decision means writing a *new* ADR that supersedes the old one — not rewriting history.

The only permitted edits to an accepted record are:

1. Changing the `Status` line to `Deprecated` or `Superseded by [ADR-NNNN]`
2. Adding a link to the superseding record
3. Fixing typos or broken links

An ADR that turned out to be wrong is more valuable than one quietly deleted. The record of a mistake is what stops it being repeated.

## Writing Them

- Use [`0000-template.md`](0000-template.md) as the starting point.
- Write in past tense about the decision, present tense about consequences.
- Use absolute dates: `2026-08-03`.
- Record the alternatives honestly — including their genuine advantages. An ADR that makes the rejected options look obviously bad is not recording a decision, it is defending one.
- State the negative consequences. Every real decision has them; an ADR with none is incomplete.
- Keep it short. One page is usually enough.

## Index

Newest last.

| # | Title | Status | Date |
|---|-------|--------|------|
| [0001](0001-service-token-for-uploaded-file-access.md) | Service token for AI service access to uploaded files | Accepted | 2026-08-05 |
| [0002](0002-one-shared-secret-for-the-gateway-ai-service-boundary.md) | One shared secret for the gateway ↔ AI service boundary | Accepted | 2026-08-24 |
