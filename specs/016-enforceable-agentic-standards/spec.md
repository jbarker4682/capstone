# Feature Specification: Enforceable Agentic Standards (Spec 016)

**Feature Branch**: `016-enforceable-agentic-standards`  
**Created**: 2026-12-17  
**Status**: Draft  
**Spec Issue**: #46 (`Spec: Enforceable Agentic Standards`)  
**Phase 0 Issue**: #47 (`016 Phase 0: Authoring`)

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Single Shared Read-Write Engineering Rules Home & Document Reconciliation (Priority: P1)

As the repository owner and an engineering team operating multiple AI coding agents and automated reviewers (Antigravity, Claude Code CLI, Grok CLI, Cursor, Greptile, and `tools-review`), I want one canonical, repository-tracked engineering dictionary, 10 Core Pillars, and standing rules document loaded without duplication across all six tools—and all 18 live conflicts across `AGENTS.md`, `.specify/memory/constitution.md`, `ADR 0050`, `docs/ai-workflow/*.md`, and shared workflow skills reconciled—so no tool depends on another tool's private local memory folder and every reviewer evaluates code against identical terms and rules.

**Why this priority**: Without a single authoritative vocabulary and shared read-write rules home, different AI agents and PR/plan reviewers apply conflicting or incomplete local rules, causing avoidable rework and cross-model drift before any static gate or code change even runs.

**Independent Test**: Start fresh sessions or dry-run bundle checks across Antigravity (`session-handoff.sh` with `AGENT=agy`), Claude Code (`CLAUDE.md` `@`-expansion), Grok CLI (`session-handoff.sh` with `AGENT=grok` via `.grok/hooks/capstone.json`), Cursor (`.cursor/rules/standing-rules.mdc`), Greptile (`.greptile/files.json` + `.greptile/rules.md`), and `tools-review` (`critique-run`), and verify that each consumer loads `docs/ai-workflow/standing-rules.md` from one canonical inode with zero duplicated rule text, zero double-injection in Claude Code, and zero broken relative Markdown links (`pnpm nx:local run tools-lint:check-links`).

**Acceptance Scenarios**:

1. **Given** a fresh repository checkout on `main`, **When** `critique-run` builds a plan-critique prompt bundle, **Then** it verifies `docs/ai-workflow/standing-rules.md` and `.specify/memory/constitution.md` have no uncommitted working-tree edits and bundles `docs/ai-workflow/standing-rules.md` alongside `constitution.md` as citable specification context.
2. **Given** an Antigravity, Claude Code, or Grok CLI session starting in the repository root, **When** `SessionStart` hooks and root instruction files load, **Then** each agent receives `AGENTS.md` and `docs/ai-workflow/standing-rules.md` exactly once (`injectSteps` JSON for Antigravity, `{"systemMessage":"..."}` JSON for Grok CLI, and native `CLAUDE.md` `@`-include for Claude Code without duplicate hook injection).
3. **Given** the 14 shared repository workflow skills (`milestone`, `handoff`, `consult`, `review-critique`, `speckit-*`), **When** consolidated under `.agents/skills/` with `.claude/skills` symlinked to `../.agents/skills` and `.agents/skills.json` removed, **Then** Antigravity, Grok CLI, and Claude Code all discover the full skill set without non-Claude tools pointing into `.claude/`, and `tools-lint:check-links` passes with zero broken links.
4. **Given** all 18 audited document conflicts (`K1`–`K18`) and all 120 topic files in Claude's legacy local memory folder, **When** Phase 1 and Phase 2 land, **Then** every shared engineering rule (`78` A-class items) and rescued nuance (`B`-class deltas) lives once in tracked repository docs while strictly personal/machine-local notes (`6` D-class items) never enter tracked repository files.
5. **Given** a pull request on any branch, **When** Greptile reviews it, **Then** it reads `.specify/memory/constitution.md`, `AGENTS.md`, ADR 0081, and `docs/ai-workflow/standing-rules.md` through `.greptile/files.json`. Its PR-scoped `.greptile/rules.md` points it at Rung 6 judgment rules and ADR 0080 suppression discipline on `**/eslint-*suppressions.json`, and away from local CLI session mechanics.

---

### User Story 2 - Formalized Three-Agent Adversarial Ring & Harness-Agnostic Hook Guards (Priority: P1)

As the repository owner, I want the file-watched agent exchange and `.agents/hooks/` guard suite (`lib.sh`, `gov.sh`, `gate-open.sh`, `approval.sh`, `session-handoff.sh`) to work identically across Antigravity, Claude Code CLI, and Grok CLI—and to keep an exchange gate open until all three distinct ring participants (`gemini`, `claude`, `grok`) post consecutive `Status: agreed` turns—so no single agent's premature `agreed` turn unlocks repository edits and no CLI harness bypasses `PreToolUse` guards due to unmapped tool or argument names.

