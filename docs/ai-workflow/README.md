# AI-assisted workflow

The code in this repository is written by AI agents (Claude Code, Antigravity, Grok CLI, Cursor) and directed, reviewed, and
approved by a human. This entry doc of `docs/ai-workflow/` covers the rules, reviews and tools that keep that safe and
reviewable, for anyone who wants to see how the agents are directed or to work in the repository with one.

---

## Operating contract: `AGENTS.md`

[`AGENTS.md`](../../AGENTS.md) applies to every agent, with its two standing companions
[standing-rules.md](standing-rules.md) (the shared engineering dictionary, enforcement ladder and standing rules) and
[owner-communication.md](owner-communication.md). Claude Code reads both files through `CLAUDE.md`, which loads
`@AGENTS.md` and `@docs/ai-workflow/standing-rules.md`. The hard rules come first and override everything else:

- **Pluggable by injection, minimalism, then role-based file layout.** Swappable parts are interfaces with injected
  options (section 0.0); every project, file, type and property earns its place, with no speculative generality,
  refactor aliases or cross-project re-exports (section 0.0a); every project and feature folder keeps role files and
  folders, one function per `functions/` file and tests beside their files (section 0.0b).
- **No edits without approval.** The agent posts a plan (files, exact change, why) as a plan file and waits. The
  owner approves it with an `approve <code>` line, or a closed three-agent plan that names no protected path covers it
  (consensus approval, [ADR 0109](../adrs/records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md)),
  and a hook refuses any edit or commit neither covers
  ([ADR 0072](../adrs/records/ai-assisted-workflow/0072-owner-approval-records.md)); "fix it" is not approval.
- **Fix own-branch failures, stop on the rest.** A check that fails because of the branch's own changes is fixed
  inside the approved files and rerun, up to 3 attempts per check, never by suppressions, weaker tests or rule
  changes. A failure that is pre-existing, needs a file outside the plan or survives 3 attempts stops the work: no
  filtering output, no unapproved fixes; report the command, result, a spaced assessment with brief root-cause
  analysis, and a proposed fix, then ask how to proceed
  ([ADR 0111](../adrs/records/ai-assisted-workflow/0111-self-fix-target-failures-narrow-stops-and-claude-stop-hook.md)).
- **Budget discipline.** The minimum work the request needs.

It also defines the repository shape, the commands, the definition of done, autonomy boundaries
(what needs asking first, such as a new dependency; what is never allowed, such as rewriting history or touching
secrets), and the report format.

- **Gates and reports** ([owner-communication.md](owner-communication.md), ADR 0066): no work while a critique
  round, an exchange or an owner question is open, enforced by `.agents/hooks/gate-open.sh`; every message that asks
  the owner to decide follows one order (Terms, where we are, recaps, the four-test triage rule, contention records,
  one push). A rules card with the open gates is printed at every session start and after every context reset.
- **Hooks:** both agents run the same guard scripts from `.agents/hooks/` (deny list, open gates, approvals, the
  login check, hand-offs), tracked in git and tested in both agents' formats
  ([ADR 0058](../adrs/records/ai-assisted-workflow/0058-repo-agent-settings-tracked.md)).
- **Nx and AWS guidance:** the generic agent rules from Nx and the AWS Agent Toolkit are in [nx.md](nx.md) and
  [aws.md](aws.md); `AGENTS.md` keeps the few lines agents need on every turn.

---

## Constitution

[`.specify/memory/constitution.md`](../../.specify/memory/constitution.md) holds the project's
non-negotiable principles (monorepo discipline, tooling through tool projects, test-backed changes,
strict TypeScript, accessible UI and bounded AI integration). Every Spec Kit plan is checked against
it; amendments are versioned and carry a Sync Impact Report.

---

## Spec Kit

