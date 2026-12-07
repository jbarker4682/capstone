# 0045. Side issues branch from the spec branch in progress

- Status: Accepted; refined by [0054](0054-hand-off-per-branch.md) (hand-offs per branch; issue branches from issue branches)
- Date: 2026-10-31
- Source: owner decision 2026-10-31, after #101 (PR #102); refines [0021](0021-milestone-workflow.md)

## Terms

- **`merge`, Graph refresh, Squash-merged, ADR index, Greptile:** see the [glossary](../../../glossary.md) (`merge` is
  under Milestone workflow; Graph refresh is under graphify; Squash-merged is under Squash merge; ADR index is under
  ADR (Architecture Decision Record)).
- **Constitution, Pull request, Spec (FR, SC, research R):** see the [ADR index](../../README.md#terms).
- **`Closes #<issue>`, Issue branch, Spec branch:** see the
  [AI-Assisted Workflow terms](../../ai-assisted-workflow-000.md#terms).

## Context

[0021](0021-milestone-workflow.md) branched every `issue/<N>-<slug>` branch from `main`. Issue #101
came up during spec 011 Phase 3, was branched from `main`, and merged there. Merging `main` back into
the spec branch then conflicted: both lines had amended the constitution and both had used version
2.2.0 for different changes, and both had added rows to the ADR index.

## Decision

- An issue that comes up while a spec branch is in progress is branched from that spec branch, and its
  pull request targets that branch. Other issues still branch from `main`.
- GitHub closes an issue from `Closes #<issue>` only for the default branch, so `merge` closes the
  issue itself when the base is a spec branch, and skips the graph refresh, which follows `main`.
- The change reaches `main` with the spec's squash-merged pull request.

## Consequences

- The side change sees the spec's current files, so it cannot conflict with them on the way back.
- The change waits for the spec's pull request to reach `main`.
- Greptile reviews a pull request into any branch when it opens; later pushes need a manual re-trigger,
  as on `main`.

## Alternatives considered

- Branch from `main` and merge `main` into the spec branch afterwards (0021): conflicts whenever both
  touch the same files, as #101 did.
