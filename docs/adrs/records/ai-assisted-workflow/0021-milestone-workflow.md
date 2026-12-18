# 0021. Milestone workflow: issues, branches, and pull requests

- Status: Accepted; refined by [0045](0045-side-issues-branch-from-the-spec-branch.md) (where issue branches start);
  amended by [0060](0060-one-spec-workflow.md) (phase plans reviewed through an exchange) and
  [0065](../cloud-and-delivery/0065-github-actions-ci-and-cd.md) (merges wait for the required `verify` check, no admin bypass);
  amended by [0108](0108-gemini-led-phase-plans-and-pre-pr-branch-review.md) (pre-PR branch review before
  `milestone pr` opens the pull request)
- Date: 2026-10-23 (first version 2026-10-20)
- Source: `.claude/skills/milestone/SKILL.md`; `AGENTS.md` §4; 3e8c348;
  [spec 008](../../../../specs/008-ai-review-agents/plan.md) (d9dde23)

## Terms

- **Milestone workflow, SHA:** see the [glossary](../../../glossary.md).
- **GitHub milestone:** a named group of issues on GitHub; here one per spec, plus `Backlog`.
- **Squash merge:** merging a pull request as one commit on the base branch.
- **Ruleset:** GitHub's branch protection rules for `main`.
- **Admin bypass:** merging with the Admin role's right to skip the ruleset (`gh pr merge --admin`).
- **Required status check (`verify`):** see the [glossary](../../../glossary.md).
- **Greptile:** the AI pull request reviewer, run through its GitHub app ([0022](0022-cross-family-ai-review.md)).

## Context

Every change made by an agent must be traceable to an approved piece of work, reviewable as one unit,
and land on `main` as a readable history.

## Decision

- Every change to git-tracked files is tied to a GitHub issue.
- A spec has a GitHub milestone, a `Spec: …` issue, and one issue and one commit per phase (Phase 0 is
  authoring). It has one branch, `<NNN>-<name>`, and one squash-merged pull request opened after its
  last phase, which closes the `Spec: …` issue.
- Other work uses `issue/<N>-<slug>` branches with one pull request each; every PR body has
  `Closes #<issue>`. Future specs and work items wait in the `Backlog` milestone.
- The squash commit message is the PR body, so the report stays on `main`.
- Merging needs the owner's explicit "merge". While the owner is the only contributor, merges use the
  Admin bypass of the `main` ruleset (which requires an approving review the author cannot give); this
  is dropped once collaborators can review.
- No pushes to `main`, force-pushes, rebases, or amended pushed commits.

## Consequences

- 2026-10-20: the first version had one branch and pull request per phase. Spec 008 (2026-10-23)
  changed it to one per spec, because Greptile reviews only open pull requests and should review the
  whole spec ([0022](0022-cross-family-ai-review.md)).
- 2026-11-13: [0065](../cloud-and-delivery/0065-github-actions-ci-and-cd.md) replaces the Admin bypass from spec 013's merge on: a
  no-bypass ruleset requires the `verify` commit status, the review count is 0, and `merge` waits for the required
  checks instead of using `--admin`.

## Alternatives considered

- One pull request per phase: the first version of this workflow, replaced as above.
- Direct commits to `main` (not recorded at the time): no review point.
