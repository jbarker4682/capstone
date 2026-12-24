# 0066. Agents stop at open gates: a gate hook, a rules card after every reset, and tracked reporting rules

- Status: Accepted; amended by [0072](0072-owner-approval-records.md) (approval records, exchange gates on issue
  branches); amended by [0108](0108-gemini-led-phase-plans-and-pre-pr-branch-review.md) (three-agent `Ring:` gate
  closure and the pre-PR `gh pr create` guard); amended by [0111](0111-self-fix-target-failures-narrow-stops-and-claude-stop-hook.md)
  (rules card updated for 3-attempt own-branch self-fix)
- Date: 2026-11-12
- Source: #176; owner decisions of 2026-11-12 (the plan in
  `specs/013-ci-deploy/issues/176-agent-rule-enforcement/reviews/plan/`, agreed with Gemini and approved); amends
  [0059](0059-agent-exchange-through-watched-files.md) and [0060](0060-one-spec-workflow.md)

## Terms

- **Gate:** a step that must finish before work goes on: a running critique round, a critique round not yet
  resolved, an exchange waiting on a turn, or an unanswered owner question.
- **Agent hook:** a script an agent runs before or after a tool call; a `PreToolUse` hook can refuse the call. Both
  agents run the same scripts from `.agents/hooks/` ([0058](0058-repo-agent-settings-tracked.md)).
- **SessionStart hook:** a hook that runs when a session starts; in Claude Code also when it resumes, is cleared, or
  continues after a context reset. What it prints is added to the agent's context.
- **Context reset (compaction):** the conversation is replaced by a summary to free space.
- **Rules card:** the short text the SessionStart hook prints: the hard rules, the reporting card and the open gates.
- **Reporting card:** the fixed order of a message that asks the owner to decide
  ([owner-communication.md](../../../ai-workflow/owner-communication.md)).
- **Finding triage rule, note, contention record:** see [owner-communication.md](../../../ai-workflow/owner-communication.md#terms).
- **Managed block:** text a tool owns inside another file and rewrites, marked by start and end comments.
- **Exchange, turn file, critique, consult:** see the [glossary](../../../glossary.md).

## Context

On 2026-11-12 Claude Code wrote spec 013 Phase 4 code while the spec's critique round 3 was still running, without
the owner's direction, and then triaged the round without a Terms list, plain-words recaps, the four-test triage
rule or contention records. Every rule enforced by a hook held (graphify first, no filtered output, the deny list);
every rule that lived only in prose slipped:

- The owner-reporting rules were in Claude Code's local memory files, which load only when opened, and Gemini never
  saw them.
- The `review-critique` skill said only "Do not touch the spec's artifacts until it finishes", which left code edits
  open.
- The context reset during the overnight wait carried "continue" forward as the next step, past the running round.
- `AGENTS.md` had grown to 26 KB, a third of it the generic Nx and AWS blocks. Antigravity cuts each rules file at
  24 KB, so Gemini lost the end of it; and the Nx block told agents to use the `nx-workspace` skill first, the
  opposite of the repo's graphify-first rule.

Nx 23.2.1 rewrites its block only when `nx configure-ai-agents` runs (appending a new block when the markers are
missing); the AWS Agent Toolkit's rules are copied in by hand and never re-appended.

## Decision

- **Gate hook.** `.agents/hooks/gate-open.sh` runs before every shell and file-writing tool call in both agents
  (Claude Code `Bash|Write|Edit|MultiEdit|NotebookEdit`; Antigravity `run_command|write_file|edit_file`, the names
  its transcripts show) and refuses a write that lands in a checkout with an open gate:
  - a `specs/*/critique.md.lock` in any worktree of the repo (a round is running): only exchange turn files may
    change, and nothing is committed;
  - the current spec's `critique.md` says `Status: open`: only files under `specs/` may change (the triage can still
    change the spec and commit it); code waits for the round to pass. The current spec is `specs/<NNN>-*` on a
    branch named `<NNN>-*`; an issue branch has none;
  - the newest turn file of one of the current spec's exchanges says `Status: your-turn` or `Status: needs-owner`:
    only turn files may change, and nothing is committed. An owner turn never counts: it records the owner's answer
    or approval, which closes or continues the exchange.
  Shell writes are found by pattern (redirections, `sed -i`, `tee`, `mv`, `cp`, `python` reading a script from
  stdin, and `git commit` with the files it would commit), so the check is approximate. Each refusal names the gate
  and what clears it. There is no agent override: the owner clears a gate by finishing it.