**Why this priority**: Deterministic Rung 5 hook enforcement underpins safe autonomous collaboration across three model families; unmapped Grok CLI tool names (`run_terminal_command`, `search_replace`, `target_file`) or single-turn gate clearing would silently bypass repository write and approval guards.

**Independent Test**: Run `bash .agents/hooks/tests/run.sh` covering Antigravity, Claude Code, and Grok CLI JSON payloads, multi-digit turn numbers (`00` through `100+`), 3-agent `Ring: gemini claude grok` exchanges, and legacy 2-agent exchanges without a `Ring:` header, confirming 100% pass across allow/deny and `SessionStart` reply assertions.

**Acceptance Scenarios**:

1. **Given** an exchange folder whose `00-charter.md` or `01-*.md` declares `Ring: gemini claude grok`, **When** only one or two consecutive turns end with `Status: agreed` (or three `Status: agreed` turns include only two distinct `From:` agents), **Then** `gate-open.sh` reports the exchange gate open and refuses any non-turn repository or governance edit or commit.
2. **Given** the same 3-agent exchange folder, **When** the three highest-numbered non-`00-*` turns (sorted numerically by turn prefix, including `100+`) all end with `Status: agreed` from `gemini`, `claude`, and `grok` (or the single highest-numbered turn is `*-owner.md` or ends with `Status: moved`), **Then** `gate-open.sh` clears that folder's exchange gate while preserving single-turn `R = 1` closure for legacy 2-agent folders without a `Ring:` header.
3. **Given** a Grok CLI `PreToolUse` event invoking `run_terminal_command`, `read_file` (with `tool_input.target_file`), `grep`, `list_dir`, `search_replace`, or `write`, **When** `.agents/hooks/` guards execute, **Then** `lib.sh` classifies `AGENT=grok` (via `GROK_WORKSPACE_ROOT`) and maps `KIND` and `PATH_ARG` identically to Claude Code and Antigravity, blocking unapproved writes, denied commands, piped test filters, raw `critique-runs` reads, and pre-`graphify` source reads.
4. **Given** a spec phase, **When** it runs under `ADR 0108`:
   - Gemini writes the plan in `reviews/phase-<N>-plan/` (`Ring: gemini claude grok`).
   - Once all three agents agree and the owner approves, Gemini delegates the steps to Claude Code in the 2-agent `reviews/phase-<N>-execution/` folder.
   - On the last phase or an `issue/<N>-<slug>` branch, `milestone finish` stops before opening the PR.

   **Then** the phase-plan gate closes only on three distinct agreed turns. The execution step pairs close each step without counting toward the 4-turn cap.
5. **Given** a branch whose `milestone finish` has run, **When** an agent runs `gh pr create` (or `gh api` POSTing to `/pulls`), **Then** `gate-open.sh` refuses the command unless that branch's own `reviews/pre-pr-review/` (`Ring:` naming `gemini` and `grok`) has no open turn and its last `R` non-owner turns are `Status: agreed` from all ring members, each with `Reviewed-Head` resolving to the current `HEAD`.

---

### User Story 3 - Lowest-Rung Static AST Gates & Entry-Point Symbol Fitness Suite in `tools-lint` (Priority: P2)

As a Staff/Principal engineer maintaining the monorepo, I want every statically decidable rule from the 10 Core Pillars and 25-Term Shared Engineering Dictionary enforced automatically at Rung 3 (`tools-lint` built-in and custom AST rules) and Rung 4 (`tools-lint` TypeScript Compiler API entry-point symbol-collision, deep-import, and workspace project-edge fitness tests)—rolled out at `error` severity with zero lint warnings using ESLint 10's native ADR 0080 suppressions for untouched legacy code—so refactor aliases, cross-project re-exports, unbraced control flow, inline lint suppressions, filler suffixes, mutable interface properties, role-layout drift, barrel index tests, workspace symbol collisions, and unlisted project dependency edges fail fast during local and CI checks.

**Why this priority**: Prompt instructions and human code review alone cannot prevent subtle convention and boundary drift across 49 workspace projects; shifting statically decidable rules into `tools-lint` makes compliance automatic, fast, and reproducible.

