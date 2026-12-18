# 0059. Claude Code and Gemini trade review turns through watched files; the owner is pushed only for judgment

- Status: Accepted (2026-11-11, after the first exchange, the spec 013 critique round 2 triage in
  `specs/013-ci-deploy/reviews/round-2-triage/`, ran end to end in three turns); amended by [0060](0060-one-spec-workflow.md) (every
  phase plan goes through an exchange; hand-off channel) and by [0061](0061-exchange-standby-and-hand-over.md)
  (standby and moved turns: the owner no longer relays the start of an exchange) and by
  [0066](0066-agent-gates-and-rules-card.md) (the exchange also carries implementation questions; a waiting
  exchange is a gate the hook enforces); amended by
  [0108](0108-gemini-led-phase-plans-and-pre-pr-branch-review.md) (three-agent `Ring:` closure, two-agent execution
  folder, and pre-PR branch review)
- Date: 2026-11-11
- Source: #155; owner decisions of 2026-11-10 (stop-and-push cases, agreed plans stop for approval, 30-minute
  silence timeout)

## Terms

- **Exchange / turn file / watcher / silence timeout / push:** see
  [docs/ai-workflow/agent-exchange.md](../../../ai-workflow/agent-exchange.md#terms) and the [glossary](../../../glossary.md).
- **Reactive wakeup:** Antigravity resumes an agent that ended its turn when a background command it started exits.
- **Headless run:** a one-shot agent run from the command line (`claude -p`, `agy -p`) with no interactive session.

## Context

Gemini (Antigravity) plans and reviews; Claude Code implements and reviews (AGENTS.md section 3.1). Until now the
owner copied each reply from one agent to the other by hand, even when there was nothing to decide. On 2026-11-10 the
owner asked for the agents to talk directly and to be interrupted only for an unresolvable contention, an owner-only
question, a design conflict, or a non-recoverable exception, with a 30-minute silence timeout and agreed plans still
stopping for approval. Gemini confirmed that Antigravity can wait on a background command and be woken when it exits;
Claude Code can do the same.

## Decision

- The agents exchange numbered turn files in a folder per topic, each ending with a status line (`your-turn`,
  `needs-owner`, `agreed`), in the contention-record format.
- Each agent waits with the same tracked script, `.agents/exchange/wait-turn.sh`, started as a background command; the
  agent's harness resumes it when the script exits.
- The owner is pushed only for the cases listed in the protocol, always including an agreed plan before any repo edit
  and 30 minutes of peer silence, which the waiting agent reports on the silent one's behalf.
- During an exchange the agents write only turn files; commits wait until it ends. AGENTS.md section 0.1 is unchanged.

## Consequences

- The owner stops relaying routine turns and still decides every agreed plan and every real disagreement.
- Exchanges leave a written record with proof, ready for ADRs to cite.
- Every wake-up is a paid model turn; the turn cap (8) and the stop cases bound the spend.
- Both agent sessions must stay open while an exchange runs.

## Alternatives considered

- **The owner as relay (status quo).** Safe but slow; most relayed turns needed no decision.
- **A headless orchestrator** driving `claude -p` and `agy -p` from a watcher script. Needs no open sessions, but
  headless runs have no permission prompts, so every guard would rest on hooks alone; and it adds a process to run
  and audit.
- **Antigravity's Stop hook returning `continue` to keep polling.** Hooks run synchronously and block the agent loop,
  and forced continuations are capped (`MAX_FORCED_INVOCATIONS`).
- **The `tools/review` API seats.** They have no repository access and suit one-shot critiques, not a working
  exchange between the two agents that hold the repo context.
