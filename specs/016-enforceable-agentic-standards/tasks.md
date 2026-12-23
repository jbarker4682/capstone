# Tasks: Enforceable Agentic Standards (Spec 016)

**Input**: Design documents from `specs/016-enforceable-agentic-standards/` ([spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [quickstart.md](quickstart.md), [contracts/standing-rules-home.md](contracts/standing-rules-home.md), [contracts/enforcement-matrix.md](contracts/enforcement-matrix.md), [contracts/exchange-ring.md](contracts/exchange-ring.md)).  
**Prerequisites**: Complete, current `critique.md` under `$GOV_DIR/specs/016-enforceable-agentic-standards/critique.md` (`critique-verify` exit `0`) before starting Phase 1 (`AGENTS.md` §4).

---

## Format: `[ID] [P?] [Story] Description`

- **`[P]`**: Can run in parallel with sibling `[P]` tasks in the same phase (distinct files, no ordering dependency).
- **`[US#]`**: Maps each task to its User Story in [spec.md](spec.md) (`US1`–`US4`).
- Every file path names its owning workspace project or root directory.

---

## Phase 1: Foundational Governance & ADR Amendments (Priority: P1 — Blocking Prerequisite)

**Purpose**: Execute the formal Constitution amendment and the ADR 0107 / ADR 0108 amendment records separately from code and loader edits so downstream phases build on ratified governance (`FR-004`–`FR-006`, `K8`, `K13`, `K16`, `Q1`, `Q2`).

**Independent Verification**: `pnpm nx:local run tools-lint:unit --skip-nx-cache --output-style=stream` (`validateAdrTopics` passes with `0` errors) and `pnpm nx:local run tools-lint:check-links --skip-nx-cache --output-style=stream -- docs/adrs AGENTS.md` pass cleanly.

- [x] T001 [US1] Amend `.specify/memory/constitution.md` (v2.10.0 -> v2.11.0, including Sync Impact Report at top) via the `/speckit-constitution` procedure to resolve `K13`, `K16`, and `Q1`: update legacy `libs/ollama` wording (`:24-25,89`) to `platform-shared-service-providers` / current provider architecture, add the owner-approved per-property multi-line JSDoc + `@example` carve-out to Principle IV (`:83`), add `docs/ai-workflow/standing-rules.md` to Principle V's `critique-run` bundle inputs and closing boundary sentence (`:99-110`), and update Development Workflow & Quality Gates (`:188`) to include `schema-sync` and `pnpm nx:local` / `pnpm nx:ci` (`contracts/standing-rules-home.md` §1, §3).
- [x] T002 [P] [US1] Create `docs/adrs/records/workspace-and-boundaries/0107-react-component-and-icon-filenames.md`, amending `0050-file-names-follow-primary-export.md` without rewriting it (`docs/adrs/README.md:16-23`), per owner decision `Q2` (`K8`): React component modules use `PascalCase.tsx`, icon modules use `<Name>Icon.tsx` (one icon per file), and all other source modules use `kebab-case.ts`. Set `0050`'s `- Status:` line to `Accepted; amended by [0107](0107-react-component-and-icon-filenames.md)`, update `docs/adrs/workspace-and-boundaries-000.md`, and in `docs/adrs/README.md` raise the `Workspace and Boundaries` count `12 -> 13` and add chronological row `0107` (`contracts/standing-rules-home.md` §1).
- [x] T002a [US1, US2] Create `docs/adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md`, amending `0021`, `0059`, `0060`, and `0066` (their `- Status:` lines gain `amended by [0108](...)`; `0058` and `0061` stay unchanged). It records:
  - Gemini authors Phase 0 and leads every phase plan in `reviews/phase-<N>-plan/` (`Ring: gemini claude grok`).
  - Owner approval resets the turn count. Gemini delegates the approved steps to Claude Code in the 2-agent `reviews/phase-<N>-execution/` folder, whose happy-path pairs do not count toward the cap.
  - Claude Code implements the steps and runs `milestone finish`, which stops before the PR on a last phase or `issue/<N>-<slug>` branch.
  - Gemini and Grok CLI review the whole branch in `reviews/pre-pr-review/`, with `Reviewed-Head` stamps matching `HEAD`. Then `milestone pr` opens the PR, guarded by `gate-open.sh`.

  Update `docs/adrs/ai-assisted-workflow-000.md`, and in `docs/adrs/README.md` raise the `AI-Assisted Workflow` count `21 -> 22` and add chronological row `0108` (`contracts/exchange-ring.md` §1.3, §2.3).

**Checkpoint**: Constitution v2.11.0 and ADR 0107 / ADR 0108 are committed and verified; shared rules home and consumer loaders can now reference the ratified texts.

---

## Phase 2: User Story 1 — Single Shared Read-Write Rules Home, Doc Reconciliation & Skills Unification (Priority: P1) 🎯 MVP

**Goal**: Create `docs/ai-workflow/standing-rules.md`, reconcile all remaining doc conflicts across `AGENTS.md`, `docs/ai-workflow/*.md`, and workflow skills (`K1`–`K7`, `K9`, `K11`–`K12`, `K14`–`K18`), unify `.agents/skills/`, and wire all non-hook loaders (`CLAUDE.md`, Cursor, Greptile, and `tools-review` `critique-run`) (`FR-001`–`FR-003`, `FR-006`–`FR-008`).

**Independent Test**: `pnpm nx:ci run-many -p tools-review,tools-lint -t lint typecheck typecheck-unit unit check-links --skip-nx-cache --output-style=stream` and `pnpm nx:ci run-many -p tools-review -t typecheck-functional functional --skip-nx-cache --output-style=stream` pass with `0` warnings and `0` broken links.

- [x] T003 [US1] Author `docs/ai-workflow/standing-rules.md` containing the locked 7-Rung Enforcement Ladder (`now -> target`), the 25-Term Shared Engineering Dictionary (including the `D1` `*Item` collection-member clause), the Controlling Interpretation Rule, the 10 Core Pillars, and all `73` engineering/workflow A-class standing rules (`research.md` §1, §3.1) with `Rule`, `Why`, and `Gate: Rung <now> -> <target>` entries plus bottom glossary link per `contracts/standing-rules-home.md` §1. The `gemini-plans-claude-executes` rule is written in its 2026-12-17 form (`ADR 0108`): Gemini leads every phase plan in the 3-agent ring, delegates approved steps in `reviews/phase-<N>-execution/`, and reviews the branch with Grok CLI in `reviews/pre-pr-review/` before `milestone pr`.
- [x] T004 [US1] Reconcile `AGENTS.md` and `docs/ai-workflow/{README,process,agent-exchange,owner-communication}.md`: add Section `0.0a` minimalism hard rule (`K7`/`Q8`), `0.0` injection boundary (`K3`), `0.1` relayed-decision vs. edit-approval sentence (`K14`), `0.2` own-branch failure fix bounds (`K5`), `pnpm nx:local` / `pnpm nx:ci` commands (`K1`), `3.1` and `4` roles and milestone workflow per `ADR 0108` (Gemini-led phase plans, Claude Code step execution, Gemini + Grok CLI `pre-pr-review` before `milestone pr`; `K11`), rescued `graphify-first` grep-scope/refresh/sub-agent lines, `6` `*.config.ts` default-export exemption (`K2`), `mocks/*.mock.ts` rule (`K15`), and per-property JSDoc carve-out (`K16`) in `AGENTS.md`; codify the 3-agent ring workflow, the 4-turns/agent/stage cap (`K9`), and the `ADR 0108` stages in `docs/ai-workflow/{agent-exchange,process,README}.md`: `phase-<N>-plan`, the owner-approval reset, `phase-<N>-execution` step pairs exempt from the cap, and `milestone finish` -> `pre-pr-review` -> `milestone pr`. Update `docs/ai-workflow/process.md`'s Mermaid workflow diagram through `mermaid-mcp`; and fold `K17` (push-on-every-wait + plain-ASCII `notify` titles) and the `5` communication/terminal-layout rules (`Shared`, `Claude Code CLI`, `Antigravity CLI`, `Grok CLI`) into `docs/ai-workflow/owner-communication.md` (`contracts/standing-rules-home.md` §1–§2, `contracts/exchange-ring.md` §1).
- [x] T005 [US1] Consolidate the 14 shared workflow skills from `.claude/skills/*` into `.agents/skills/*` via `git mv`, create the tracked relative POSIX directory symlink `.claude/skills -> ../.agents/skills`, `git rm .agents/skills.json`, update `.agents/skills/consult/SKILL.md` (`new` step 1 recommends `docs/ai-workflow/standing-rules.md` in `consult.json` `scope`), update `.agents/skills/milestone/SKILL.md`:
  - `review <pr>` step 3 adds mandatory inline GitHub review-thread replies on `kept` comments (`K18`).
  - `Conventions`, `start <spec-dir> <phase>` and `start issue <N>` name Gemini as plan author (`ADR 0108`).
  - `finish` step 4's records commit covers `reviews/phase-<N>-execution/` as well as `reviews/phase-<N>-plan/`.
  - On a last phase or `issue/<N>-<slug>` branch, `finish` stops after commit, push, records commit, phase-issue close and `graphify update .`, without `gh pr create`.
  - A new `pr` subcommand (`argument-hint` adds `| pr`) posts the PR plan and opens the PR after `reviews/pre-pr-review/` closes for `HEAD`.

  Rewrite all tracked `.claude/skills/<name>` references in `README.md`, `AGENTS.md`, `docs/**`, and `.agents/skills/**` to `.agents/skills/<name>`. `docs/adrs/records/ai-assisted-workflow/0058-repo-agent-settings-tracked.md` changes only if `check-links` flags a `.claude/skills` link in it after the move: a link-only re-point with no decision text or status change (`docs/adrs/README.md:33-35`) (`contracts/standing-rules-home.md` §4).
- [x] T006 [P] [US1] Wire file-based consumer loaders: update `CLAUDE.md` to `@AGENTS.md` + `@docs/ai-workflow/standing-rules.md`, list `.specify/memory/constitution.md`, `AGENTS.md`, ADR 0081, and `docs/ai-workflow/standing-rules.md` in `.greptile/files.json`, and replace `.greptile/rules.md` with the PR-scoped directive of about 8 lines (`K12`): enforce those four files, ignore local CLI session mechanics, put Rung 6 judgment rules first, and hold ADR 0080 `**/eslint-*suppressions.json` discipline. `.greptile/config.json` stays unchanged; and create `.cursor/rules/standing-rules.mdc` (`alwaysApply: true` 3-line pointer to `docs/ai-workflow/standing-rules.md`) per `contracts/standing-rules-home.md` §3.
- [x] T007 [US1] Update `tools/review/src/critique.ts` (`uncommitted` and `critiqueRun`) so `critique-run` verifies `docs/ai-workflow/standing-rules.md` and `.specify/memory/constitution.md` have clean `git status --porcelain` in `capstoneRoot` and auto-bundles `docs/ai-workflow/standing-rules.md` alongside `constitution.md` without adding either baseline file to `sent` artifact hashes (`Q1`, `FR-008`), and add unit and functional regression tests in `tools/review/src/critique.unit.ts` and `tools/review/tests/functional/critique.test.ts` (`contracts/standing-rules-home.md` §3).

**Checkpoint**: User Story 1 is complete and independently verifiable; `standing-rules.md`, `.agents/skills/`, Greptile, Cursor, Claude Code `@`-includes, and `critique-run` bundling are active.

---

## Phase 3: User Story 2 — Three-Agent Ring Gate & Harness-Agnostic Hook Guards (Priority: P1)

**Goal**: Upgrade `.agents/hooks/{lib,gov,gate-open,approval,session-handoff}.sh` and add `<repo>/.grok/hooks/capstone.json` so Antigravity, Claude Code, and Grok CLI enforce all Rung 5 guards, single-injection `SessionStart` payloads, `100+` numeric turn sorting, and 3-agent unanimous ring closure (`FR-009`–`FR-012`, `K10`).

**Independent Test**: `bash .agents/hooks/tests/run.sh` passes 100% across existing 654 assertions plus all new Grok CLI, `SessionStart` envelope, 3-agent `Ring:`, and `100+` numeric-sort test cases.

- [x] T008 [US2] Update `.agents/hooks/lib.sh` to classify `AGENT=agy`, `AGENT=grok` (`GROK_WORKSPACE_ROOT`), and `AGENT=claude`; resolve `REPO` with `${GROK_WORKSPACE_ROOT}` / `${CLAUDE_PROJECT_DIR}` / `.cwd` / `git rev-parse --show-toplevel` fallback; add Grok tool mappings (`run_terminal_command` -> `shell`, `grep` / `list_dir` -> `search`, `search_replace` / `write` -> `write`); and include `.tool_input.target_file` in `PATH_ARG` (`contracts/exchange-ring.md` §3.1).
- [x] T009 [US2] Update `.agents/hooks/session-handoff.sh` and create `.grok/hooks/capstone.json`: add the `0.0a` minimalism bullet to the `SessionStart` rules card; inject `docs/ai-workflow/standing-rules.md` in `session-handoff.sh` for `AGENT=agy` (`injectSteps` JSON) and `AGENT=grok` (`{"systemMessage":"..."}` JSON) while omitting `standing-rules.md` from plain-text `AGENT=claude` output; and author `.grok/hooks/capstone.json` under top-level `"hooks"` (`SessionStart` matcher `"new|load"`, `PreToolUse` / `PostToolUse` using identical `"$CLAUDE_PROJECT_DIR"/.agents/hooks/...` command strings) per `contracts/exchange-ring.md` §3.2–§3.3.
- [x] T010 [US2] Update `.agents/hooks/{gov.sh,gate-open.sh,approval.sh}` for 2+ digit numeric turn filenames (`[0-9][0-9]*-*.md` + ASCII digits-only prefix check + `10#` numeric sort), `00-*` charter exclusion in agent-turn counts, and `Ring:`-aware `R`-turn unanimous closure in `gate-open.sh` (`Ring:` read from `00-charter.md` or `01-*.md`, single newest `Status: moved` / `*-owner.md` closing folder, default `R = 1` when `Ring:` is absent) per `contracts/exchange-ring.md` §2. Add the Rung 5 pre-PR guard in `gate-open.sh` (`contracts/exchange-ring.md` §2.3):
  - It applies to `gh pr create` and to `gh api` POSTing to `/pulls`.
  - It reads only the branch's own `reviews/pre-pr-review/`, through a shared helper extracted from the first lookup at `gate-open.sh:64-74`, with no walk-up to a parent spec.
  - It requires the last `R` non-`00-*`, non-`*-owner.md` turns to be `Status: agreed` from all ring members, each with `Reviewed-Head` resolving to `HEAD`.
- [x] T011 [US2] Extend `.agents/hooks/tests/run.sh` with end-to-end regression suites covering Grok CLI `PreToolUse`/`PostToolUse` payloads, `session-handoff.sh` per-harness reply shapes (`agy` / `grok` / `claude`), 3-agent `Ring: gemini claude grok` partial vs. unanimous vs. duplicate-sender closure, `Status: moved` and `*-owner.md` handling, legacy `R = 1` closure, `09`/`10`/`11`/`99`/`100`/`101`/`11a-notes` turn sorting, and the 8 pre-PR guard cases (`contracts/exchange-ring.md` §4).

**Checkpoint**: User Stories 1 and 2 are complete; all three CLI harnesses load `standing-rules.md` once and enforce identical Rung 5 guards and 3-agent ring closure.

---

## Phase 4: User Story 3 (Part A) — Built-In Rung 3a Static Lint Gates & Mechanical `curly` Autofix (Priority: P2)

**Goal**: Enable the five built-in Rung 3a rules (`noInlineConfig`, `import-x/no-default-export`, `curly`, `consistent-type-assertions` / non-`as const` assertion gate, and `switch-exhaustiveness-check`) in `tools/lint`, apply mechanical AST `eslint --fix` for `curly`, and record exact ADR 0080 suppression baselines with zero lint warnings (`FR-013`, `FR-014`, `FR-023`).

**Independent Test**: `pnpm nx:ci run tools-lint:unit --skip-nx-cache --output-style=stream` and `pnpm nx:ci affected -t lint typecheck typecheck-unit unit --skip-nx-cache --output-style=stream` pass with `0` warnings and `0` type errors.

- [x] T012 [US3] Update `tools/lint/src/configs/create-config.ts` and `tools/lint/src/configs/typed-config.ts` (plus unit tests in `tools/lint/src/configs/tests/`) to enable `linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' }`, `import-x/no-default-export: 'error'` (exempting `**/*.config.{ts,js,mjs}` and generator templates), `curly: ['error', 'all']`, non-`as const` type-assertion enforcement (`@typescript-eslint/consistent-type-assertions` + general non-`as const` cast detection), and `@typescript-eslint/switch-exhaustiveness-check: ['error', { allowDefaultCaseForExhaustiveSwitch: true, considerDefaultExhaustiveForUnions: false }]` per `contracts/enforcement-matrix.md` §2.
- [x] T013 [US3] Run mechanical AST autofix (`eslint --fix` for `curly`) across workspace projects, fix straightforward non-`as const` type assertions and any non-exhaustive `switch` cases in `tools/*` or low-hit modules, record remaining pre-existing legacy assertion/exhaustiveness findings in per-project `eslint-suppressions.json` / `eslint-typed-suppressions.json` via `--suppress-rule` + `--prune-suppressions` (ADR 0080), and verify `pnpm nx:ci affected -t lint typecheck typecheck-unit unit --skip-nx-cache --output-style=stream` passes with `0` warnings.

**Checkpoint**: All five Rung 3a built-in rules are active at `error` severity across the monorepo with `0` `curly` suppressions and `0` lint warnings.

---

## Phase 5: User Story 3 (Part B) — Custom Rung 3b AST Rules & Rung 4 Entry-Point Symbol Fitness Suite (Priority: P2)

**Goal**: Implement and unit-test all seven custom `capstone/*` Rung 3b AST rules and the three Rung 4 fitness suites (`entry-point-symbols.unit.ts`, `deep-imports.unit.ts`, and `project-edges.unit.ts`) inside `tools/lint`, verify Drizzle/schema-DSL `src/schema/index.ts` discovery, and establish exact ADR 0080 suppression baselines (`FR-015`–`FR-023`).

**Independent Test**: `pnpm nx:ci run-many -p tools-lint -t typecheck typecheck-unit unit knip --skip-nx-cache --output-style=stream` and `pnpm nx:ci affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache --output-style=stream` pass cleanly.

- [x] T014 [P] [US3] Implement `tools/lint/src/standards/rules/upper-case-constants.ts` and `tools/lint/src/standards/rules/no-filler-suffixes.ts` with comprehensive positive/negative `node --test` unit suites in `tools/lint/src/standards/tests/{upper-case-constants,no-filler-suffixes}.unit.ts` (`contracts/enforcement-matrix.md` §3.1, §3.4).
- [x] T015 [P] [US3] Test `tools-schema` / `drizzle-kit` table discovery on `libs/platform/shared/{fin,chat}-data/src/schema/index.ts:4` (removing or encoding the narrow generator-entry exception as documented), then implement `tools/lint/src/standards/rules/no-cross-project-reexport.ts` and `tools/lint/src/standards/rules/no-refactor-alias.ts` with unit suites in `tools/lint/src/standards/tests/{no-cross-project-reexport,no-refactor-alias}.unit.ts` (`contracts/enforcement-matrix.md` §3.2, §3.3).
- [x] T016 [P] [US3] Implement `tools/lint/src/standards/rules/interface-hygiene.ts` (`readonly` only; JSDoc/`@example` and member-ordering checks dropped by owner decision), `tools/lint/src/standards/rules/role-layout-and-filename.ts` (including `no-barrel-index-tests` banning `index.unit.*` / `index.test.*`), and `tools/lint/src/standards/rules/no-option-branching.ts` with unit suites in `tools/lint/src/standards/tests/{interface-hygiene,role-layout-and-filename,no-option-branching}.unit.ts` (`contracts/enforcement-matrix.md` §3.5–§3.7).
- [x] T017 [US3] Assemble `tools/lint/src/standards/plugin.ts`, register all seven `capstone/*` rules at `'error'` severity in `tools/lint/src/configs/create-config.ts`, fix Spec 016's own touched files (`tools/lint/**`, `tools/review/**`), and generate exact per-project `eslint-suppressions.json` baselines for untouched legacy projects (`--suppress-rule` + `--prune-suppressions`, ADR 0080) linked to Batch G (#19) and file-rename cleanup (#125) (`contracts/enforcement-matrix.md` §1, §5).
- [x] T018 [US3] Implement Rung 4 fitness tests `tools/lint/src/standards/tests/entry-point-symbols.unit.ts` (TypeScript Compiler API exported-symbol collision check across consumable `libs/**`, `packages/**`, and `tools/**` `package.json` `exports` with auto-pruning `KNOWN_LEGACY_COLLISIONS`), `tools/lint/src/standards/tests/deep-imports.unit.ts` (locking `create-config.ts:92-111`), and `tools/lint/src/standards/tests/project-edges.unit.ts` (comparing workspace dependencies between projects, excluding edges to `tools-*`, against a checked-in approved list and failing on any unlisted edge or stale entry), and add entry-point `inputs` globs to `tools/lint/package.json` `nx.targets.unit.inputs` (`contracts/enforcement-matrix.md` §4).

**Checkpoint**: All Rung 3a, Rung 3b, and Rung 4 deterministic gates are live and enforced across the entire workspace.

---

## Phase 6: User Story 4 — Wave 2 Audit BOM Validation, Competencies & Documentation Close-Out (Priority: P3)

**Goal**: Prove recall against the 23 paused Wave 2 audit BOM items (`R1`–`R2`, `A1`–`A7`, `N1`–`N7`, `H1`–`H7`, marking items relying on dropped checks `"not enforced, owner decision"`), update only facts that changed in touched project `README.md` files, `docs/competencies.md`, and `docs/README.md` (with no new or re-uploaded Mermaid diagrams), and run full local `CI=true` verification (`FR-024`, `AGENTS.md` §5).

**Independent Test**: `pnpm nx:ci affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache --output-style=stream`, `pnpm nx:ci run-many -p tools-lint -t unit check-links knip --skip-nx-cache --output-style=stream`, and `bash .agents/hooks/tests/run.sh` all exit `0`.

- [x] T019 [US4] Add `tools/lint/src/standards/tests/wave-2-bom-recall.unit.ts` as the seeded-defect test exercising representative fixtures for the active syntactic/structural Wave 2 audit BOM defects against `createESLintConfig()` and `entry-point-symbols`—and document the complete 23-item Wave 2 gate-coverage table (`R1`–`R2`, `A1`–`A7`, `N1`–`N7`, `H1`–`H7`) in `specs/016-enforceable-agentic-standards/quickstart.md` §5, marking items that relied on dropped checks (`JSDoc`/`@example`, member ordering) `"not enforced, owner decision"` (`quickstart.md` §5).
- [x] T020 [P] [US4] Update only facts that changed in `tools/lint/README.md`, `tools/review/README.md`, `docs/competencies.md`, and `docs/README.md` (no new or re-uploaded Mermaid diagrams) (`AGENTS.md` §5).
- [x] T021 [US4] Run full local `CI=true` verification (`pnpm nx:ci affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache --output-style=stream`, `pnpm nx:ci run-many -p tools-lint -t unit check-links knip --skip-nx-cache --output-style=stream`, `bash .agents/hooks/tests/run.sh`, and `pnpm nx:local run tools-lint:check-links --skip-nx-cache --output-style=stream -- specs/016-enforceable-agentic-standards`) and refresh `graphify update .`. Then close Phase 6 with `milestone finish`, run Spec 016's own `reviews/pre-pr-review/` (`Ring: gemini claude grok`, `git diff main...HEAD`, closing turns carrying `Reviewed-Head` equal to `HEAD`), and open the Spec 016 PR with `milestone pr`.

---

## Dependencies & Execution Order

- **Phase 1 (Governance & ADR Amendments)**: Runs first; `T001` and `T002` run in parallel within Phase 1, and `T002a` follows `T002` because both update `docs/adrs/README.md`.
- **Phase 2 (US1 — Shared Rules Home & Loaders)**: Depends on Phase 1 (`T001` ratifies Principle V critique bundling and Principle IV JSDoc carve-out; `T002` ratifies the ADR 0107 filename rules; `T002a` ratifies the ADR 0108 workflow that `T003`–`T005` document). `T003` precedes `T004`–`T007`; `T006` runs in parallel once `T003` exists.
- **Phase 3 (US2 — Hooks & 3-Agent Ring)**: Depends on `T003` (`standing-rules.md` exists for `session-handoff.sh` to inject); can run independently of Phases 4–5.
- **Phase 4 (US3 Part A — Built-in Rung 3a Gates)**: Can start after Phase 2; precedes Phase 5 so `eslint-suppressions.json` starts from a clean `curly`-autofixed baseline.
- **Phase 5 (US3 Part B — Custom Rung 3b AST & Rung 4 Fitness Suite)**: Depends on Phase 1 (`T002` ADR 0050 rule) and Phase 4 (`create-config.ts` baseline). `T014`, `T015`, and `T016` touch disjoint rule/test files and run in parallel before `T017` and `T018`.
- **Phase 6 (US4 — Wave 2 Recall Validation & Competencies)**: Depends on Phases 2–5.

---

## Terms

- **`[P]` marker:** indicates tasks within the same phase that modify disjoint files and can be authored/tested concurrently.
- **Recall fixture (`wave-2-bom-recall.unit.ts`):** a synthetic test input reproducing a known Wave 2 audit defect to verify that Spec 016's static gates catch it automatically.

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and workflow terms in [AI-assisted workflow](../../docs/ai-workflow/README.md#terms).
