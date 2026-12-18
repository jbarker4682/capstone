# Spec workflow: who plans, who reviews, how work passes on

How a spec goes from a Backlog issue to a merged pull request: the stages, which agent leads each, what each step
produces and where, which review applies when, and how work passes between agents and sessions. It is for anyone who
directs the agents, or who wants to follow how a change is planned, reviewed and committed.

Decisions:

- [ADR 0060](../adrs/records/ai-assisted-workflow/0060-one-spec-workflow.md): this workflow.
- [ADR 0066](../adrs/records/ai-assisted-workflow/0066-agent-gates-and-rules-card.md): how the agents wait at gates
  and report to the owner ([owner-communication.md](owner-communication.md)).
- [ADR 0108](../adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md):
  Gemini-led phase plans in a 3-agent ring, step-by-step execution, and the pre-PR branch review.

The operating contract that applies at every step is [AGENTS.md](../../AGENTS.md), with the standing rules in
[standing-rules.md](standing-rules.md); the commands are in `.agents/skills/` (milestone, handoff, review-critique,
consult).

---

## How the agents work together

The owner's model (2026-12-17, ADR 0108):

1. **Phase 0:** Gemini writes the spec and runs the first critique rounds on the spec documents.
2. **Each later phase:** Gemini writes the phase plan as `01-gemini.md` in a 3-agent ring
   (`Ring: gemini claude grok`); Gemini, Claude Code and Grok CLI review it until three consecutive turns agree.
3. **During implementation** Gemini delegates the approved steps one at a time to Claude Code in
   `reviews/phase-<N>-execution/`; Claude Code does each step and reports it. The same exchange carries questions,
   checks of core concepts and implementation details, and confirmations or corrections of the plan's assumptions,
   so work goes on while the owner is away. The owner is pushed only for an approval, an owner-only question, a
   contention the agents cannot resolve, or a finding that changes the phase plan or the spec.
4. **Before the pull request:** after the last phase's `milestone finish`, Gemini, Claude Code and Grok CLI review the
   whole branch (`git diff <base>...HEAD`) in `reviews/pre-pr-review/`; `milestone pr` opens the pull request only
   when that ring has agreed on the current `HEAD`.

