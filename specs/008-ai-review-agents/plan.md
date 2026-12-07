# Implementation Plan: AI review agents

**Branch**: `008-ai-review-agents` (one branch and one PR per spec; authoring was `issue/35-spec-008-authoring`) | **Date**: 2026-10-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/008-ai-review-agents/spec.md`

## Summary

Add two review steps from other model families to the milestone workflow. Before a spec's first
implementation phase, the owner runs `/review-critique`, which has the repository's `review` tool
run the `grok` CLI with the full text of the spec, plan, tasks, and constitution embedded in the
prompt, and records the result as a round in a critique record next to the spec. `milestone start`
refuses every phase without a complete, current record, checked on the spec branch the phase
implements, and `milestone finish` refuses to commit artifact content no round reviewed. On
the PR side, Greptile's summary and inline comments are answered in the PR body by a new `milestone
review` step, and `milestone merge` refuses to merge until Greptile's summary covers the PR's head
commit and every item is answered, then merges only that commit. The checks live in a new tested
tool, `tools/review` (FR-017); the skills only call it. The constitution's Principle V names both
reviewers and what they receive; `AGENTS.md`, the skills (Claude Code and Cursor), and
`docs/ai-workflow/README.md` describe the pipeline. Research: [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript (strict, ESM) run directly by Node, as the other tool projects do
(`bin/*.js` importing `src/cli.ts`); Markdown (skills, docs, constitution) and JSON (Claude Code
settings)

**Primary Dependencies**: none at runtime: Node standard library; `git`, `gh`, and `grok` as child
processes. Dev: `tools-lint`, `tools-test-isolated` (workspace, added by the generator). External:
Grok Build CLI (`grok` 1.0.62 on the owner's machine, signed in), Greptile GitHub app (already
connected), `gh` CLI. The Grok Claude Code plugin is not used by the repository.

**Storage**: files in the repository: `specs/<NNN>-<name>/critique.md` per spec; PR review answers
and skips in the PR body (becomes the squash commit message on `main`)

**Testing**: unit tests for every `review` command's checks and messages
([contracts/review-cli.md](./contracts/review-cli.md)), with `git`, `gh`, and `grok` replaced by
fakes; tests assert our rules, not `grok` or GitHub internals. The workflow is validated end to end
by running [quickstart.md](./quickstart.md) on spec 008 itself (FR-014). Definition of done:
`pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache`

**Target Platform**: Claude Code on the owner's machine (WSL2 Linux) with `grok` and `bubblewrap`;
GitHub (`jbarker4682/capstone`) with the Greptile app; Cursor follows the same steps and calls the
same tool

**Project Type**: one new tool project (`tools/review`, `tools-review`, `type:tool`) plus agent
workflow configuration and documentation in an Nx monorepo

**Performance Goals**: owner hands-on time for a critique and its record under 10 minutes per spec
(SC-004); a Grok run itself takes about 10 minutes and runs in the background

**Constraints**: `grok` runs with `--prompt-file`, `--json-schema`, `--cwd <temporary folder>`,
`--sandbox read-only`, `--permission-mode plan`, `--disable-web-search`, `--tools todo_write --disallowed-tools search_tool,use_tool`, and an environment of only
`PATH`, `HOME`, `GROK_HOME`, `USER`, `LANG`, `TERM`, `TMPDIR`, `SHELL`, with `HOME` an empty
temporary home and `GROK_HOME` the owner's `~/.grok` (research R1); the folder holds only the
three artifacts and the constitution; Grok's sandbox needs `bubblewrap` on Linux; Greptile posts
comments, not a GitHub review or status check, and reviews only once a PR is open; agents install
nothing (FR-013); reviewer output is untrusted (FR-015); the gates assume a careless, not a
deliberately evasive, agent (research R9)

**Scale/Scope**: one critique per spec (plus re-critiques after artifact changes), one Greptile
review per PR head commit; single owner, no collaborators yet

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Monorepo Discipline | One new project, `tools/review`, independently lintable, typecheckable, and testable; no Nx plugin; no deep imports | Pass |
| II. Tooling Through Tool Projects | The new capability is a tool project with a bin, created with the workspace generator; consumers (skills) call the bin, not its source; no runtime dependency, dev dependencies only on `tools-lint` and `tools-test-isolated`; nothing reaches application runtime output; root `package.json` untouched; unit test reports under `dist/reports/tools/review/unit/` via `tools-test-isolated` | Pass |
| III. Test-Backed Changes | Every check that decides whether a step proceeds is code with unit tests (FR-017); the remaining skill prose only sequences commands | Pass |
| IV. Strict, Minimal TypeScript | Strict, ESM, named exports, no `any`; `grok` and `gh` output parsed from `unknown` with narrowing | Pass |
| V. Bounded AI Integration | Repository contents go to xAI and Greptile, which the current wording allows only "unless the feature requires it": this feature requires it (spec 008's own critique rounds ran under that clause). FR-012 amends Principle V in Phase 1, before the tool sends anything: Grok receives only the three artifacts and the constitution, in a temporary folder, with a minimal environment. Reviewer output is untrusted data, parsed and stored, never followed (FR-015) | Pass, with amendment (R6) |
| Tech & Dependency Constraints | No new external dependency; the generator's `pnpm install` links the new project (approved with this plan); `.claude/settings.json` gains only `deny` rules for the two skip commands, through an approved plan. Secrets rule: Grok gets no environment beyond the named variables and an empty temporary `HOME`; its own process reads its sign-in from `GROK_HOME` (`~/.grok`), while the model has no file or command tools (`--tools todo_write --disallowed-tools search_tool,use_tool`), so it receives only the prompt with the four files (T003 (b), (b2)); without `bubblewrap` the sandbox refuses to start | Pass once T003 holds; T003 failing stops Phase 1 |
| Development Workflow | Review steps add to restate → plan → approval → edit → verify → report; they replace no gate | Pass |
| Governance | Constitution amendment via `/speckit-constitution` with owner approval and a Sync Impact Report, 1.6.0 → 1.7.0 | Pass |

**Post-design re-check (after Phase 1)**: unchanged by the contracts; the only code is the `review`
tool, covered by Principles I–IV above.

**Re-check after critique rounds 1–4** (`specs/008-ai-review-agents/critique.md`): rounds 1–3 tightened the
Principle V and secrets rows around the Grok plugin (working-copy reads, the delegate write path,
the inherited environment) and moved the checks into the tested `review` tool (Principle III
waiver removed). Round 4 showed the plugin cannot guarantee what reaches Grok or keep secrets out;
the tool now runs `grok` directly with only four files and a named environment, so the plugin's
Complexity Tracking rows (delegate write path, environment waiver) are gone and the secrets row is
Pass once T003 confirms the sandbox (research R1, R6). Round 5: the secrets row is conditional on
T003's `HOME` check (R5-C4); spec 008's plugin-made rounds gate only Phases 1–3 (FR-014 bootstrap
exception, R5-C2).

## Project Structure

### Documentation (this feature)

```text
specs/008-ai-review-agents/
├── spec.md
├── handoff.md
├── plan.md              # this file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── review-cli.md
│   ├── milestone-commands.md
│   └── critique-record.md
├── checklists/requirements.md
├── critique.md          # critique record (FR-014): complete before each phase (spec 008 Phases 1–3 ran on the bootstrap exception)
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
tools/review/                      # new: tools-review, type:tool (create-tooling-project)
├── package.json                   # bin review; scripts lint, typecheck, typecheck-unit, unit
├── bin/review.js                  # imports src/cli.ts
├── src/
│   ├── cli.ts                     # argument parsing, exit codes
│   ├── exec.ts                    # git / gh / grok runner (injected; faked in tests)
│   ├── critique.ts                # run, verify, skip
│   ├── prompt.ts                  # plan-critique prompt and output schema
│   ├── record.ts                  # critique.md read/write
│   ├── pr.ts                      # pr-check, pr-findings, pr-skip
│   └── *.unit.ts
├── eslint.config.ts, tsconfig.json, tsconfig.unit.json, vitest.config.ts
└── README.md
.claude/
├── settings.json                  # + deny rules for the two skip commands
└── skills/
    ├── review-critique/SKILL.md   # new, owner-invoked
    └── milestone/SKILL.md         # + critique, review; start, finish, merge call the tool
.cursor/commands/milestone.md      # same steps, same tool
.specify/memory/constitution.md    # Principle V names the reviewers; 1.7.0 (Phase 1)
AGENTS.md                          # §1 lists tools/review; §4 milestone workflow: critique, review
docs/ai-workflow/README.md         # pipeline diagram, reviewers, owner prerequisites, threat model
```

**Structure Decision**: one tool project, `tools/review`, created with
`tools-workspace-generators:create-tooling-project`; the rest of the feature lives in agent
configuration, skills, the operating contract, the AI workflow docs, and the constitution. Each
spec gains a `critique.md`.

## Complexity Tracking

None.
