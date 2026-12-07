# 0071. The owner decides whether an issue found mid-work gets its own branch

- Status: Accepted
- Date: 2026-11-17
- Source: issue #234 (owner, 2026-11-17); amends [0054](0054-hand-off-per-branch.md)

## Terms

- **Issue branch:** a branch `issue/<N>-<slug>` for one GitHub issue outside a spec's phases.
- **Parent branch:** the branch an issue branch starts from and merges back into.
- **PR (pull request):** a GitHub request to merge one branch into another; its body names the issues it closes.
- **Hand-off:** see the [glossary](../../../glossary.md).

## Context

[0054](0054-hand-off-per-branch.md) gave every issue found mid-work its own branch, hand-off and session. #234 (an
approval gate for the agents) blocked #231's work but was small and close to it; the owner kept it on
`issue/231-unit-of-work-orchestrator`. A fixed rule made a branch, a hand-off and a new session even when the issue
was a few commits. Nothing in code needs one issue per branch: the PR check only needs a `Closes #<issue>` line
(`tools/review/src/pr.ts`).

## Decision

- A blocking issue found mid-work: the agent proposes, and the owner decides by its size, whether it gets its own
  `issue/<N>-<slug>` branch (with its own hand-off and a new session, as in 0054) or stays on the current branch.
- On the current branch: one line `Includes #<N>: <why>` in the current branch's hand-off, the issue's work in its own
  commits (`Refs #<N>`), and `Closes #<N>` in the current branch's PR body, one line per issue it carries.
- Everything else in 0054 stands: one hand-off per branch, and a branch never writes another branch's hand-off.

## Consequences

- A small issue costs no extra branch, pull request or session; its history stays next to the work that found it.
- The current branch's PR closes several issues, and its review covers them together.
- The owner's choice is one more question per issue found; the agent states the issue's size when it proposes.

## Alternatives considered

- Keep 0054's fixed rule: a branch and a new session even for a few commits.
- Let the agent decide by size: the owner wants that call, since it changes what a PR and a session hold.
