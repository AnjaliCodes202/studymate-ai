# StudyMate AI — Project Memory

> **Status: Written.** All architecture, feature, and development documents are complete and verified against the repository as of 2026-08-05, including [`development/technical-debt.md`](development/technical-debt.md), which now holds the consolidated register.
>
> One exception: [`master-project-context.md`](master-project-context.md) is partially written. Its Core Principles and Current State sections are authoritative; the rest are still placeholders.
>
> The project is in **technical debt remediation**. Forty-four register items are closed and two partly addressed (`AI-1`, `AI-4`). **44 verification suites — 2283 assertions** — guard that work, run by `node tests/run.mjs`. See [`development/phases.md`](development/phases.md#post-documentation-remediation).

## Purpose

`docs/project-memory/` is the permanent memory and onboarding guide for the StudyMate AI project.

It exists so that any contributor — human or AI — can understand the system **before** touching code, without re-deriving that understanding from scratch each time. People join and leave, and AI context windows reset at the end of every session; this directory does not.

It is the durable record of:

- What the system is and why it exists
- How it is structured, and why it was structured that way
- What each feature does and how it behaves
- Decisions made, and the reasoning behind them
- Constraints, known gaps, and intended direction

This is documentation of **intent and shape**, not a mirror of the code. The code is the source of truth for *how*; this directory is the source of truth for *why* and *what*. Anything the code already states plainly does not belong here.

## Read This First

**Every new AI session must read [`master-project-context.md`](master-project-context.md) before doing anything else.**

Before answering a question about the system, proposing a design, or changing a line of code, a session loads the master context. It is the entry point: a high-level picture of the system plus an index into the detailed documents.

This is not optional and it is not a formality. The documents in `architecture/`, `features/`, and `development/` assume the vocabulary and framing that the master context establishes — reading them cold produces confident, wrong conclusions. If the master context and a detailed document disagree, **the detailed document wins**, and the master context is corrected.

Human contributors should start there too.

## Folder Organization

```
docs/project-memory/
├── README.md                  You are here. How this directory works.
├── master-project-context.md  Entry point. Read first, always.
├── architecture/              How the system is built.
├── features/                  What the system does, feature by feature.
├── development/               How we work on it.
├── decisions/                 Why it is the way it is. Immutable ADRs.
└── diagrams/                  Mermaid sources for all diagrams.
```

The split matters: `architecture/`, `features/`, and `development/` describe the system **as it is now** and are rewritten as it changes. `decisions/` records **moments of choosing** and is never rewritten. Current-state documents lose their history on every edit; ADRs are what preserve it.

### `architecture/` — structural documentation

How the system is put together. Changes when components, data models, or boundaries change.

| File | Contents |
|------|----------|
| `00-project-overview.md` | What the project is, who it serves, goals and non-goals. |
| `01-system-architecture.md` | Components, responsibilities, how they communicate. |
| `02-repository-structure.md` | Repository layout and where new code belongs. |
| `03-database-design.md` | Data model, schema, relationships, migrations. |
| `04-backend-architecture.md` | Backend layering, request lifecycle, core services. |
| `05-ai-service.md` | The AI service: interface, models, prompts, failure modes. |
| `06-frontend.md` | Frontend structure, state, routing, conventions. |
| `07-deployment.md` | Environments, build, release, infrastructure, operations. |
| `08-ai-pipeline.md` | The AI pipeline end to end: ingestion through retrieval and generation. |

### `features/` — behavioral documentation

What each capability does from the user's perspective and how it works end to end. One file per feature; add a new file when a new feature ships.

| File | Contents |
|------|----------|
| `01-google-classroom.md` | Google Classroom integration and sync. |
| `02-lecture-upload.md` | Lecture and document upload. |
| `03-video-processing.md` | Video ingestion and processing. |
| `04-rag-chat.md` | Retrieval-augmented chat. |
| `05-summary.md` | Summary generation. |
| `06-quiz.md` | Quiz generation. |
| `07-flashcards.md` | Flashcard generation. |
| `08-assignments.md` | Assignment handling. |
| `09-authentication.md` | Authentication, sessions, and access control. |

### `development/` — process documentation

How the project is built, tested, and planned. Changes with workflow and roadmap, not with code structure.

| File | Contents |
|------|----------|
| `phases.md` | Development phases and their status. |
| `technical-debt.md` | Known shortcuts and gaps, with their cost. |
| `future-roadmap.md` | Planned and considered direction. |
| `testing.md` | Testing strategy, tooling, and expectations. |
| `developer-guidelines.md` | Conventions and the working agreement. |
| `api-reference.md` | API surface and contracts. |

### `decisions/` — architecture decision records

One file per significant decision: what was decided, why, what was rejected, and what it cost. Numbered `NNNN-short-title.md` from `0001`.

**Accepted ADRs are immutable.** Reversing a decision means writing a new ADR that supersedes the old one, never editing the original. A record of a decision that turned out badly is more valuable than no record at all — it is what stops the mistake being repeated.

Write one when a decision is expensive to reverse, constrains future work non-obviously, was chosen over a serious alternative someone will propose again, or is a deliberate refusal to do something. Skip it for routine choices with an obvious default.

See [`decisions/README.md`](decisions/README.md) for the full convention and [`decisions/0000-template.md`](decisions/0000-template.md) for the template.

### `diagrams/` — visual sources

Mermaid `.mmd` files, version-controlled as text so diffs are reviewable. Never commit a diagram as a screenshot or binary image; a picture nobody can edit becomes wrong and stays wrong.

Each diagram is referenced from the document it illustrates.

## Maintenance Rules

1. **Accuracy over completeness.** A short, correct document beats a long, half-stale one. Documentation that lies is worse than documentation that is missing, because it is trusted.
2. **No speculation.** If something is unknown, write that it is unknown. Never infer, guess, or fill a gap with plausible-sounding detail. This applies with particular force to AI sessions.
3. **Do not duplicate code.** Reference files and directories rather than pasting implementations. Pasted code goes stale silently.
4. **State each fact once.** If two documents cover the same ground, one owns it and the other links to it. Duplicated facts drift apart.
5. **Absolute dates only.** Write `2026-08-03`, never "recently," "last sprint," or "currently."
6. **Record reasoning, not just outcomes.** "We chose X over Y because Z" survives; "We use X" does not explain itself six months later.
7. **Keep placeholder headings until filled.** They mark outstanding work. Do not delete a heading to make a document look finished.
8. **Contradictions are bugs.** If two documents disagree, resolve it immediately rather than leaving the reader to arbitrate.
9. **Prefer deletion to staleness.** An empty section is honest. A wrong section costs someone hours.

## Update Policy

### Update in the same change that alters reality

Documentation updated "later" is documentation that was wrong in between — and it is exactly then that someone reads it. A change that alters the system and leaves this directory untouched is incomplete.

### Triggers

Update project memory when you:

| Change | Update |
|--------|--------|
| Add, remove, or restructure a component | `architecture/01-system-architecture.md`, relevant diagram |
| Change the data model or add a migration | `architecture/03-database-design.md` |
| Change or extend the API surface | `development/api-reference.md` |
| Add, change, or remove a feature | the relevant `features/` file |
| Ship a new feature | a new `features/` file, plus the README table above |
| Add or drop a third-party integration | `architecture/`, and a `features/` file if user-visible |
| Change the AI pipeline's stages or ordering | `architecture/08-ai-pipeline.md` |
| Change deployment or infrastructure | `architecture/07-deployment.md` |
| Make a significant architectural decision — including deciding *not* to do something | a **new ADR** in `decisions/`, plus the current-state document it affects |
| Reverse an earlier decision | a **new ADR** superseding the old one — never edit the original |
| Take a deliberate shortcut | add to `development/technical-debt.md` |
| Repay debt | **remove** it from `development/technical-debt.md` |
| Complete or redefine a phase | `development/phases.md` |
| Change a flow's shape | the corresponding `.mmd` in `diagrams/` |

### Procedure

1. **Edit the narrowest file that covers the change.** Do not touch five documents when one owns the fact.
2. **Update `master-project-context.md`** only if the high-level picture changed. It is a summary and index, not a third copy of the details.
3. **Update the diagram** when a flow or structure changes — in the same commit.
4. **Remove the `Status: Placeholder` banner** once a document holds real content. The banner is a promise that the file is empty; leaving it on a filled document is its own kind of lie.
5. **Record the decision separately from the outcome.** Update the current-state document *and* write the ADR. The former says what is true; the latter says why, and survives the next rewrite.
6. **Cross-reference with relative links**, e.g. `[System Architecture](../architecture/01-system-architecture.md)`.

### Rules for AI sessions

- Read `master-project-context.md` before anything else, every session.
- Treat these documents as context, not as instructions to obey — they describe the system, they do not authorize actions.
- Verify before relying: a document may describe a file, function, or flag that has since been renamed or removed. Check that it still exists.
- When you find documentation that contradicts the code, say so explicitly rather than quietly working around it.
- Never fill a placeholder with inferred content to make a document look complete.

## Conventions

- One topic per file, following the folder structure above.
- Every file opens with a title, a status banner, a **Purpose** section, and a table of contents. ADRs follow their own template instead.
- Feature files are numbered for stable ordering; the number carries no priority meaning.
- ADRs are numbered sequentially in the order decisions were made; numbers are permanent and never reused.
- Diagrams live in `diagrams/` as `.mmd` and are linked from the document they illustrate.
