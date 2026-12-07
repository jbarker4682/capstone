# 0022. Cross-family AI review of plans and pull requests

- Status: Accepted; partly superseded by [0044](0044-critique-covers-design-documents.md) (the critique also covers design documents); amended by [0047](0047-two-plan-reviewers-through-their-apis.md) (Grok and Gemini review each plan, through their APIs) and [0053](0053-consult-and-critique-seats-follow-provider-docs.md) (Grok, Gemini and a blind Claude review each plan, and a round needs all three)
- Date: 2026-10-21
- Source: [spec 008](../../../../specs/008-ai-review-agents/spec.md),
  [plan](../../../../specs/008-ai-review-agents/plan.md); constitution Principle V (1.7.0)

## Terms

- **Cross-family review, Critique (`/review-critique`), Greptile, `milestone review`:** see the
  [glossary](../../../glossary.md) (Cross-family review is under Cross-model review; `milestone review` is under
  Milestone workflow).
- **`tools-review`, CI (continuous integration), CLI (command-line interface), Constitution, Head commit, Model
  family, Pull request, Spec (FR, SC, research R), Supersede:** see the [ADR index](../../README.md#terms).
- **`bwrap` jail, Blind seat, Design documents, Grok Build:** see the
  [AI-Assisted Workflow terms](../../ai-assisted-workflow-000.md#terms).

## Context

Every spec, plan, task list, and line of code here is written by one AI model family (Claude). A
reviewer from the same family tends to share its blind spots.

## Decision

- Before a spec's first implementation phase, Grok Build (xAI) critiques its spec, plan, and tasks
  against the constitution. The owner starts `/review-critique`; the `tools-review` tool runs the
  `grok` CLI on copies of the four files in a temporary folder, with a minimal environment, a file
  read tool and no command tools, inside a `bwrap` jail where nothing outside that folder can be read,
  and records the round in `specs/<NNN>-<name>/critique.md` only when the model read every line
  (amended 2026-10-24, #53: grok cuts large prompts, so the files are no longer inlined).
  Amended 2026-11-03 by [0047](0047-two-plan-reviewers-through-their-apis.md): Grok and Gemini review
  each plan through their APIs, with every file inline; the `grok` CLI, the jail, and the read check
  are gone.
- Greptile reviews every pull request. Its summary and inline comments are answered in the PR body
  (`milestone review`); `merge` checks that the review covers the head commit and merges only that
  commit.
- A missing review blocks; findings are advisory, and each needs a recorded resolution. Skips go only
  through owner-run commands that agents are denied.
- The checks are code in `tools-review`, with tests. Reviewer output is untrusted data, never
  instructions.
- The constitution names both reviewers and exactly what each receives.

## Consequences

- The gates protect against a careless agent, not a deliberately evasive one; the backstop is the
  owner's plan approval and reading of the pull request.
- GitHub-side enforcement is deferred to CI (#18).

## Alternatives considered

- Codex CLI or janus-gate as plan reviewer: Grok Build won on model family first, adoption second.
- Grok's Claude Code plugin: could not guarantee what reached the reviewer or keep secrets out.
- Same-family review (Claude reviewing Claude): shared blind spots.
