---
name: "session-end-handoff"
description: "End a session so the next one can continue it: commit and push all uncommitted work, then write the current branch's hand-off under the governance root, $GOV_DIR (a spec branch's specs/<spec>/handoff.md, an issue branch's issues/<N>-<slug>/handoff.md), and commit and push it there. Run it before /clear; after /clear the session-start-handoff hook points the new session at the hand-off. Gathers the state read-only, copies every draft in full, and writes and commits only after the owner approves."
user-invocable: true
---

# Hand-off

Run it at each trigger in `docs/ai-workflow/process.md` (Hand-offs): the end of a session or `/clear`, before a new
spec's first Spec Kit step, `milestone start issue`, after a `milestone finish` when the next phase starts in a new
session, context nearly full, and a stage passing to the other agent. Not between turns of a live exchange or between
tasks in one session. The agent that ran the stage writes it (Gemini after Phase 0 authoring, Claude Code after an
implementation session). The hand-off holds only what the repo and memory don't record; it doesn't restate
`AGENTS.md`, memory, or the spec.

## Terms

- **Stage, session boundary:** see `docs/ai-workflow/process.md` (Terms).
- **Hand-off, exchange, turn file, standby, moved turn:** see `docs/glossary.md`.
- **Governance root (`$GOV_DIR`), governance record, `gov:` path:** see `AGENTS.md` (Terms; section 4, Governance
  records). `$GOV_DIR` is `.governance/` in this checkout unless `CAPSTONE_GOVERNANCE_DIR` names another path; it is
  its own Git repository, on `main`.
- **`Capstone-Commit:` stamp:** the hand-off's second line, the full ID of the commit of this repo it was written
  against.

## Hand-off path

One branch, one hand-off, one session (ADR 0054). The current branch's name gives the path, and a branch never
writes another branch's hand-off. Every path below is under `$GOV_DIR`, never in this repo.
- Spec branch `<NNN>-<name>`: `$GOV_DIR/specs/<NNN>-<name>/handoff.md`.
- Issue branch `issue/<N>-<slug>`: `handoff.md` in the issue's folder, `issues/<N>-<slug>/` inside its parent's
  folder; once committed, `git -C "$GOV_DIR" ls-files -- '*/issues/<N>-<slug>/handoff.md'` finds it. The first time
  (`milestone start issue`), the parent is the branch the issue branch was created from:
  - a spec branch: `$GOV_DIR/specs/<spec>/issues/<N>-<slug>/`
  - an issue branch: `<parent's issue folder>/issues/<N>-<slug>/`
  - `main`: `$GOV_DIR/docs/issues/<N>-<slug>/`
- This repo's `main`: stop; nothing is committed there.

## An issue found mid-work

`milestone start issue <N>` commits one line to this branch's hand-off in `$GOV_DIR` (`Paused on #<N>: <why>`) and
creates the issue's branch from this one. On that branch, this skill writes the issue's first hand-off with only what
the issue needs: the problem, the evidence paths, and the decisions made. Then commit, push, and `/clear`: the issue
continues in its own session.

## Steps