**Independent Test**: Run `pnpm nx:ci run tools-lint:unit --skip-nx-cache` (exercising positive and negative AST/TypeScript Compiler API fixtures for every new rule and fitness check) and `pnpm nx:ci affected -t lint typecheck --skip-nx-cache` across the workspace, confirming zero lint warnings, zero type errors, and deterministic error reporting on violation fixtures.

**Acceptance Scenarios**:

1. **Given** production or tooling TypeScript source in any workspace project, **When** code introduces an `eslint-disable` directive, a non-config `export default`, an unbraced `if`/`else`/`for`/`while`, a non-exhaustive union `switch` without explicit handling, or an unauthorized type assertion (`as T` other than `as const`), **Then** `lint` or `typecheck` (`eslint-typed`) fails at `error` severity unless recorded in an ADR 0080 baseline suppressions file.
2. **Given** workspace source files linted by `tools-lint`, **When** a file adds a bare type alias (`type Y = X`), a workspace symbol rename (`import { X as Y }` or `export { X as Y }` outside third-party collision renames and `**/generated/**`), a cross-project workspace re-export (`export ... from '<workspace-project>'` outside documented exemptions), a banned filler suffix (`*Entry`, `*Data`, `*Info`, `*Helper`, `*Manager`, `*Util`, `*Spec`, `*Parts`, non-React `*Component`, standalone `Model`), a `camelCase` module-level read-only constant, a mutable interface property or array/tuple property, or a role-folder/filename mismatch (`functions/` multi-export, `src/classes/`, `mocks/*.unit.ts`, barrel index test `index.unit.*`/`index.test.*`, or non-matching primary export filename), **Then** `tools-lint` reports an explicit `error` naming the violated rule.
3. **Given** all consumable workspace projects (`libs/**`, `packages/**`, `tools/**` declaring `package.json` `exports`) and workspace dependency edges (excluding edges to `tools-*`), **When** `pnpm nx:local run tools-lint:unit` runs the Rung 4 fitness tests (`entry-point-symbols.unit.ts`, `deep-imports.unit.ts`, and `project-edges.unit.ts`), **Then** any newly introduced duplicate exported symbol name across two consumable entry points, any deep import into another project's `src/`, or any unlisted or stale workspace project dependency edge fails the test (and any resolved entry in the tracked legacy allowlist fails until pruned).

---

### User Story 4 - Empirical Validation Against Paused Wave 2 Audit BOM & Competency Close-Out (Priority: P3)

As the repository owner preparing to resume paused branch `issue/19-wave-2-runtime-agnostic` (`9d8b68e`), I want every item of the 23-point Wave 2 audit BOM (`R1`–`R2`, `A1`–`A7`, `N1`–`N7`, `H1`–`H7`) verified against Spec 016's new Rung 3 and Rung 4 gates—and all touched project `README.md` `## Competencies` sections, `docs/competencies.md`, `docs/README.md`, and Mermaid diagrams updated—so we have empirical proof of what Rungs 3–4 catch automatically versus what intentionally stays at Rung 6/7 before Wave 2 resumes.

**Why this priority**: Validating the new gates against the exact real-world defects that motivated Spec 016 proves the enforcement matrix has high recall and zero blind spots before closing Spec 016.

**Independent Test**: Run the read-only/fixture Wave 2 validation suite and check the recorded coverage table mapping all 23 Wave 2 BOM items (`R1`–`R2`, `A1`–`A7`, `N1`–`N7`, `H1`–`H7`) to their firing Rung 3/4 rule IDs (or documented Rung 6 semantic scope), alongside `pnpm nx:ci run tools-lint:check-links` and `knip`.

**Acceptance Scenarios**:

1. **Given** the 23 recorded Wave 2 audit items (`R1`–`R2`, `A1`–`A7`, `N1`–`N7`, `H1`–`H7`), **When** evaluated against Spec 016's Rung 3 AST rules and Rung 4 symbol-collision fitness test, **Then** every active syntactic/structural item is deterministically flagged by its target Rung 3 or Rung 4 gate, items relying on dropped checks (mandatory property JSDoc/`@example`, member ordering) are marked `"not enforced, owner decision"`, and remaining semantic/prose items (`R2`, `A7`, `N2`–`N5`, `N7`) are explicitly accounted for with zero silent gaps.
2. **Given** all projects touched by Spec 016 (`tools-lint`, `tools-review`, and workspace workflow/competency docs), **When** Phase 6 completes, **Then** only facts that changed are updated across `README.md`, `docs/competencies.md`, and `docs/README.md` (with no new or re-uploaded Mermaid diagrams) and `tools-lint:check-links` passes.

---

### Edge Cases

