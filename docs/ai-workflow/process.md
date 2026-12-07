# Spec workflow: who plans, who reviews, how work passes on

How a spec goes from a Backlog issue to a merged pull request: the stages, which agent leads each, what each step
produces and where, which review applies when, and how work passes between agents and sessions. It is for anyone who
directs the agents, or who wants to follow how a change is planned, reviewed and committed.

Decisions:

- [ADR 0060](../adrs/records/ai-assisted-workflow/0060-one-spec-workflow.md): this workflow.
- [ADR 0066](../adrs/records/ai-assisted-workflow/0066-agent-gates-and-rules-card.md): how the agents wait at gates
  and report to the owner ([owner-communication.md](owner-communication.md)).

The operating contract that applies at every step is [AGENTS.md](../../AGENTS.md); the commands are in
`.claude/skills/` (milestone, handoff, review-critique, consult).

---

## How the agents work together

The owner's model (2026-11-12, ADR 0066):

1. **Phase 0:** Gemini writes the spec and runs the first critique rounds on the spec documents.
2. **Each later phase:** Claude Code writes the phase plan, and the two agents review it in the exchange until they
   agree.
3. **During implementation** the exchange carries the agents' questions, checks of core concepts and implementation
   details, and confirmations or corrections of the phase plan's assumptions and of unexpected issues, so work goes
   on while the owner is away. The owner is pushed only for an approval, an owner-only question, a contention the
   agents cannot resolve, or a finding that changes the phase plan or the spec.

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
| `/milestone start <spec> <N>` | Claude Code | phase issue (after `critique-verify` passes) | GitHub |
| Phase plan, exchange | Claude Code writes, Gemini reviews | turn files ending `Status: agreed`; then the phase's records plan | `$GOV_DIR/specs/<spec>/reviews/phase-<N>-plan/` |
| Owner approves the agreed plan | owner | two `approve <code>` lines in one message: the phase plan's, for the phase commit, and the records plan's, queued behind it for the records commit (ADR 0072, ADR 0087) | Claude Code's chat |
| Implement, verify | Claude Code; Gemini answers questions through the exchange | the phase's changes; AGENTS.md section 5 passes | the repo |
| `/milestone finish` | Claude Code | tasks ticked, the phase commit and its push; then the records commit, whose message carries `Capstone-Commit: <sha>`, and its push; phase issue closed | the spec branch; then `$GOV_DIR` (branch `main`) |
| Last phase: pull request | Claude Code | PR; `/milestone review` answers Greptile; merge on the owner's "merge" | GitHub |

The approved phase plan covers the edits it lists. A change it does not list follows "Changes during a phase".

---

## Which review, when

| Review | Checks | When | Started by | Record |
|---|---|---|---|---|
| Critique (`/review-critique`) | `spec.md`, `plan.md`, `tasks.md`, design documents and the constitution, blind, by Grok, Gemini and a blind Claude | after every `docs(spec)` commit that is not housekeeping, a mid-spec reconciliation commit included unless the owner marks it housekeeping; before a phase starts or ships changed artifacts | owner | `$GOV_DIR/specs/<spec>/critique.md`, `critique-runs/` |
| Exchange | a concrete plan or change, against the repo | every phase plan; a change to a design decision in an agreed phase plan; questions, assumption checks and unexpected issues during implementation; any plan the owner sends for review | Claude Code starts and hands Gemini over with a moved turn (the owner only when Gemini is on standby nowhere known) | `reviews/<topic>/`, under `$GOV_DIR` ([Where things live](#where-things-live)) |
| Consult (`/consult`) | an open design question with two or more defensible options, where a blind outside view matters | at any stage, when such a question comes up; on a phase plan only when it hits a real design choice | owner | `consults/<name>/`, under `$GOV_DIR` ([Where things live](#where-things-live)) |
| Greptile | the spec's pull request | after the last phase's `finish` | GitHub app | the PR body's `## Review findings` |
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
  HG --> SN["Claude: /milestone start spec N<br/>critique-verify, phase issue"]
  SN --> PP["Claude: phase plan<br/>reviews/phase-N-plan/01-claude.md<br/>under the governance root"]
  PP --> EX["Exchange: Gemini reviews"]
  EX -- "needs-owner" --> OD["Owner decides"] --> EX
  EX -- "agreed" --> OA["Owner approves the agreed plan and the records plan:<br/>two approve #lt;code#gt; lines"]
  OA --> IM["Claude implements task by task"]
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
  LP -- "yes" --> PR["PR opened; /milestone review<br/>answers Greptile"]
  PR --> MG["Merge, only on the owner's merge"]
```

---

## One phase, step by step

[View in Mermaid Chart](https://mermaid.ai/d/b0e6f3d9-640c-47a9-a3df-a1a286113d82)

```mermaid
sequenceDiagram
  actor Owner
  participant Claude as Claude Code
  participant Gemini as Gemini (Antigravity)
  participant Review as tools/review
  participant GitHub
  Owner->>Claude: /milestone start specs/NNN-name N
  Claude->>Review: critique-verify
  Review-->>Claude: critique current
  Claude->>Owner: issue plan
  Owner->>Claude: approved
  Claude->>GitHub: create the phase issue
  Claude->>Claude: write reviews/phase-N-plan/01-claude.md under the governance root, start the watcher
  Claude->>Gemini: moved turn in Gemini's standby folder (Next: reviews/phase-N-plan)
  loop until agreed or needs-owner, at most 8 turn files
    Gemini->>Claude: next turn file (the watcher wakes Claude)
    Claude->>Gemini: next turn file (the watcher wakes Gemini)
  end
  Claude->>Claude: write the records plan (gov: paths of the phase's records)
  Note over Claude,Gemini: both go on standby in reviews/phase-N-plan
  Claude->>Owner: push: agreed plan ready, with both approval codes
  Owner->>Claude: two approve #lt;code#gt; lines: the phase plan's, then the records plan's (queued)
  Claude->>Claude: implement the tasks, verify (AGENTS.md section 5)
  Claude->>Review: critique-verify
  Claude->>Owner: both commits' paths and messages, closing comment
  Owner->>Claude: approved
  Note over Owner,Claude: the two approve lines above cover the two commits, one each
  Claude->>GitHub: phase commit and push, on the spec branch
  Claude->>GitHub: records commit (Capstone-Commit: sha) and push, in the governance repository
  Claude->>GitHub: close the phase issue
  alt last phase
    Claude->>GitHub: open the pull request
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
| Phase plan and its exchange | governance root | `$GOV_DIR/specs/<spec>/reviews/phase-<N>-plan/` |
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
