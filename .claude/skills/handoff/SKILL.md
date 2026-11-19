---
name: "handoff"
description: "End a session so the next one can continue it: write the current branch's hand-off (a spec branch's specs/<spec>/handoff.md, an issue branch's issues/<N>-<slug>/handoff.md), commit it with all uncommitted work, and push. Run it before /clear; after /clear a SessionStart hook points the new session at the hand-off. Gathers the state read-only, copies every draft in full, and writes and commits only after the owner approves."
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

## Hand-off path

One branch, one hand-off, one session (ADR 0054). The current branch's name gives the path, and a branch never
writes another branch's hand-off.
- Spec branch `<NNN>-<name>`: `specs/<NNN>-<name>/handoff.md`.
- Issue branch `issue/<N>-<slug>`: `handoff.md` in the issue's folder, `issues/<N>-<slug>/` inside its parent's
  folder; once committed, `git ls-files -- '*/issues/<N>-<slug>/handoff.md'` finds it. The first time (`milestone
  start issue`), the parent is the branch the issue branch was created from:
  - a spec branch: `specs/<spec>/issues/<N>-<slug>/`
  - an issue branch: `<parent's issue folder>/issues/<N>-<slug>/`
  - `main`: `docs/issues/<N>-<slug>/`
- `main`: stop; nothing is committed there.

## An issue found mid-work

`milestone start issue <N>` commits one line to this branch's hand-off (`Paused on #<N>: <why>`) and creates the
issue's branch from this one. On that branch, this skill writes the issue's first hand-off with only what the issue
needs: the problem, the evidence paths, and the decisions made. Then commit, push, and `/clear`: the issue continues
in its own session.

## Steps

1. Gather the state (read-only):
   - `git log -1 --oneline main`; `git status -sb`; the branch head.
   - Commits since the last hand-off: `git log --oneline <sha>..HEAD`, `<sha>` from
     `git log -1 --format=%h -- <hand-off path>` (none yet: the branch's own commits).
   - The spec's milestone (`<NNN> <spec title>`): its open issues (`gh issue list --milestone "<milestone>"`) and open
     PRs into this branch (`gh pr list --base <branch>`).
   - The current hand-off, if any: carry over what is still open or not yet in the docs; drop what is done and
     recorded elsewhere.
   - Open exchanges on this branch (a `reviews/<topic>/` folder whose last turn file is not `Status: agreed`,
     `Status: moved`, or an owner turn approving the plan): link the latest turn file, where the other agent records
     its open work; never copy it.
   - Gemini's standby folder: the closed exchange Gemini last joined or answered (its moved turns lead there), so the
     next session can hand Gemini over (`docs/ai-workflow/agent-exchange.md`, Standby).
   - Issues merged into this branch since the last hand-off: point to each one's `resolution.md`; never copy it.
   - This session: decisions, owner choices, drafts, and prompts not yet in a file.
2. Draft the hand-off in this format (sections with nothing to say are left out):
   - `# Hand-off: spec <NNN>, <one-line state>` (an issue branch: `# Hand-off: issue #<N>, <one-line state>`)
   - `## Where we are`: last `main` commit, branch, closed and open issues and PRs, what was done since the last
     hand-off, and the work in progress this commit includes, each path with the task it belongs to; last, the line
     `Gemini standby: <folder>`.
   - `## Next`: the first task for the next session, then the ones after it, each with what is already approved.
   - `## Decisions not yet in the docs`: each with its reason, and the task that reconciles it.
   - `## Open questions`.
   - `## Read first`: the files the next session needs, in order, this file first.
   Every draft, list, design, or prompt it refers to is copied in full, never "in conversation": the next session
   cannot see this one.
3. Show, then stop for approval:
   - the full draft in the chat, also written to a scratch file with its full path given (SendUserFile when the
     owner is on the phone);
   - the paths to stage: the hand-off and every path in `git status --short`, also listed in the `files` block of
     the plan file `.agents/plans/<branch key>/handoff.md`, with its code (`.agents/hooks/approval.sh code`);
   - the commit message: `docs(spec): <NNN> hand-off, <state in a few words>` (an issue branch:
     `docs(spec): <NNN> issue <N> hand-off, …`, or `docs(handoff): issue <N> hand-off, …` when its parent is
     `main`); the body names the work in progress it includes, then `Refs #<open phase issue>` (or the `issue/…`
     branch's issue) and the Co-Authored-By line; no backticks or double quotes.
4. After the owner's `approve <code>` (ADR 0072): write the hand-off, then `git add <paths>`,
   `git commit`, `git push`. A failing git hook or push: stop and report (`AGENTS.md` §0.2).
5. Report the commit, then tell the owner: type `/clear`, then any message (`go`). The SessionStart hook
   (`.agents/hooks/session-handoff.sh`, run by both agents) names this branch's hand-off and the commits since it; the session starts by reading it.