- **Multi-digit turn numbers (`100+`) and non-numeric filenames in `reviews/*/`:** Bash pathname expansion sorts `100-gemini.md` before `11-claude.md` and `[0-9]{2,}` is not a valid bash glob; hooks must match `[0-9][0-9]*-*.md`, verify the prefix before the first `-` contains only ASCII digits (`len >= 2`), skip `00-*` charter files when counting ring turns, and sort numerically (`10#$prefix`).
- **Moved exchange folders (`Status: moved`):** When an exchange moves across `/clear` (`16-gemini.md` + `17-claude.md` -> `phase-0-stage-2`), only the active agents that wrote `moved` turns appear at the tail of the old folder, and the new folder starts at `01-*.md` with no `00-charter.md`. `gate-open.sh` must treat a single highest-numbered `Status: moved` (or `*-owner.md`) as closing the old folder and read `^Ring:` from either `00-charter.md` or `01-*.md` in the new folder.
- **Legacy 2-agent exchanges without a `Ring:` header:** Existing 2-agent exchanges close when the responder posts a single `Status: agreed` turn after the proposer's `Status: your-turn`. When neither `00-charter.md` nor `01-*.md` declares `^Ring:`, `gate-open.sh` must default to `R = 1` so historical closed exchanges never reopen.
- **Double-execution and double-injection across overlapping `.claude/` and `.grok/` configs:** Grok CLI loads both `.grok/hooks/*.json` and `.claude/settings.json` by default, deduplicating only identical command strings, and ignores Claude's `startup|resume|clear|compact` `SessionStart` matcher and plain-text stdout. `.grok/hooks/capstone.json` must use identical `"$CLAUDE_PROJECT_DIR"/.agents/hooks/...` command strings, `SessionStart` matcher `new|load`, and JSON `{"systemMessage":"..."}` output when `AGENT=grok`, while `session-handoff.sh` omits `standing-rules.md` when `AGENT=claude` (loaded via `CLAUDE.md` `@`-include).
- **Legitimate disambiguation renames vs. refactor aliases:** Third-party symbol collision renames (`Table as AriaTable` from `react-aria-components`, `Function as CdkFunction`) and Terrazzo generated-token imports (`import { option as capstone } from './generated/systems/capstone.ts'`) are valid disambiguations and must not be flagged by `no-refactor-alias`.
- **Tool facades and Drizzle schema-entry re-exports:** `tools/*` intentionally re-exports third-party types (`@playwright/test`, `axe-core`, `vitest/browser`) per Constitution Principle II, and `libs/platform/shared/{fin,chat}-data/src/schema/index.ts` exports shared helper symbols from `platform-shared-iam-data/schema` for `tools-schema` / `drizzle-kit`. `no-cross-project-reexport` must exempt third-party specifiers and verify `tools-schema` table discovery before refactoring or narrowly exempting `src/schema/index.ts`.
- **UI list-member `*Item` domain nouns vs. vacuous filler suffixes:** `MenuButtonItem`, `NavListItem`, `SelectItem`, and `AccountMenuItem` name collection members in UI components; `*Item` is omitted from the Rung 3 AST filler-suffix ban while vacuous `*Item` names remain reviewable at Rung 6.
- **Step execution and the turn cap:** a phase with five tasks (Phase 2: `T003`–`T007`; Phase 5: `T014`–`T018`) needs more than 4 turns per agent if every step goes round the 3-agent ring. Happy-path steps therefore run as 2-agent `Status: agreed` pairs (Gemini `To: claude`, Claude `To: gemini`) in `reviews/phase-<N>-execution/`, a folder with no `Ring:` header, and those pairs do not count toward the cap. `phase-<N>-plan/` keeps its 3-sender `Ring:` closure, and Grok CLI writes only when a turn's `To:` names `grok`.
- **Pre-PR review after a fix commit, on stacked issue branches, and with owner turns:**
  - A blocking finding in `reviews/pre-pr-review/` makes a fix commit, so the closing stamps go stale. The new `HEAD` starts a new `Reviewed-Head` round in the same folder, which restarts the 4-turns-per-agent count.
  - On an `issue/*` branch inside a spec, the guard reads only the issue's own `reviews/pre-pr-review/`, never the parent spec's.
  - A `*-owner.md` turn never waives the `R` non-owner `Reviewed-Head` stamps.