No step starts while a gate is open (a critique round running or unresolved, an exchange waiting on a turn, an owner
question); `.agents/hooks/gate-open.sh` refuses edits until it clears
([owner-communication.md](owner-communication.md#gates-no-work-while-one-is-open)).

---

## Stages

| Step | Leads | Produces | Where |
|---|---|---|---|
| Backlog | owner | `Spec: …` issue | GitHub `Backlog` milestone |
| `/milestone start <spec> 0` | Claude Code | milestone, Phase 0 issue, spec branch, first hand-off | GitHub; `$GOV_DIR/specs/<spec>/handoff.md` |
| Spec Kit: specify, clarify, plan, tasks, analyze | Gemini | `spec.md`, `plan.md`, `tasks.md`, design documents | `specs/<spec>/` |
| `docs(spec)` commit, then `/review-critique` (owner starts) | Gemini | `critique.md`, one round per run, each finding `changed`, `kept` or `backlog` | `$GOV_DIR/specs/<spec>/critique.md`, `critique-runs/` |
| `/milestone finish` (Phase 0), `/handoff` | Gemini | Phase 0 issue closed; hand-off passing Phase 1 to Claude Code | `$GOV_DIR/specs/<spec>/handoff.md` |
| `/milestone start <spec> <N>` | Gemini | phase issue (after `critique-verify` passes) | GitHub |
| Phase plan, 3-agent ring | Gemini writes `01-gemini.md`; Claude Code and Grok CLI review | turn files closing on three consecutive `Status: agreed` turns; then the phase's records plan | `$GOV_DIR/specs/<spec>/reviews/phase-<N>-plan/` |
| Owner approves the agreed plan | owner | two `approve <code>` lines in one message, which Gemini presents: the phase plan's, for the phase commit, and the records plan's, queued behind it for the records commit (ADR 0072, ADR 0087). Antigravity's and Claude Code's prompt hooks both write `.agents/approvals/<branch>.json` | Antigravity's chat |
| Implement, verify | Gemini delegates one step at a time; Claude Code does each step and reports it | the phase's changes; AGENTS.md section 5 passes | the repo; turns in `$GOV_DIR/specs/<spec>/reviews/phase-<N>-execution/` |
| `/milestone finish` | Claude Code | tasks ticked, the phase commit and its push; then the records commit (covering `phase-<N>-plan/` and `phase-<N>-execution/`), whose message carries `Capstone-Commit: <sha>`, and its push; phase issue closed. On the last phase (or an `issue/<N>-<slug>` branch) it stops before opening a PR | the spec branch; then `$GOV_DIR` (branch `main`) |
| Last phase: pre-PR branch review | Gemini, Claude Code, Grok CLI | a 3-agent ring over `git diff <base>...HEAD`, each agreed turn carrying a `Reviewed-Head` that matches `HEAD` | `$GOV_DIR/specs/<spec>/reviews/pre-pr-review/` |
| `/milestone pr` | Claude Code | PR after the pre-PR review closes; `/milestone review` answers Greptile; merge on the owner's "merge" | GitHub |

The approved phase plan covers the edits it lists. A change it does not list follows "Changes during a phase".

---

## Which review, when

| Review | Checks | When | Started by | Record |
|---|---|---|---|---|
| Critique (`/review-critique`) | `spec.md`, `plan.md`, `tasks.md`, design documents, the constitution and `standing-rules.md`, blind, by Grok, Gemini and a blind Claude | after every `docs(spec)` commit that is not housekeeping, a mid-spec reconciliation commit included unless the owner marks it housekeeping; before a phase starts or ships changed artifacts | owner | `$GOV_DIR/specs/<spec>/critique.md`, `critique-runs/` |
| Exchange | a concrete plan or change, against the repo | every phase plan (3-agent ring `phase-<N>-plan`); step delegation and reports (2-agent `phase-<N>-execution`); the whole branch before its PR (3-agent ring `pre-pr-review`); a change to a design decision in an agreed phase plan; questions, assumption checks and unexpected issues during implementation; any plan the owner sends for review | the leading agent starts and hands its peers over with moved turns (the owner only when a peer is on standby nowhere known) | `reviews/<topic>/`, under `$GOV_DIR` ([Where things live](#where-things-live)) |
| Consult (`/consult`) | an open design question with two or more defensible options, where a blind outside view matters | at any stage, when such a question comes up; on a phase plan only when it hits a real design choice | owner | `consults/<name>/`, under `$GOV_DIR` ([Where things live](#where-things-live)) |
| Greptile | the spec's pull request, against `.greptile/files.json`'s four baselines (constitution, `AGENTS.md`, ADR 0081, `standing-rules.md`) | after `milestone pr` | GitHub app | the PR body's `## Review findings` |
| None (micro-plan) | | a change within the current phase's files | | the owner's approval |

An open design question that has one defensible answer, or that needs the repo more than a blind view, goes into the
exchange instead of a consult. Phase plans stay in the exchange: the peer checks them against the repo, which a
blind consult cannot.

---

## Changes during a phase

| The change | Path |
|---|---|
| A question, an assumption check or an unexpected issue that changes no decision in the agreed phase plan | the next turn in the phase plan's exchange folder (a moved turn first when Gemini is on standby elsewhere); no owner push |
| Stays within the current phase's files and changes no decision in the agreed phase plan | micro-plan (AGENTS.md section 0.1), owner approves |
| Changes a design decision in the agreed phase plan | the next turn file in that phase plan's exchange folder, plus a moved turn in Gemini's standby folder when Gemini is on standby elsewhere ([agent-exchange.md](agent-exchange.md#starting-an-exchange)); the owner approves the new agreed plan |
| Changes `spec.md`, `plan.md`, `tasks.md` or a design document | `docs(spec)` commit, `/review-critique`, then `finish` (milestone skill, Artifact changes during a phase) |
| A housekeeping change to `spec.md`, `plan.md`, `tasks.md` or a design document | `docs(spec)` commit; the owner records it with `critique-skip <spec-dir> --reason "housekeeping: <what>"`; no new critique round. Ticks in `tasks.md` need neither: `milestone finish` makes them (ADR 0103) |

---

## Findings during a phase

A finding outside the current task:

1. The phase checkpoint or the definition of done cannot pass without it: fold it into the phase, with the owner's
   approval (a micro-plan, or the exchange if it changes a plan decision).
2. Otherwise a new issue. If it blocks the work in progress or the next phase but is its own concern, the owner
   decides by its size ([ADR 0071](../adrs/records/ai-assisted-workflow/0071-owner-decides-issue-branches.md)): its own `issue/<N>-<slug>` branch
   now (`/milestone start issue <N>`), or the current branch (one line in the current hand-off, its own commit, and
   `Closes #<N>` in the current branch's PR). Else the `Backlog` milestone.

---

## Hand-offs

- **Two channels.** Within a live session, the agents pass work only through exchange turn files. Across a session
  boundary, only through the branch's `handoff.md`, kept under the governance root (ADR 0054;
  [Where things live](#where-things-live)).
- **One writer.** The agent that ran the stage writes the hand-off: Gemini at the end of a Phase 0 authoring
  session, Claude Code at the end of an implementation session. The other agent records its open work in its latest
  turn file; the hand-off links to that file and never copies it.
- **When:** the end of a session or `/clear`; before a new spec's first Spec Kit step; `/milestone start issue`
  (parent and issue branch); after a `/milestone finish` when the next phase starts in a new session; context nearly
  full; a stage passing to the other agent (Phase 0 to Phase 1).
- **Not needed:** between turns of a live exchange, or between tasks within one session.

---

## Flowchart

[View in Mermaid Chart](https://mermaid.ai/d/01cc94ee-588f-40d4-939b-ada729c8d708)

```mermaid
flowchart TD
  BL["Backlog: Spec issue (owner)"] --> S0["Claude: /milestone start spec 0<br/>milestone, Phase 0 issue, spec branch"]
  S0 --> HO0["Claude: /handoff, then a new Gemini session"]
  HO0 --> SK["Gemini: Spec Kit<br/>specify, clarify, plan, tasks, analyze"]
  SK --> DC["Gemini: docs(spec) commit"]
  DC --> CR["Owner starts /review-critique<br/>Grok, Gemini, blind Claude"]
  CR --> CG{"every finding<br/>kept or backlog?"}
  CG -- "changed" --> SK
  CG -- "yes" --> F0["Gemini: /milestone finish<br/>closes the Phase 0 issue"]
  F0 --> HG["Gemini: /handoff<br/>Phase 1 passes to Claude"]
  HG --> SN["Gemini: /milestone start spec N<br/>critique-verify, phase issue"]
  SN --> PP["Gemini: phase plan<br/>reviews/phase-N-plan/01-gemini.md<br/>Ring: gemini claude grok"]
  PP --> EX["3-agent ring: Claude and Grok review"]
  EX -- "needs-owner" --> OD["Owner decides"] --> EX
  EX -- "three consecutive agreed" --> OA["Owner approves in Antigravity's chat:<br/>two approve #lt;code#gt; lines"]
  OA --> IM["Gemini delegates one step at a time;<br/>Claude implements and reports it<br/>reviews/phase-N-execution/"]
  IM --> VF["Claude: verify, AGENTS.md section 5"]
  VF --> Q{"anything new?"}
  Q -- "target fails" --> ST["Stop and report, AGENTS.md section 0.2"] --> OD2["Owner: how to proceed"] --> IM
  Q -- "change within the phase's files" --> MP["Micro-plan, owner approves"] --> IM
  Q -- "changes a phase plan decision" --> EX
  Q -- "open design question" --> CS{"two or more defensible options,<br/>blind view matters?"}
  CS -- "yes" --> CO["Owner starts /consult"] --> OD3["Owner decides"] --> IM
  CS -- "no" --> EX
  Q -- "spec, plan, tasks or design document wrong" --> DC2["docs(spec) commit, /review-critique"] --> IM
  Q -- "housekeeping in an artifact" --> HK["docs(spec) commit,<br/>owner runs critique-skip"] --> IM
  Q -- "finding outside the task" --> NI{"checkpoint or done<br/>needs it?"}
  NI -- "yes" --> FO["Fold into the phase, owner approves"] --> IM
  NI -- "no" --> NB["New issue: issue/N branch if it blocks,<br/>else Backlog"] --> IM
  Q -- "nothing" --> FN["Claude: /milestone finish<br/>plan agreed, commit and push here,<br/>records commit and push in the governance repository,<br/>close phase issue"]
  FN --> LP{"last phase?"}
  LP -- "no" --> HO["Claude: /handoff, /clear"] --> SN
  LP -- "yes" --> PRR["Gemini, Claude, Grok: reviews/pre-pr-review/<br/>git diff #lt;base#gt;...HEAD"]
  PRR -- "fix commit moves HEAD" --> PRR
  PRR -- "three agreed, Reviewed-Head = HEAD" --> PR["Claude: /milestone pr opens the PR;<br/>/milestone review answers Greptile"]
  PR --> MG["Merge, only on the owner's merge"]
```

---

## One phase, step by step

[View in Mermaid Chart](https://mermaid.ai/d/b0e6f3d9-640c-47a9-a3df-a1a286113d82)

```mermaid
sequenceDiagram
  actor Owner
  participant Gemini as Gemini (Antigravity)
  participant Claude as Claude Code
  participant Grok as Grok CLI
  participant Review as tools/review
  participant GitHub
  Owner->>Gemini: /milestone start specs/NNN-name N
  Gemini->>Review: critique-verify
  Review-->>Gemini: critique current
  Gemini->>GitHub: create the phase issue (after the owner approves)
  Gemini->>Gemini: write reviews/phase-N-plan/01-gemini.md (Ring: gemini claude grok)
  Gemini->>Claude: moved turn in Claude's standby folder
  Gemini->>Grok: moved turn in Grok's standby folder
  loop until three consecutive agreed, at most 4 turns per agent
    Claude->>Grok: next turn file (To: grok, Cc: gemini)
    Grok->>Gemini: next turn file (To: gemini, Cc: claude)
    Gemini->>Claude: next turn file (To: claude, Cc: grok)
  end
  Gemini->>Gemini: write the records plan (gov: paths of the phase's records)
  Note over Gemini,Grok: Claude and Grok go on standby
  Gemini->>Owner: push: agreed plan ready, with both approval codes
  Owner->>Gemini: two approve #lt;code#gt; lines in Antigravity: the phase plan's, then the records plan's (queued)
  loop each approved step
    Gemini->>Claude: delegation turn in reviews/phase-N-execution (Status: agreed)
    Claude->>Gemini: step report (Status: agreed)
  end
  Claude->>Claude: verify (AGENTS.md section 5)
  Claude->>Review: critique-verify
  Claude->>Owner: both commits' paths and messages, closing comment
  Owner->>Claude: approved
  Note over Owner,Claude: the two approve lines above cover the two commits, one each
  Claude->>GitHub: phase commit and push, on the spec branch
  Claude->>GitHub: records commit (Capstone-Commit: sha) and push, in the governance repository
  Claude->>GitHub: close the phase issue
  alt last phase
    loop until three agreed turns name the current HEAD (Reviewed-Head)
      Gemini->>Claude: pre-pr-review turn on git diff #lt;base#gt;...HEAD
      Claude->>Grok: pre-pr-review turn
      Grok->>Gemini: pre-pr-review turn
    end
    Claude->>GitHub: /milestone pr opens the pull request
    GitHub-->>Claude: Greptile review
    Claude->>Review: pr-check, pr-findings
    Owner->>Claude: merge
    Claude->>GitHub: squash merge
  else more phases
    Claude->>Owner: hand-off written, owner types /clear
  end
```

---

## Where things live

| What | Repository | Path |
|---|---|---|
| Spec artifacts | this repository | `specs/<spec>/spec.md`, `plan.md`, `tasks.md`, design documents |
| Critique | governance root | `$GOV_DIR/specs/<spec>/critique.md`, `critique-runs/` |
| Phase plan and its ring | governance root | `$GOV_DIR/specs/<spec>/reviews/phase-<N>-plan/` |
| Step delegation and reports | governance root | `$GOV_DIR/specs/<spec>/reviews/phase-<N>-execution/` |
| Pre-PR branch review | governance root | `$GOV_DIR/specs/<spec>/reviews/pre-pr-review/`, or `$GOV_DIR/<issue folder>/reviews/pre-pr-review/` |
| Other exchanges | governance root | `$GOV_DIR/specs/<spec>/reviews/<topic>/`, or `$GOV_DIR/<issue folder>/reviews/<topic>/` |
| Consults | governance root | `$GOV_DIR/<spec-dir>/consults/<name>/` |
| Hand-off | governance root | for a spec branch of this repository, `$GOV_DIR/specs/<spec>/handoff.md`; for an issue branch, `$GOV_DIR/<issue folder>/handoff.md` and `resolution.md` |

The governance root, `$GOV_DIR` (the terms: [README.md](README.md#terms)):

- **Where it is:** `.governance/` inside this checkout, which Git ignores here. When the environment variable
  `CAPSTONE_GOVERNANCE_DIR` names another path, the root is that path instead.
- **What it is:** the local checkout of the private `capstone-governance-logs` repository, a Git repository of its
  own with one branch, `main`. Each record sits there at the path it would have in this repository.
- **Commits:** a change that touches both repositories is two commits with two `approve <code>` lines: one here, then
  the records commit there (Stages, `/milestone finish`).
- **Commit map:** `.governance/filter-repo-commit-map.txt` is the map from old to new commit IDs. The history rewrite
  writes it when this repository is published
  ([quickstart, section 5, Step 3](../../specs/015-docs-by-audience/quickstart.md#step-3-preserve-commit-map-in-private-capstone-governance-logs)).

---

## Terms

- **Housekeeping change:** a Spec Kit artifact edit that only fixes links, ticks checkboxes outside `tasks.md`, or
  reconciles minor formatting with no requirement change, cleared by an owner `critique-skip`.
- **Micro-plan:** a small, single-commit plan file under `.agents/plans/<branch>/` approved with `approve <code>`
  without a second-model exchange.
- **Phase plan:** the per-phase implementation plan drafted in `$GOV_DIR/specs/<spec>/reviews/phase-<N>-plan/` and
  agreed through an agent exchange before owner approval.

Workflow terms are defined in [AI-assisted workflow](README.md#terms); shared repository terms are in the
[glossary](../glossary.md).
