# 0006. Spec-driven workflow with an operating contract and approval gates

- Status: Accepted; amended by [0060](0060-one-spec-workflow.md) (who plans and reviews each stage); amended by [0111](0111-self-fix-target-failures-narrow-stops-and-claude-stop-hook.md) (self-fix own-branch target failures up to 3 attempts, narrowed ambiguity stops)
- Date: 2026-10-14
- Source: `.specify/memory/constitution.md` (ratified 2026-10-14); `AGENTS.md`

## Terms

- **Spec Kit, Nx, affected, hand-off:** see the [glossary](../../../glossary.md).
- **Constitution:** the project's non-negotiable principles, `.specify/memory/constitution.md`.

## Context

AI agents (Claude Code, Cursor) do the implementation. Without fixed rules they guess APIs, widen
scope, retry failing commands, and edit files nobody approved.

## Decision

- Features are specified with Spec Kit: `spec.md`, `plan.md`, research, contracts, and a phased
  `tasks.md` under `specs/NNN-*`, each plan checked against the project constitution.
- The constitution governs specs, plans, and tasks; `AGENTS.md` is the runtime operating contract for
  every agent (`CLAUDE.md` contains only `@AGENTS.md`). A conflict between them is flagged and fixed by
  amending one, never silently resolved.
- No file is created, changed, or deleted without a posted plan and the owner's explicit approval.
- Any failing target stops work until the owner decides; no blind retries or workarounds.
- Definition of done: `nx affected` lint, typecheck, and tests, run with `--skip-nx-cache`, zero new
  warnings, tests for new behavior.
- A new spec starts in a new chat from a `handoff.md`.

## Consequences

- Slower per change, but every edit is reviewable before it happens and the reasoning is recorded.
- Constitution amendments need owner approval, a Sync Impact Report, and a semantic version bump.

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- Agent autonomy with review after the fact: cheaper per change, but mistakes land before anyone sees
  the plan.