- **Non-WSL Windows checkouts (`core.symlinks=false`):** Replacing `.claude/skills` with a POSIX directory symlink `../.agents/skills` works natively on Linux, macOS, WSL, and GitHub Actions (`ubuntu-latest`); `quickstart.md` documents `git config core.symlinks true` for native Windows Git users.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The repository MUST maintain a single canonical shared standing-rules and engineering-dictionary file at `docs/ai-workflow/standing-rules.md` containing the locked 7-Rung Enforcement Ladder (`now -> target` notation), the 25-Term Shared Engineering Dictionary (including the `*Item` collection-member clause), the Controlling Interpretation Rule, the 10 Core Pillars, and the consolidated shared standing rules grouped by Pillar (`contracts/standing-rules-home.md`).
- **FR-002**: Every standing rule in `docs/ai-workflow/standing-rules.md` MUST state the rule concisely, its engineering rationale (`Why`), and its enforcement gate (`Gate: Rung <now> -> <target>`), naming the concrete `tools-lint` rule ID, test file, or `.agents/hooks/` script for Rungs 3–5.
- **FR-003**: Six consumers—Antigravity, Claude Code CLI, Grok CLI, Cursor, Greptile, and `tools-review` (`critique-run`)—MUST load `docs/ai-workflow/standing-rules.md` from that single tracked file with zero duplicated rule copies and zero double-injection in any single session (`contracts/standing-rules-home.md`). For Greptile:
  - `.greptile/files.json` lists `.specify/memory/constitution.md`, `AGENTS.md`, ADR 0081, and `docs/ai-workflow/standing-rules.md`.
  - `.greptile/rules.md` is a PR-scoped directive of about 8 lines with no copied convention list: enforce those four files, ignore local CLI session mechanics, put Rung 6 judgment rules first, and hold ADR 0080 suppression discipline on `**/eslint-*suppressions.json`.
  - `.greptile/config.json` stays unchanged, so suppression files stay unignored.
- **FR-004**: `.specify/memory/constitution.md` MUST be amended via `/speckit-constitution` (with a Sync Impact Report) in Phase 1 to resolve `K13` and `K16` and authorize `Q1`: updating AI library wording (`platform-shared-service-providers`), adding the per-property multi-line JSDoc + `@example` carve-out to Principle IV, adding `docs/ai-workflow/standing-rules.md` to Principle V's `critique-run` bundle inputs and closing boundary sentence, and aligning the Definition of Done command (`schema-sync`, `pnpm nx:local` / `pnpm nx:ci`).
- **FR-005**: Phase 1 MUST add `docs/adrs/records/workspace-and-boundaries/0107-react-component-and-icon-filenames.md`, amending `0050-file-names-follow-primary-export.md` (owner decision `Q2`) without rewriting it (`docs/adrs/README.md:16-23`):
  - React component files use `PascalCase.tsx`, icon components use `<Name>Icon.tsx` (one icon per file), and all other source modules use `kebab-case.ts`.
  - `0050`'s status becomes `Accepted; amended by [0107](...)`.
  - `docs/adrs/workspace-and-boundaries-000.md` and `docs/adrs/README.md` gain the new record (count `12 -> 13`, chronological row `0107`).
- **FR-006**: `AGENTS.md`, `docs/ai-workflow/{README,process,agent-exchange,owner-communication}.md`, and shared workflow skills MUST be updated to resolve all 18 audited conflicts (`K1`–`K18`), including hard rule `0.0a` (minimalism, `Q8`), the injection boundary (`K3`), own-PR failure fix bounds (`K5`), Grok CLI's exchange role (`K11`), relayed-decision vs. edit-approval distinction (`K14`), `*.mock.ts` mock naming (`K15`), `graphify-first` fallback/refresh/sub-agent mandates, push-on-every-wait with plain-ASCII `notify` titles (`K17`), harness-specific terminal layout rules in `owner-communication.md`, and mandatory GitHub review-thread replies on `kept` PR review comments (`K18`). They MUST also record the owner's 2026-12-17 workflow decision, which Phase 1 adds as `docs/adrs/records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md`:
  - 0108 amends ADRs `0021`, `0059`, `0060`, and `0066` and leaves `0058` and `0061` unchanged; `docs/adrs/ai-assisted-workflow-000.md` and `docs/adrs/README.md` gain the record (count `21 -> 22`, row `0108`).
  - Gemini authors Phase 0 and leads every phase plan, then delegates the approved steps to Claude Code. Claude Code implements them and runs `milestone finish`.
  - On a spec's last phase or an `issue/<N>-<slug>` branch, `finish` stops before opening the PR. Gemini and Grok CLI then review the whole branch in `reviews/pre-pr-review/`, and the new `milestone pr` subcommand opens the PR.
