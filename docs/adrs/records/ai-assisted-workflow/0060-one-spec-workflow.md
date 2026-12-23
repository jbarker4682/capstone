# 0060. One spec workflow: Gemini authors the spec, Claude Code plans and implements each phase, every phase plan reviewed through an exchange

- Status: Accepted; amended by [0066](0066-agent-gates-and-rules-card.md) (gates, owner-communication rules, the
  exchange during implementation) and [0103](0103-finish-ticks-phase-tasks.md) (`finish` ticks phase tasks in
  `tasks.md`, no skip needed); amended by [0108](0108-gemini-led-phase-plans-and-pre-pr-branch-review.md) (Gemini
  leads phase plans in a three-agent ring, Claude Code implements delegated steps, Gemini, Claude Code and Grok CLI
  review the branch before `milestone pr`)
- Date: 2026-11-11
- Source: #161 (its body holds the owner's decisions); amends [0006](0006-spec-driven-workflow.md),
  [0021](0021-milestone-workflow.md), [0054](0054-hand-off-per-branch.md) and
  [0059](0059-agent-exchange-through-watched-files.md)

## Terms

- **Phase plan, micro-plan, stage, session boundary, housekeeping change:** see
  [docs/ai-workflow/process.md](../../../ai-workflow/process.md#terms).
- **Exchange, critique, consult, hand-off, Spec Kit:** see the [glossary](../../../glossary.md).

## Context

The workflow has three planning levels (spec, phase, single change) and three review mechanisms (critique, consult,
exchange), but on 2026-11-11, during spec 013, no document said which applies when, who writes what, or how work
passes between agents and sessions. #161 lists the gaps:

- AGENTS.md section 3.1 said Gemini plans and Claude implements; the milestone skill had Claude write every phase
  plan; spec 013 Phase 1 had Claude write it and Gemini review it through an exchange, ad hoc.
- `docs/ai-workflow/README.md` gave the critique two seats; the review-critique skill and the glossary gave three.
- Phase plans were reviewed by a second model only when the owner asked, and had no standard location.
- No rule said when to use a consult, an exchange or neither; where a finding made mid-phase goes; or when a
  mid-phase change becomes a spec, plan or tasks change.
- Ticking a `tasks.md` checkbox tripped `critique-verify`.
- The README diagram left out Phase 0, the hand-off, consults, exchanges, side issues and the failure path.
- The hand-off rules (0054) assumed one agent per branch.

## Decision

The process is written once, in [docs/ai-workflow/process.md](../../../ai-workflow/process.md); AGENTS.md, the skills and
the other workflow docs point to it.

- **Roles:** Gemini owns spec-level planning (Phase 0: Spec Kit artifacts, critique triage, the hand-off to Phase
  1). Claude Code owns phase plans and implementation.
- **Phase plans:** every phase plan is written by Claude Code in `specs/<spec>/reviews/phase-<N>-plan/01-claude.md`
  and reviewed by Gemini through an exchange before the owner approves it; `finish` requires its last turn to be
  agreed. The approved plan covers the edits it lists.
- **Change size:** a mid-phase change within the phase's files needs only a micro-plan; a change to a design
  decision in the agreed phase plan goes back through the exchange; a change to `spec.md`, `plan.md`, `tasks.md` or
  a design document goes through critique. A housekeeping change to those files needs no new round: the owner
  records it with `critique-skip --reason "housekeeping: …"`.
- **Consult or exchange:** a consult (owner-started) is for an open design question with two or more defensible
  options where a blind outside view matters; an exchange checks a concrete plan or change against the repo.
- **Findings during a phase:** folded into the phase, with the owner's approval, when the checkpoint or the
  definition of done cannot pass without them; otherwise a new issue (an issue branch if it blocks, else Backlog).
- **Hand-offs:** within a live session the agents pass work only through exchange turn files; across a session
  boundary only through the branch's `handoff.md`. The agent that ran the stage writes it; the other agent's open
  work stays in its latest turn file, which the hand-off links to.
- Not decided here: `finish` ticking a phase's tasks and `critique-verify` ignoring checkbox-only changes, which is a
  `tools/review` change with its own issue (#162).

## Consequences

- Every phase costs one exchange (at least one turn from each agent) before implementation starts; the owner still
  approves every plan.
- Gemini's role moves from planning every change to authoring specs and reviewing phase plans.
- A hand-off never duplicates turn-file content, so the two agents never hold two versions of the same open work.
- Housekeeping changes rely on the owner's skip until `critique-verify` can recognise them itself.

## Alternatives considered

- **Gemini writes phase plans (the old section 3.1):** Claude Code, which implements, would carry out a plan it did
  not check against the code it edits, and Gemini would spend its tokens planning every phase.
- **Phase plans reviewed only when the owner asks (before this record):** the one reviewed plan, spec 013 Phase 1,
  had an error Gemini caught (`serve-static` instead of `serve-cdn`,
  `specs/013-ci-deploy/reviews/phase-1-plan/02-gemini.md`, P6.1) that would otherwise have shipped.
- **A consult for every phase plan:** blind seats cannot check a plan against the repo, and each run costs API
  tokens.
- **Both agents write the hand-off:** two writers on one file diverge, and 0054 allows one hand-off per branch.
- **A new critique round for every housekeeping change:** a full three-seat run to review renumbered references or a
  ticked checkbox costs API tokens and a round of the three-round cap for no new content.
