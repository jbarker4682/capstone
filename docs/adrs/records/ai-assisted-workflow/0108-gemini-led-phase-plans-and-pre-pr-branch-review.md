# 0108. Gemini leads three-agent phase plans, Claude Code implements delegated steps, and Gemini, Claude Code and Grok CLI review the branch before `milestone pr`

- Status: Accepted
- Date: 2026-12-17
- Source: Spec 016 (#46, #50), owner workflow decision of 2026-12-17; amends [0021](0021-milestone-workflow.md),
  [0059](0059-agent-exchange-through-watched-files.md), [0060](0060-one-spec-workflow.md) and
  [0066](0066-agent-gates-and-rules-card.md)

## Context

Under [0060](0060-one-spec-workflow.md), Claude Code wrote each phase plan as
`reviews/phase-<N>-plan/01-claude.md`, Gemini reviewed it in a two-agent exchange, and `milestone finish`
([0021](0021-milestone-workflow.md)) opened the pull request on a spec's last phase. No agent reviewed the whole
branch diff before Greptile and CI saw it.

Spec 016's Phase 0 ran as a three-agent ring (Gemini, Claude Code and the Grok CLI), and the ring found defects a
two-agent review had passed. Running step-by-step delegation inside such a ring folder breaks it in two ways:
- the ring closes only on three consecutive `agreed` turns from three different agents, and a two-agent step pair
  never has three senders;
- each agent has at most 4 turns per stage, and a five-task phase would use them up.

## Decision

- **Phase plans (`reviews/phase-<N>-plan/`).** Gemini owns Phase 0 and also writes the first turn of every later
  phase plan, `01-gemini.md`, with `Ring: gemini claude grok`. Claude Code and the Grok CLI review it against the
  live repository. The plan is agreed when three consecutive turns from the three ring members say
  `Status: agreed`, with at most 4 turns per agent in the stage. The owner then approves it.
- **Step execution (`reviews/phase-<N>-execution/`).** The owner's approval closes the plan stage and resets the
  turn count. Gemini writes a moved turn into the plan folder and hands Claude Code each approved step in the
  two-agent execution folder, which has no `Ring:` header. Each step is two `agreed` turns, Gemini's assignment and
  Claude Code's report, and these pairs do not count toward the 4-turn cap. The Grok CLI stays on standby unless a
  turn is addressed to it. A dispute opens a counted contention stage.
- **`milestone finish`, then `reviews/pre-pr-review/`, then `milestone pr`.** On a spec's last phase or on an
  `issue/<N>-<slug>` branch, `milestone finish`:
  - commits and pushes;
  - makes the `$GOV_DIR` records commit, covering the plan and execution folders;
  - closes the phase issue on spec phases;
  - runs `graphify update .`;
  - stops without running `gh pr create`.

  Gemini and the Grok CLI, with Claude Code in the same `Ring: gemini claude grok`, then review
  `git diff <base>...HEAD` in the branch's own `reviews/pre-pr-review/` folder. Each turn carries a
  `Reviewed-Head: <sha>` line, and a fix commit that moves `HEAD` restarts the 4-turn count in that folder.
  `milestone pr` opens the pull request only when the last three turns, not counting `00-*` files or `*-owner.md`
  turns, say `Status: agreed`, come from all three ring members, and carry a `Reviewed-Head` that resolves to
  `HEAD`.
- **Enforcement.** `.agents/hooks/gate-open.sh` refuses `gh pr create` until the pre-PR review closes this way:
  - it looks only in the current branch's own folder, never in a parent spec's folder on a stacked `issue/*` branch;
  - an `*-owner.md` turn never waives the `Reviewed-Head` check.

## Consequences

- Defects that span phases are found by Gemini and the Grok CLI on the whole branch before Greptile and CI run, and
  routine steps stay fast as two-turn pairs.
- A pull request opens one step later than before, after the pre-PR review closes.
- Every fix commit made during the pre-PR review costs a new agreed round on the new `HEAD`.
- Phase plans carry three reviews, so a plan takes more turns before the owner sees it.

## Alternatives considered

- **Running `gh pr create` inside `finish`.** Not chosen: the new guard would refuse it in the middle of `finish`.
- **Step delegation inside `reviews/phase-<N>-plan/`.** Not chosen: the two-agent pairs break the three-sender
  closure and use up the 4-turn cap on five-task phases.
- **One folder per review round (`pre-pr-review-<n>`).** Not chosen: the hook would need to find the newest folder,
  where one fixed folder gives a deterministic lookup.

## Terms

- **Ring:** the `Ring:` header of an exchange turn file listing the agents that take turns in order; an exchange
  with a ring closes on consecutive `agreed` turns from every member.
- **`Reviewed-Head`:** the line in each pre-PR review turn naming the commit the agent reviewed; it must resolve to
  `HEAD` for `milestone pr` to open the pull request.
- **`milestone pr`:** the `milestone` skill step that opens a branch's pull request after its pre-PR review closes.

Shared terms (exchange, turn file, gate, hand-off) are in the [glossary](../../../glossary.md) and the
[AI workflow terms](../../../ai-workflow/README.md#terms).