- **FR-007**: All 14 shared workflow skills currently under `.claude/skills/` MUST move into `.agents/skills/` alongside existing workspace skills, with `.claude/skills` replaced by a tracked relative directory symlink `../.agents/skills`, `.agents/skills.json` removed, and all tracked Markdown links updated so `tools-lint:check-links` passes.
- **FR-008**: `tools/review/src/critique.ts` (`critiqueRun` and `uncommitted`) MUST verify that `docs/ai-workflow/standing-rules.md` (and `.specify/memory/constitution.md`) have no uncommitted working-tree edits before running a critique round and MUST bundle `docs/ai-workflow/standing-rules.md` alongside `constitution.md` as a citable manifest file without including either governance baseline file in spec-artifact content hashes (`sent`); `consult-run.ts` MUST remain strictly `consult.json` `scope`-driven while `.agents/skills/consult/SKILL.md` recommends `docs/ai-workflow/standing-rules.md` for relevant consult scopes.
- **FR-009**: `.agents/hooks/lib.sh` MUST detect `AGENT=agy`, `AGENT=grok` (via `GROK_WORKSPACE_ROOT`), and `AGENT=claude`; resolve `REPO` with fallback `${CLAUDE_PROJECT_DIR:-${GROK_WORKSPACE_ROOT:-$(field '.cwd // ""')}}` then `git rev-parse --show-toplevel`; map Grok CLI tool names (`run_terminal_command` -> `shell`, `grep` / `list_dir` -> `search`, `search_replace` / `write` -> `write`); and read `.tool_input.target_file` into `PATH_ARG` (`contracts/exchange-ring.md`).
- **FR-010**: `<repo>/.grok/hooks/capstone.json` MUST wrap hook events under top-level `"hooks"`, configure `SessionStart` with matcher `"new|load"` and `PreToolUse` / `PostToolUse` with Claude's matchers and identical `"$CLAUDE_PROJECT_DIR"/.agents/hooks/...` command strings, and `.agents/hooks/session-handoff.sh` MUST emit `{"systemMessage":"<body>"}` JSON when `AGENT=grok`, `{injectSteps:[...]}` JSON when `AGENT=agy`, and plain text (omitting `standing-rules.md`) when `AGENT=claude`.
- **FR-011**: `.agents/hooks/{gov.sh,gate-open.sh,approval.sh}` MUST accept 2+ digit numeric turn prefixes (`[0-9][0-9]*-*.md` with ASCII digits-only prefix validation and numeric `10#` ordering), skip `00-*` charter files when counting agent turns, read `^Ring: <agents...>` from `00-charter.md` or `01-*.md`, keep an `R`-agent ring gate open until the last `R` agent turns all carry `Status: agreed` from all `R` distinct ring members (unless the single newest turn is `*-owner.md` or carries `Status: moved`), and default to `R = 1` when no `Ring:` header exists. `gate-open.sh` MUST also refuse `gh pr create` (and `gh api` POSTing to `/pulls`) unless:
  - the branch's own `reviews/pre-pr-review/` exists, found by the first lookup at `gate-open.sh:64-74` with no walk-up to a parent spec;
  - its `Ring:` names `gemini` and `grok`, and no turn is open;
  - its last `R` non-`00-*`, non-`*-owner.md` turns are `Status: agreed` from all `R` ring members, each carrying a `Reviewed-Head` that resolves to the current `HEAD` (`contracts/exchange-ring.md` §2.3).
- **FR-012**: `docs/ai-workflow/agent-exchange.md` MUST codify the 3-agent ring workflow: blind Round 1 discovery when chartered, modulo-3 rotation (`From`, `To`, `Cc`), atomic `.NN-<agent>.md.tmp` -> `NN-<agent>.md` writes, 3-turn consecutive unanimous `Status: agreed` closure, and a turn cap of 4 turns per agent per stage (`Status: moved` excluded), resetting when the owner opens a new stage. It MUST also codify the `ADR 0108` stages (`contracts/exchange-ring.md` §1.3):
  - **Phase plans:** Gemini-led `reviews/phase-<N>-plan/` rings, with the count reset on owner approval.
  - **Step execution:** 2-agent `reviews/phase-<N>-execution/` step pairs, exempt from the cap; Grok CLI writes only when `To:` names `grok`, and disputes open a capped contention stage.
  - **Pre-PR review:** `reviews/pre-pr-review/` between `milestone finish` and `milestone pr`, where each new `Reviewed-Head` round restarts the count.