1. Gather the state (read-only):
   - `git log -1 --oneline main`; `git status -sb`; the branch head; `git -C "$GOV_DIR" status -sb`.
   - Commits since the last hand-off: `git log --oneline <sha>..HEAD`, `<sha>` from the current hand-off's
     `Capstone-Commit:` line (a hand-off still tracked in this repo, from before spec 015: `git log -1 --format=%H --
     <hand-off path>`; none yet: the branch's own commits).
   - The spec's milestone (`<NNN> <spec title>`): its open issues (`gh issue list --milestone "<milestone>"`) and open
     PRs into this branch (`gh pr list --base <branch>`).
   - The current hand-off, if any: carry over what is still open or not yet in the docs; drop what is done and
     recorded elsewhere.
   - Open exchanges on this branch (a `reviews/<topic>/` folder under `$GOV_DIR/<spec or issue folder>/` whose last
     turn file is not `Status: agreed`, `Status: moved`, or an owner turn approving the plan): link the latest turn
     file, where the other agent records its open work; never copy it.
   - Gemini's standby folder: the closed exchange Gemini last joined or answered (its moved turns lead there), so the
     next session can hand Gemini over (`docs/ai-workflow/agent-exchange.md`, Standby).
   - Issues merged into this branch since the last hand-off: point to each one's `resolution.md` under `$GOV_DIR`;
     never copy it.
   - This session: decisions, owner choices, drafts, and prompts not yet in a file.
2. Draft the hand-off in this format (sections with nothing to say are left out):
   - `# Hand-off: spec <NNN>, <one-line state>` (an issue branch: `# Hand-off: issue #<N>, <one-line state>`)
   - `Capstone-Commit: <sha>` as the second line: the full ID (`git rev-parse HEAD`) of this repo's commit the
     hand-off is written against, which is the work commit of step 4 when there is one. The draft shows a
     placeholder until that commit exists.
   - `## Where we are`: last `main` commit, branch, closed and open issues and PRs, what was done since the last
     hand-off, and the work in progress the work commit includes, each path with the task it belongs to; last, the
     line `Gemini standby: <folder>` (the folder's path relative to `$GOV_DIR`).
   - `## Next`: the first task for the next session, then the ones after it, each with what is already approved.
   - `## Decisions not yet in the docs`: each with its reason, and the task that reconciles it.
   - `## Open questions`.
   - `## Read first`: the files the next session needs, in order, this file first.
   Every draft, list, design, or prompt it refers to is copied in full, never "in conversation": the next session
   cannot see this one.
3. Show, then stop for approval:
   - the full draft in the chat, also written to a scratch file with its full path given (SendUserFile when the
     owner is on the phone);
   - the work commit, only when `git status --short` lists anything in this repo: its paths, also listed in the
     `files` block of the plan file `.agents/plans/<branch key>/handoff-work.md`, with its code
     (`.agents/hooks/approval.sh code`), and its message, a conventional one for the work it holds, marked as
     unfinished (for example `feat(<NNN>): <what>, work in progress`); the body names the work in progress, then
     `Refs #<open phase issue>` (or the `issue/…` branch's issue) and the Co-Authored-By line;
   - the hand-off commit in `$GOV_DIR`: the hand-off and every path in `git -C "$GOV_DIR" status --short` (closed
     exchanges' turn files not committed yet, for example), listed as `gov:<path>` in the `files` block of the plan
     file `.agents/plans/<branch key>/handoff.md`, with its code, and its message,
     `docs(handoff): <NNN> hand-off, <state in a few words>` (an issue branch: `docs(handoff): issue <N> hand-off,
     …`); the body has `Capstone-Commit: <sha>`, then `Refs <owner>/capstone#<open phase issue>` (the full form: a
     bare `#N` there points at the governance repository's own issues) and the Co-Authored-By line;
   - no backticks or double quotes in either message. One approval covers one commit, so two commits need two
     `approve <code>` lines, the work commit's first; the owner can type both in one message (ADR 0087).
4. After the owner's `approve <code>` lines (ADR 0072):
   - the work commit, when there is one: `git add <paths>`, `git commit`, `git push`;
   - then write the hand-off under `$GOV_DIR`, its stamp set to `git rev-parse HEAD`, and
     `git -C "$GOV_DIR" add <paths>`, `git -C "$GOV_DIR" commit`, `git -C "$GOV_DIR" push`.
   A failing git hook or push: follow `AGENTS.md` §0.2 (fix own-branch failures inside approved files up to 3 attempts
   per check; stop and report if pre-existing, outside the plan, or surviving 3 attempts).
5. Report both commits, then tell the owner: type `/clear`, then any message (`go`). The SessionStart hook
   (`.agents/hooks/session-start-handoff.sh`, run by all three agents) names this branch's hand-off and, from its stamp, the
   commits since it; the session starts by reading it.
