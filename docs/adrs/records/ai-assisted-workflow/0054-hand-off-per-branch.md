# 0054. One hand-off per branch; issue branches stack on their parent

- Status: Accepted; amended by [0060](0060-one-spec-workflow.md) (which agent writes the hand-off) and
  [0071](0071-owner-decides-issue-branches.md) (the owner decides whether an issue gets its own branch)
- Date: 2026-11-06
- Source: issue #136 (its body holds the rules); refines
  [0045](0045-side-issues-branch-from-the-spec-branch.md)

## Terms

- **Hand-off, SHA:** see the [glossary](../../../glossary.md).
- **Issue branch:** a branch `issue/<N>-<slug>` for one GitHub issue outside a spec's phases.
- **HEAD:** the commit the current branch points to.
- **SessionStart hook:** the agent hook that runs when a session starts (`.agents/hooks/session-handoff.sh`).
- **`resolution.md`:** the file an issue branch writes at finish, recording what was decided and changed.

## Context

A spec had one hand-off, `specs/<spec>/handoff.md`, and every branch wrote it, issue branches included: 3ce8981 on
`issue/134-consult-seats-follow-docs` rewrote the spec's hand-off, so merging that issue would have replaced the
spec's hand-off with the issue's. Issues #130, #133, #134 and #135 were each started inside the session that found
them, so each session carried all the context before it. The SessionStart hook found a hand-off only while HEAD was
the commit that changed it. [0045](0045-side-issues-branch-from-the-spec-branch.md) started an issue branch only
from a spec branch or `main`.

## Decision

- One branch, one hand-off, one session. A spec branch keeps `specs/<spec>/handoff.md`. An issue branch
  `issue/<N>-<slug>` has a folder `issues/<N>-<slug>/` inside its parent's folder, holding `handoff.md` (that issue
  only) and, at finish, `resolution.md`:
  - parent is a spec branch: `specs/<spec>/issues/<N>-<slug>/`
  - parent is an issue branch: `<parent issue folder>/issues/<N>-<slug>/`
  - parent is `main`: `docs/issues/<N>-<slug>/`
- A branch never writes another branch's hand-off.
- An issue found mid-work: create the issue; commit one line to the parent's hand-off (paused on #N, and why);
  branch from the parent (a spec or an issue branch); write the issue's hand-off with only what the issue needs (the
  problem, evidence paths, decisions made); commit, push, `/clear`.
- Finish: `resolution.md` records what was decided and changed, its commits, and follow-ups; the PR body carries it.
  The PR's base is the parent branch. Both `handoff.md` and `resolution.md` merge into the parent and stay.
- After the merge, on the parent: `/clear`; the new session reads the parent's hand-off and the commits since it.
  The parent's next hand-off points to the issue's `resolution.md` without copying it.
- The SessionStart hook finds the hand-off by the current branch's name, not by whether HEAD is a hand-off commit,
  and lists the commits since that file last changed.

## Consequences

- Merging an issue leaves the parent's hand-off as the parent wrote it; the issue's hand-off and resolution stay in
  the parent's history next to the work they describe.
- Each issue starts in a new session with only its own context.
- `finish` reads an issue's PR base from where its folder sits, so the parent needs no other record.
- A stacked issue reaches its spec branch, and then `main`, only as each parent merges in turn.
- Whether Greptile reviews a pull request whose base is an issue branch is not known yet; the first stacked pull
  request shows it.

## Alternatives considered

- One hand-off per spec, written by every branch (before this record): an issue's merge replaces the spec's
  hand-off.
- Keep only `resolution.md` after the merge: the owner approved the rules on the condition that both files stay.
- Keep finding the hand-off through HEAD's commit: it finds nothing once any later commit lands.