- **FR-013**: Zero new Nx projects and zero new third-party runtime or root dependencies MAY be added; all static lint rules and fitness functions MUST live inside `tools/lint` (`tools-lint`), `tools/review` (`tools-review`), and `.agents/hooks/`.
- **FR-014**: `tools/lint` MUST enable built-in Rung 3a rules at `error` severity: `linterOptions.noInlineConfig: true`, `import-x/no-default-export` (exempting `**/*.config.ts` and generator config templates), `curly: ['error', 'all']` (with mechanical AST `eslint --fix` applied across workspace source), `@typescript-eslint/consistent-type-assertions` (`assertionStyle: 'as'`, `objectLiteralTypeAssertions: 'never'`), and `@typescript-eslint/switch-exhaustiveness-check` (in `typed-config.ts`).
- **FR-015**: `tools/lint` MUST implement and unit-test custom Rung 3b AST rule `upper-case-constants` enforcing `UPPER_CASE` on module-level read-only primitive, `as const` object-literal, array, `Map`, and `Set` constants across full scope (including option registries and `*MESSAGE_KEYS` / `*MESSAGES`, excluding functions, classes, components, hooks, and runtime builder calls).
- **FR-016**: `tools/lint` MUST implement and unit-test custom Rung 3b AST rule `no-cross-project-reexport` banning `export ... from '<other-workspace-project>'` across workspace projects, exempting third-party type facades in `tools/*` and resolving or narrowly scoping `src/schema/index.ts` Drizzle/schema-DSL entry points after empirical `tools-schema` table-discovery verification.
- **FR-017**: `tools/lint` MUST implement and unit-test custom Rung 3b AST rule `no-refactor-alias` banning bare type aliases (`type Y = X`), workspace export renames (`export { X as Y }`), and workspace import renames (`import { X as Y }`), exempting third-party symbol collision renames, `**/generated/**` option imports, `z.infer`/`z.input`/`z.output`, and `keyof typeof`.
- **FR-018**: `tools/lint` MUST implement and unit-test custom Rung 3b AST rule `no-filler-suffixes` banning TypeScript identifier suffixes `*Entry`, `*Data`, `*Info`, `*Helper`, `*Manager`, `*Util`, `*Spec`, `*Parts`, non-React `*Component` outside external A2UI wire properties, and standalone `Model` (leaving `*Item` collection-member nouns allowed at Rung 3 and vacuous `*Item` reviewable at Rung 6).
- **FR-019**: `tools/lint` MUST implement and unit-test custom Rung 3b AST rule `interface-hygiene` enforcing `readonly` on interface/object-type properties and array/tuple property types (`contracts/enforcement-matrix.md`; JSDoc/`@example` and member-ordering checks dropped by owner decision).
- **FR-020**: `tools/lint` MUST implement and unit-test custom Rung 3b AST rule `role-layout-and-filename` enforcing primary-export filename matching (`kebab-case.ts`, `PascalCase.tsx` components, `<Name>Icon.tsx` icons per amended ADR 0050), at most one exported function per module under `functions/`, prohibition of `src/classes/` folders, prohibition of `*.unit.{ts,tsx}` filenames inside `mocks/`, and prohibition of barrel index test files (`index.unit.*` / `index.test.*`, since `index.ts` is barrel-only).
- **FR-021**: `tools/lint` MUST implement and unit-test custom Rung 3b AST rule `no-option-branching` flagging `if`/`else`, `switch`, or ternary branching on registered option selection-key literals outside composition modules and concrete option folders, while permitting exhaustive data-conversion switches over fixed contract variants inside a single option.
- **FR-022**: `tools/lint` MUST add three Rung 4 fitness unit tests (`node --test`): `entry-point-symbols.unit.ts` (TypeScript Compiler API exported symbol uniqueness across consumable workspace project entry points in `libs/**`, `packages/**`, `tools/**` `package.json` `exports`, with an auto-pruning legacy allowlist for any deferred Batch G (#19) collisions), `deep-imports.unit.ts` (locking `tools/lint/src/configs/create-config.ts:92-111`), and `project-edges.unit.ts` (comparing workspace dependencies between projects, excluding edges to `tools-*`, against a checked-in approved list and failing on any unlisted edge or stale entry), and update `tools/lint/package.json` `nx.targets.unit.inputs` so entry-point and manifest edits invalidate cache.
- **FR-023**: Pre-existing violations of new Rung 3 rules on untouched `main` files outside Spec 016's scope MUST be recorded at `error` severity via ESLint 10's native `--suppress-rule` / `--suppress-all` (`eslint-suppressions.json` / `eslint-typed-suppressions.json`, ADR 0080) and linked to Batch G code hygiene (#19) or legacy file-rename cleanup (#125), maintaining zero lint warnings at every commit.
- **FR-024**: Phase 6 MUST validate all 23 paused Wave 2 audit BOM items (`R1`–`R2`, `A1`–`A7`, `N1`–`N7`, `H1`–`H7`) against the active Rung 3 and Rung 4 gates (marking items relying on dropped checks `"not enforced, owner decision"`) and update only facts that changed in touched project `README.md` files, `docs/competencies.md`, and `docs/README.md` (with no new or re-uploaded Mermaid diagrams).

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the 6 configured AI coding and review consumers (Antigravity, Claude Code, Grok CLI, Cursor, Greptile, and `critique-run`) resolve shared standing rules from the single tracked file `docs/ai-workflow/standing-rules.md` with 0 duplicated rule copies in `.greptile/rules.md`, `.grok/`, or `.claude/`.
- **SC-002**: 100% of the 18 audited doc/config conflicts (`K1`–`K18`) and 100% of the 120 legacy memory topic files (`78 A / 16 B / 20 C / 6 D`) are reconciled, with 0 machine-private or personal details (`D`-class) committed to tracked repository files.
- **SC-003**: `bash .agents/hooks/tests/run.sh` passes 100% of existing and new test cases covering Antigravity, Claude Code, and Grok CLI payloads, `SessionStart` reply formats, 3-agent `Ring:` unanimous closure, legacy 2-agent `R = 1` closure, `100+` numeric turn sorting, and the 8 pre-PR guard cases in `contracts/exchange-ring.md` §4 item 5.
- **SC-004**: Every new Rung 3a, Rung 3b, and Rung 4 gate in `tools-lint` ships with automated positive and negative `node --test` unit tests (`pnpm nx:ci run tools-lint:unit --skip-nx-cache` passing 100%).
- **SC-005**: Full workspace verification (`pnpm nx:ci affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache`, `pnpm nx:ci run-many -p tools-lint -t unit check-links knip --skip-nx-cache`, and `bash .agents/hooks/tests/run.sh`) passes with 0 lint warnings and 0 type errors.
- **SC-006**: 100% of the active syntactic/structural defects in the paused 23-item Wave 2 audit BOM are proven to trigger their corresponding Rung 3 or Rung 4 error when unsuppressed, with a complete 23-row verification matrix recorded before Spec 016 closes (items relying on dropped checks marked `"not enforced, owner decision"`).
- **SC-007**: Zero new Nx workspace projects and zero new npm dependencies are introduced (`pnpm-lock.yaml` unchanged).

---

## Assumptions

- Developers and CI run on POSIX-compatible environments (Linux, macOS, WSL2, and GitHub Actions `ubuntu-latest`) where Git tracks and resolves POSIX directory symlinks (`.claude/skills -> ../.agents/skills`); native Windows Git users set `git config core.symlinks true` as documented in `quickstart.md`.
- Retiring local untracked files inside `~/.claude/projects/<project>/memory/` and updating `~/.gemini/GEMINI.md` are local developer-environment post-steps executed after Phase 2 lands on git-tracked files, never tracked as repository commits (`AGENTS.md` §4).
- Paused branch `issue/19-wave-2-runtime-agnostic` (`9d8b68e`) remains untouched during Spec 016; Phase 6 validates Wave 2's 23 BOM patterns via read-only inspection or an owner-approved temporary worktree/fixture suite without modifying the paused branch until Spec 016 merges to `main`.

---

## Terms

- **Enforcement Ladder (`Rung 1`–`Rung 7`):** the seven-level hierarchy ordering engineering rule enforcement from compile-time structure (`Rung 1`) and `tsc` (`Rung 2`), through `tools-lint` static AST gates (`Rung 3`), automated fitness tests (`Rung 4`), `.agents/hooks/` (`Rung 5`), three-agent adversarial review (`Rung 6`), up to explicit owner decision (`Rung 7`), written as `now -> target` so unbuilt gates are never claimed as active.
- **Fitness function:** a deterministic automated test or static rule (backed by its own regression tests) continuously verifying an architectural invariant such as workspace entry-point symbol uniqueness or layer boundary direction.
- **Refactor alias:** a second identifier kept for an existing workspace symbol (`type Y = X`, or workspace `import/export { X as Y }`) instead of updating call sites directly.
- **Standing rules home (`docs/ai-workflow/standing-rules.md`):** the single tracked Markdown file consolidating the Shared Engineering Dictionary, 10 Core Pillars, and shared standing rules loaded across all six coding and review tools.
- **Three-agent ring (`Ring: gemini claude grok`):** the modulo-3 file-watched adversarial review protocol requiring three consecutive `Status: agreed` turns from all three distinct participants to close.

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and workflow terms in [AI-assisted workflow](../../docs/ai-workflow/README.md#terms).