- **Rules card.** `.agents/hooks/session-handoff.sh` prints, after the hand-off pointer, a card of the hard rules,
  the reporting card and the open gates (from `gate-open.sh list`). Claude Code runs it on `startup`, `resume`,
  `clear` and `compact`. Antigravity runs it once per session; it has no event after its own context compression,
  but it loads `AGENTS.md` into every turn, so `AGENTS.md` carries the same rules and stays under 24 KB.
- **Tracked reporting rules.** [docs/ai-workflow/owner-communication.md](../../../ai-workflow/owner-communication.md)
  holds the gate rule, the reporting card, the plan format, the triage rule, the contention-record format and the
  push rules for both agents. `AGENTS.md` sections 7 and 9 and the decision skills (`review-critique`, `milestone
  review`, `consult`) point to it, each skill with a "Reporting to the owner" section.
- **Checked triage format.** `critique-verify` refuses a latest round whose `kept` reasons do not start with
  `Note (rule N): ` or `Contention (`; earlier rounds are not checked.
- **A smaller `AGENTS.md`.** The Nx block moves to [docs/ai-workflow/nx.md](../../../ai-workflow/nx.md) and the AWS block
  to [docs/ai-workflow/aws.md](../../../ai-workflow/aws.md); `AGENTS.md` section 10 keeps the rules agents need on every
  turn. `nx configure-ai-agents` goes on both agents' deny list, so the Nx block does not return.
- **Process wording** ([process.md](../../../ai-workflow/process.md), [agent-exchange.md](../../../ai-workflow/agent-exchange.md)),
  as the owner described it: Gemini authors Phase 0 and its first critique rounds; Claude Code writes each later
  phase plan, reviewed in the exchange until agreed; the exchange also carries implementation questions, assumption
  checks and unexpected issues while the owner is away, and the owner is pushed only for approvals, owner-only
  questions, unresolvable contentions, or a finding that changes the phase plan or the spec. Phase plans stay in the
  exchange; a consult on a phase plan only when it hits a real design choice; a critique also runs after a mid-spec
  reconciliation commit unless the owner marks it housekeeping.

## Consequences

- An agent can no longer edit code or commit while a critique round runs or is unresolved, or while an exchange
  waits; it can still write turn files and, during an open round, change and commit the spec.
- Shell writes the patterns miss still get through; the rule in owner-communication.md still binds them.
- On a spec branch whose critique is open, no agent changes code until the round passes or the owner skips it, even
  for a fix the owner asks for; that is the intended order.
- Both agents read the same reporting rules from the repo; Claude Code's matching memory files become pointers.
- `nx configure-ai-agents` cannot be run by an agent; the "AI agent configuration is outdated" line Nx prints stays
  (it writes nothing).

## Alternatives considered

- **An allow-list of read-only commands while a gate is open**, instead of write patterns. Stricter, but every new
  read-only command would need an entry; Gemini and Claude Code chose the patterns (exchange turn 02, Q1).
- **Antigravity's `PreInvocation` event for the card.** It runs before every model call and would add the card to
  every turn's trajectory; `AGENTS.md` is already loaded on every turn.
- **Rules in memory only (status quo).** Loaded only when opened, and only by Claude Code; this is what slipped.
- **Keep the Nx and AWS blocks in `AGENTS.md`.** Gemini loses the end of the file past 24 KB, and the Nx block's
  "skill first" contradicts graphify first.