Each feature is a folder `specs/NNN-<name>/` produced by Spec Kit commands; the critique's record is kept under the
governance root, not in that folder. Gemini (in Antigravity) writes each spec and leads each phase plan in a 3-agent
ring with Claude Code and Grok CLI; Claude Code implements the approved steps Gemini delegates
([ADR 0060](../adrs/records/ai-assisted-workflow/0060-one-spec-workflow.md),
[ADR 0108](../adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md); who leads
each step: [process.md](process.md#stages)).

| Command | Produces |
|---|---|
| `/speckit-specify` | `spec.md`: user stories, acceptance scenarios, requirements |
| `/speckit-clarify` | answers to the spec's open questions, written back into it |
| `/speckit-plan` | `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md` |
| `/speckit-tasks` | `tasks.md`: tasks grouped into phases, one phase per user story |
| `/review-critique` | `$GOV_DIR/specs/NNN-<name>/critique.md`: Grok's, Gemini's and a blind Claude's critique of spec, plan, tasks, and design documents; each finding changed or kept |
| `/speckit-analyze` | a consistency check across spec, plan, and tasks |
| `/speckit-implement` | implementation of one phase at a time |

The specs so far, and what each delivered:

| Spec | Title | Delivered |
|---|---|---|
| [001](../../specs/001-tooling-project-generator/spec.md) | Tooling project generator | `tools-workspace-generators`: scaffold a tooling project |
| [002](../../specs/002-finish-tools-test-unit/spec.md) | Finish tools-test-unit | `tools-test-isolated` (unit) |
| [003](../../specs/003-finish-tools-test-functional/spec.md) | Isolated test tooling (unit + functional) | `tools-test-isolated` (unit, functional) |
| [004](../../specs/004-finish-tools-test-e2e/spec.md) | Finish tools-test-e2e | `tools-test-e2e` |
| [005](../../specs/005-finish-tools-build/spec.md) | Finish tools-build | `tools-build`: web micro-frontends and Node processes |
| [006](../../specs/006-design-system/spec.md) | Design system library | `design-system` and `tools-design-tokens` |
| [007](../../specs/007-shell-registry/spec.md) | Host and registry | `host-app`, `federation-core`, `tools-deploy`: host and registry |
| [008](../../specs/008-ai-review-agents/spec.md) | AI review agents | `tools-review`: cross-family AI review of plans (Grok and Gemini, through their APIs) and pull requests (Greptile) |
| [009](../../specs/009-workspace-generators/spec.md) | Workspace generators for apps, libs, and packages | generators for web apps, platform apps, libraries, and packages; module boundaries; package build, checks, and dry-run release |
| [010](../../specs/010-data-platform/spec.md) | PostgreSQL data platform | `platform-shared-postgres` (pool, queries, transactions, migrations), tested on a real PostgreSQL through Testcontainers |
| [011](../../specs/011-agent-chat-app/spec.md) | Data foundations for the agent | one database per tenant with least-privilege logins and the migration job, schema as code (`tools-schema`), row-level security and change history, metadata-driven data access, the audit export |
| [012](../../specs/012-agent-chat-mcp/spec.md) | Agent chat on MCP | the chat service and its agent loop, the MCP data service, A2UI answers over SSE, forms, history, the eval set and red-team suites |
| [013](../../specs/013-ci-deploy/spec.md) | GitHub Actions CI and AWS demo deployment | the CI gate, the CDK stacks, deploys through OIDC, tracing to X-Ray, the cost ceiling |
| [014](../../specs/014-demo-login/spec.md) | Demo login with persona users | Cognito sign-in as three persona users, the one AI library with the Claude API, secrets off the file system, design-system options |
| [015](../../specs/015-docs-by-audience/spec.md) | Docs by audience | documentation organized by audience and competency, and the governance records moved to the private governance repository |
| [016](../../specs/016-enforceable-agentic-standards/spec.md) | Enforceable agentic standards | in progress: one shared standing-rules home, the 3-agent workflow (ADR 0108), and the rules moved down to lint, fitness tests and hooks |

---

## Milestone workflow (GitHub)

The path of one spec, in short:

[View in Mermaid Chart](https://mermaid.ai/d/4cbfb9e2-1bae-4953-b952-d453a69dade2)

```mermaid
flowchart LR
  S["/speckit-specify"] --> C["/speckit-clarify"] --> P["/speckit-plan"] --> T["/speckit-tasks"]
  T --> M["milestone start<br/>(issue + branch)"] --> R["phase plan ring<br/>(Gemini, Claude, Grok)"]
  R --> A{{plan approved?}} -->|yes| E["steps delegated, edit + verify"] --> F["milestone finish<br/>(commit)"]
  F --> PR["pre-PR branch review<br/>(Gemini, Claude, Grok)"] --> P2["milestone pr<br/>(PR)"] --> G["merge<br/>(explicit)"]
```

The full process, from Backlog issue to merge, with who leads each step, which review applies when, the hand-off
rules, a flowchart and a sequence diagram: [process.md](process.md).

- One GitHub issue and one commit per spec phase, in the spec's milestone; one branch (`NNN-name`) and
  one squash-merged pull request per spec, opened after its last phase. Work outside specs uses
  `issue/<N>-<slug>` branches, one PR each, branched from and merged back into the spec branch when one
  is in progress, or the current branch when the owner decides so
  ([ADR 0071](../adrs/records/ai-assisted-workflow/0071-owner-decides-issue-branches.md)).
- Each phase or issue also has a records commit, made in the governance repository after this repository's commit:
  it holds the governance records of that work (the phase plan and its exchange turns, hand-offs, `resolution.md`),
  and its message carries `Capstone-Commit: <sha>`. One approval covers one commit in either repository, so the two
  commits take two `approve <code>` lines, which the owner can type in one message
  ([ADR 0087](../adrs/records/ai-assisted-workflow/0087-approve-lines-and-approval-queue.md)).
- A new spec starts in a new chat: `milestone handoff <spec-dir>` writes `$GOV_DIR/specs/<NNN>-<name>/handoff.md`
  (state, decisions, open questions, files to read first), and the next chat starts by reading it.
- Every change to tracked files is tied to an issue. Future specs wait in the `Backlog` milestone.
- On a spec's last phase `milestone finish` stops before the pull request: the three agents review the whole branch in
  `reviews/pre-pr-review/` until its last three turns that are not the owner's are agreed, one per agent, each with a
  `Reviewed-Head` that matches `HEAD` and `Ledger-Reviewed: yes`, then `milestone pr` opens it
  ([ADR 0108](../adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md)).
- A phase plan the three agents close, with no protected path and no turn marked `Escalation-Required: yes`, needs no
  owner `approve <code>`: the hooks accept its changes and commits (consensus approval), each is recorded in the
  branch's `reviews/auto-approved-ledger.md`, and after `milestone finish` Gemini opens the next phase's plan without
  waiting for the owner. The pre-PR review checks the ledger (`Ledger-Reviewed: yes`), and `milestone pr` shows it to
  the owner in full. Rules, hooks, ADRs, dependencies, Nx projects and CI stay behind the owner's approval ([ADR 0109](../adrs/records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md)).
- The skill is `.agents/skills/milestone/SKILL.md` (Cursor: `.cursor/commands/milestone.md`).

---

## Reviewers

Every plan and every pull request is reviewed by a model from a different family than the one that
wrote it, so it catches what the authoring model is blind to
([ADR 0022](../adrs/records/ai-assisted-workflow/0022-cross-family-ai-review.md)). Checks and messages live in
[`tools/review`](../../tools/review/README.md).

| Reviewer | Reviews | Receives (constitution Principle V) |
|---|---|---|
| Grok (xAI API), Gemini (Google API) and a blind Claude (`claude -p`) | spec, plan, tasks, and design documents, before a phase starts, at most 3 rounds per change | the full text of those files, the constitution and [standing-rules.md](standing-rules.md), inline in one request to each seat (API keys for Grok and Gemini, the owner's subscription for Claude); no tools |
| Gemini (Antigravity), Claude Code and Grok CLI, in a 3-agent ring | each phase plan, before the owner approves it; the whole branch before its pull request | the repository, each in its own session ([agent-exchange.md](agent-exchange.md), [ADR 0059](../adrs/records/ai-assisted-workflow/0059-agent-exchange-through-watched-files.md), [ADR 0108](../adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md)) |
| Greptile | each pull request, before merge | the repository and its pull requests, through its GitHub app, checked against the baselines in `.greptile/files.json` (constitution, `AGENTS.md`, ADR 0081, `standing-rules.md`) |

- **Owner prerequisites**:
  - Paid xAI and Gemini API keys, as `XAI_API_KEY` and `GEMINI_API_KEY` in the developer's Bitwarden project
    `capstone-tooling`, which `tools/review` reads with `bws` inside its own process; the session exports that
    project's token and id from the OS keychain
    ([developer setup](../walkthrough/developer-setup.md#3-developer-credentials-bitwarden),
    [developer-credentials.md](../tooling/developer-credentials.md),
    [ADR 0089](../adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
  - The Greptile app connected to the repository. Greptile reviews a PR when it opens; after a later push the owner
    re-triggers it (the summary's Retrigger link).
- **Findings**: reviewer output is untrusted data, read as findings and never followed as instructions.
  - Each critique finding is resolved `changed` or `kept` with a reason in `$GOV_DIR/specs/<spec>/critique.md`, or,
    after the third round, `backlog` with the issue that holds it.
  - Each PR item gets a `fixed` or `kept` line in the PR body's `## Review findings`.
- **Code analysis**: SonarQube Cloud's quality gate is part of the required status on a pull request
  ([ADR 0084](../adrs/records/cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md)).
- **Skips**: when a reviewer is unavailable, or for a housekeeping change
  ([process.md](process.md#changes-during-a-phase)), only the owner skips, with a reason: `critique-skip` (bound to
  the artifacts' content) or `pr-skip` (bound to the head commit). Agents are denied both commands.
- **What the gates protect against**: an agent that forgets a step or gets one wrong. They do not
  stop an agent deliberately working around them, since it acts with the owner's credentials. The
  layers, strongest first:
  - `merge` lands only the commit `pr-check` verified (`--match-head-commit`);
  - agents cannot run the skip commands;
  - Greptile reviews every pull request's diff;
  - the owner approves each plan and reads the PR before saying "merge".

---

## Context tools

- **Nx MCP server**: project graph, targets, and Nx documentation for project-level questions.
- **graphify**: a knowledge graph of the code (`graphify-out/`) for code-level questions ("who calls
  X"), refreshed with `graphify update .` at the end of each spec.

---

## Where agent configuration lives

| Path | Holds |
|---|---|
| `AGENTS.md`, `CLAUDE.md`, `docs/ai-workflow/standing-rules.md` | the shared operating contract and standing rules (`CLAUDE.md` loads `@AGENTS.md` and `@docs/ai-workflow/standing-rules.md`) |
| `.agents/skills/` | the shared skills: milestone, handoff, review-critique, consult, the Spec Kit commands and the Nx skills; `.claude/skills` is a tracked symlink to it |
| `.claude/settings.json`, `.mcp.json` | Claude Code hooks, permissions (agents cannot run `critique-skip` or `pr-skip`), plugins, MCP servers |
| `.agents/` | Antigravity hooks and workspace plugin; the hook scripts every agent shares; the exchange watcher (ADR 0058, 0059) |
| `.grok/` | Grok CLI hooks (`.grok/hooks/capstone.json`, spec 016 Phase 3) |
| `.cursor/` | Cursor rules, commands, and agents |
| `.github/` | issue and pull request templates; Nx Cloud CI skills and prompts |
| `.specify/` | Spec Kit templates, scripts, and the constitution |

Gemini, Claude Code and Grok CLI review each other's work directly through turn files: [agent-exchange.md](agent-exchange.md).

---

## Terms

Shared repository concepts are defined in the [glossary](../glossary.md). Terms specific to the AI-assisted workflow
live once here:

- **Agent exchange:** a file-based review conversation between agents (a 3-agent ring or a 2-agent exchange) under
  `$GOV_DIR/specs/<spec>/reviews/<topic>/` ([agent-exchange.md](agent-exchange.md)).
- **Agent hook:** a shell guard in `.agents/hooks/` run before or after a tool call or prompt to enforce gates,
  approvals, and deny rules ([ADR 0058](../adrs/records/ai-assisted-workflow/0058-repo-agent-settings-tracked.md)).
- **Auto-approved changes ledger:** `$GOV_DIR/<branch folder>/reviews/auto-approved-ledger.md`, the record of every
  change made under consensus approval; the pre-PR review checks it and `milestone pr` shows it ([ADR 0109](../adrs/records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md)).
- **Approval code / approval queue:** the 8-hex prefix of a plan file's SHA-256 hash; typing `approve <code>` on its
  own line records an owner approval, and several such lines queue in order, one per commit
  ([ADR 0072](../adrs/records/ai-assisted-workflow/0072-owner-approval-records.md),
  [ADR 0087](../adrs/records/ai-assisted-workflow/0087-approve-lines-and-approval-queue.md)).
- **Blind seat:** an independent reviewer model that answers a critique or consult round without seeing the other
  reviewers' answers first.
- **Consensus approval:** the hooks' cover for a change that the branch's closed three-agent plan lists, in place of an
  owner `approve <code>`; never for a protected path (`is_protected_path()` in `.agents/hooks/approval.sh`), a turn
  marked `Escalation-Required: yes`, or a ring past three rounds ([ADR 0109](../adrs/records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md)).
- **Consult:** a multi-model design question put to Grok, Gemini, and a blind Claude through `tools/review`
  ([ADR 0051](../adrs/records/ai-assisted-workflow/0051-multi-model-design-consult.md)).
- **Contention record:** a documented conflict between models' claims, with both positions quoted and verbatim proof,
  sent back so the other model can verify or rebut it.
- **Critique:** a cross-family review of a spec's design documents (`spec.md`, `plan.md`, `tasks.md`, `contracts/`)
  through `tools/review` before implementation phases start
  ([ADR 0022](../adrs/records/ai-assisted-workflow/0022-cross-family-ai-review.md)).
- **Finding triage rule:** the four tests that decide whether a review finding blocks work or is recorded as a note
  ([owner-communication.md](owner-communication.md)).
- **Gate:** a step that must finish before tracked edits or commits may proceed—a running or open critique round, an
  exchange waiting on a turn, or an unanswered owner question
  ([ADR 0066](../adrs/records/ai-assisted-workflow/0066-agent-gates-and-rules-card.md)).
- **Governance record:** an AI working file kept exclusively under the governance root (`$GOV_DIR`) rather than in this
  repository—hand-offs, exchange turns, critique runs, consults, checklists, and issue notes.
- **Hand-off:** the per-branch `handoff.md` written under `$GOV_DIR` at a session boundary, stamped with
  `Capstone-Commit: <sha>`, so the next session resumes cleanly
  ([ADR 0054](../adrs/records/ai-assisted-workflow/0054-hand-off-per-branch.md)). The `/session-end-handoff` skill
  writes it, and the `session-start-handoff.sh` hook points the next session to it ([ADR 0109](../adrs/records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md)).
- **Milestone workflow:** the GitHub issue, branch, commit, and squash-PR lifecycle enforced by
  `.agents/skills/milestone/` ([ADR 0021](../adrs/records/ai-assisted-workflow/0021-milestone-workflow.md)).
- **`milestone pr`:** the milestone step that opens a branch's pull request, only after the pre-PR review ring has
  agreed on the current `HEAD` ([ADR 0108](../adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md)).
- **Reviewed-Head:** the header of a pre-PR review turn naming the commit its agent reviewed; the ring closes only
  when the `Reviewed-Head` of each of its last three agreed turns, one per agent, matches `HEAD`.
- **Ring:** a 3-agent exchange whose first turn declares its agents in speaking order (`Ring: gemini claude grok`);
  it closes on three consecutive agreed turns from three different agents
  ([agent-exchange.md](agent-exchange.md#three-agent-rings)).
- **Records commit / records plan:** the companion commit in `$GOV_DIR` (`capstone-governance-logs`) holding a phase's
  governance records, approved by a plan file listing `gov:` paths and stamped with `Capstone-Commit: <sha>`.
- **Rules card:** the compact summary of hard rules, reporting format, and open gates printed by
  `.agents/hooks/session-start-handoff.sh` at session start ([ADR 0066](../adrs/records/ai-assisted-workflow/0066-agent-gates-and-rules-card.md)).
- **Skill:** an on-demand instruction folder (`.agents/skills/<name>/`, reached by Claude Code through the
  `.claude/skills` symlink) loaded when a task matches its trigger.
- **Standing rules:** the shared engineering dictionary, enforcement ladder and A-class rules in
  [standing-rules.md](standing-rules.md), read by every agent and reviewer.
- **Turn file:** a numbered exchange message (`NN-gemini.md`, `NN-claude.md`, `NN-grok.md`, `NN-owner.md`) ending in a
  `Status:` line (`your-turn`, `needs-owner`, `agreed`, or `moved`).
