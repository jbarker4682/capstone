---
name: "milestone"
description: "Start or finish work on GitHub: one issue per spec phase (in the spec's milestone) or per other change, one branch per issue, one squash-merged PR per issue. Use `start <spec-dir> <phase>` before a phase's first task, `start issue <N>` for any other issue, `handoff <spec-dir>` before a new spec's first Spec Kit step, and `finish` when the work is done."
argument-hint: "start <spec-dir> <phase> | start issue <N> | handoff <spec-dir> | finish | merge"
user-invocable: true
---

# Milestone workflow

Implements the milestone workflow in `AGENTS.md` §4. Every step below that writes to git or GitHub needs an
approved plan first (§0.1); a failing command means stop and report (§0.2).

Arguments: `$ARGUMENTS`

## Conventions

- Milestone: `<NNN> <spec title>` (spec title from the first heading of `<spec-dir>/spec.md`).
- Issue title: `<NNN> Phase <N>: <phase title>` (phase title from the `## Phase <N>:` heading in `tasks.md`).
- Issue body: `.github/ISSUE_TEMPLATE/phase.md`, with the phase's task IDs and titles as a checklist.
- Branch: `<NNN>/p<N>-<slug>`, slug = the phase title in lowercase words joined by `-` (3–4 words).
  The branch is pushed as soon as it is created.
- Other issues (bugs, backlog items; git-tracked changes only): branch `issue/<N>-<slug>`, slug from the issue title (3–4 words).
- Future specs wait in the `Backlog` milestone as one `Spec: …` issue; their work items are its sub-issues.
- Commit: conventional (`feat(<scope>): …`), body ends with `Refs #<issue>` and the Co-Authored-By line.
- PR: title = the commit subject (it becomes the squash commit), body from `.github/pull_request_template.md`
  with `Closes #<issue>` and the §9 report. The squash commit message is the PR body, so the link stays on `main`.

## `start <spec-dir> <phase>`

1. Read the phase section of `<spec-dir>/tasks.md` and the spec title. If this is the spec's first phase, the
   spec was written in an earlier chat, and `<spec-dir>/handoff.md` is missing, run `handoff` first.
2. Look up existing state (read-only): `gh api repos/{owner}/{repo}/milestones --paginate`,
   `gh issue list --state all --search "<issue title> in:title"`, `git status`, `git branch --list`.
3. Post the plan: milestone (existing or new), issue (an existing open one is reused; otherwise its title and body),
   the spec's `Spec: …` issue in `Backlog` if any, branch name, and any uncommitted work that will carry over
   onto the branch. Stop and wait for approval.
4. After approval:
   - Create the milestone if missing: `gh api repos/{owner}/{repo}/milestones -f title="<milestone>"`.
   - Create the issue if missing: `gh issue create --title … --body-file <scratch file> --milestone "<milestone>"`.
   - If the spec has a `Spec: …` issue: move it into the milestone (`gh issue edit <N> --milestone …`) and link
     the phase issue as its sub-issue (`gh api -X POST repos/{owner}/{repo}/issues/<N>/sub_issues -F sub_issue_id=<id>`,
     id from `gh api repos/{owner}/{repo}/issues/<phase issue> --jq .id`). The last phase's PR also closes it.
   - `git switch main && git pull --ff-only` (skip the pull when there is uncommitted work; it carries over), then
     `git switch -c <branch>`, then `git push -u origin <branch>` (publishes the branch at `main`'s commit;
     uncommitted work stays local).
5. Report the issue URL and branch.
6. Run `/speckit-implement` scoped to this phase (its checks: prerequisites, checklists, extension hooks,
   context). Post the phase's implementation plan and stop for approval (`AGENTS.md` §0.1); implement one phase only.

## `start issue <N>`

1. Read the issue (`gh issue view <N>`); look up `git status` and `git branch --list`.
2. Post the plan: branch `issue/<N>-<slug>` and any uncommitted work that will carry over. Stop and wait for approval.
3. After approval: the same git steps as `start` step 4 (switch to `main`, pull, create the branch, push it).
4. Report the branch. `finish` and `merge` work the same as for phases.

## `handoff <spec-dir>`

A new spec starts in a new chat (`AGENTS.md` §7). Run this before the spec's first Spec Kit step
(`/speckit-specify`), or whenever the user asks to continue a spec in a fresh chat.

1. Read `git log -1 main`, `git status`, and the spec's GitHub issues (read-only).
2. Draft `<spec-dir>/handoff.md` (create `<spec-dir>` if needed) with only what the repo and memory don't record:
   - **Where we are**: last `main` commit, the spec's issues and branch, uncommitted work, done and next steps.
   - **Decisions from conversation** not yet in the spec, each with its reason.
   - **Open questions** for the next step.
   - **Read first**: the files the next chat needs, in order.
3. Show the draft and stop for approval; write it after approval. It is committed with the spec's next commit.
4. Tell the user to start a new chat that begins with: read `<spec-dir>/handoff.md`.

## `finish`

1. Confirm the current branch is a phase branch, not `main`.
2. Run the §5 verification with `--skip-nx-cache` (and e2e if it applies, after asking).
3. Show `git status --short`, the exact paths to stage, the commit message and the PR body. Stop and wait for approval.
4. After approval: `git add <paths>`, `git commit -m …`, `git push`,
   `gh pr create --title … --body-file <scratch file> --milestone "<milestone>"`.
5. Report the PR URL. Do not merge.

## `merge`

Only on the user's explicit "merge":
check the PR body has `Closes #<issue>` (`gh pr view --json body`; stop and report if not), then
`gh pr merge --squash --delete-branch --admin`, then `git switch main && git pull --ff-only`. Report the merge commit.
`--admin` uses the Admin role's bypass of the `main` ruleset, which requires one approving review that the user
cannot give their own PR. Drop it once there are collaborators who can review: then wait for an approval instead.

## Never

Push to `main`, force-push, rebase, amend pushed commits, or merge without an explicit "merge" (`AGENTS.md` §4).
