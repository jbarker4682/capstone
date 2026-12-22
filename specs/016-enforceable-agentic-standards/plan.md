# Implementation Plan: Enforceable Agentic Standards (Spec 016)

**Branch**: `016-enforceable-agentic-standards` | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `specs/016-enforceable-agentic-standards/spec.md`, backed by [research.md](research.md), [quickstart.md](quickstart.md), and [contracts/](contracts/).

---

## Plain-Language Overview

- **Unifying engineering language and governance (Phases 1–2):** Establishes one shared engineering dictionary, ten foundational design pillars, and one central rules document so every AI coding assistant and automated code reviewer in the repository evaluates designs and pull requests using identical concepts rather than relying on one assistant's private notes. Demonstrates enterprise AI governance, architectural clarity, and single-source-of-truth platform design.
- **Automating multi-model adversarial collaboration (Phase 3):** Upgrades the local workflow guardrails so three independent AI models trade structured review turns automatically, block premature code edits until all three explicitly agree, and apply identical safety boundaries regardless of which command-line assistant is running. Demonstrates fault-tolerant multi-agent orchestration and defense-in-depth engineering controls.
- **Shifting quality checks left into automated static analysis (Phases 4–5):** Embeds naming consistency, package encapsulation, immutability, workspace-wide symbol uniqueness, and approved project-dependency edge checks directly into the existing linter and automated test suite—blocking new defects immediately while tracking older untouched files cleanly for scheduled cleanup. Demonstrates static code analysis, architectural fitness functions, and sustainable technical-debt management.
- **Proving effectiveness against real refactoring findings (Phase 6):** Tests the active automated checks against twenty-three real findings recorded during recent refactoring work and updates only the repository documentation facts that changed. Demonstrates empirical validation and continuous engineering improvement.

---

## Summary

Eliminate cross-tool agent-rule drift and manual prompt reliance by:
1. Amending the Capstone Constitution (`v2.10.0 -> v2.11.0`) in Phase 1 and adding two ADR amendment records:
   - `ADR 0107` amends `0050` (React and icon file names);
   - `ADR 0108` amends `0021`, `0059`, `0060`, and `0066` (Gemini-led phase plans, 2-agent step execution, and the pre-PR Gemini + Grok branch review before `milestone pr`) (`FR-004`–`FR-006`).

   Then consolidating the locked 7-Rung Enforcement Ladder, 25-Term Shared Engineering Dictionary, 10 Core Pillars, and `78` shared standing rules into `docs/ai-workflow/standing-rules.md` and `docs/ai-workflow/owner-communication.md`, loaded from one canonical file across Antigravity, Claude Code CLI, Grok CLI, Cursor, Greptile (which also loads `constitution.md` and gets a PR-scoped Rung 6 + ADR 0080 suppression directive), and `tools-review` (`critique-run`), while unifying the `14` shared workflow skills under `.agents/skills/` (`FR-001`–`FR-008`, [contracts/standing-rules-home.md](contracts/standing-rules-home.md)).
2. Upgrading `.agents/hooks/{lib,gov,gate-open,approval,session-handoff}.sh` and adding `<repo>/.grok/hooks/capstone.json` so all three CLI harnesses enforce identical `PreToolUse` guards, single-injection `SessionStart` envelopes (`injectSteps` for Antigravity, `{"systemMessage":"..."}` for Grok CLI, `@`-include for Claude Code), numerically sorted `100+` multi-digit turn numbers, `Ring:`-aware three-agent unanimous closure, and the Rung 5 `gate-open.sh` guard that refuses `gh pr create` until the branch's own `reviews/pre-pr-review/` closes with `Reviewed-Head` matching `HEAD` (`FR-009`–`FR-012`, [contracts/exchange-ring.md](contracts/exchange-ring.md)).
3. Extending existing `tools/lint` (`tools-lint`, zero new Nx projects or npm dependencies) with five built-in Rung 3a gates (`noInlineConfig`, `import-x/no-default-export`, `curly` + mechanical `eslint --fix`, non-`as const` assertion enforcement, and `switch-exhaustiveness-check`), seven custom Rung 3b AST rules (`capstone/*`, with `interface-hygiene` checking `readonly` only and `role-layout-and-filename` banning barrel `index.unit.*`/`index.test.*` files), three Rung 4 fitness suites (`entry-point-symbols.unit.ts` using the TypeScript Compiler API, `deep-imports.unit.ts`, and `project-edges.unit.ts`), and ADR 0080 `eslint-suppressions.json` / `eslint-typed-suppressions.json` baselines, verified against all 23 paused Wave 2 audit BOM items (`FR-013`–`FR-024`, [contracts/enforcement-matrix.md](contracts/enforcement-matrix.md)).

---

## Architecture & Enforcement Flows

### Shared Rules Loaders & 7-Rung Enforcement Architecture

[View in Mermaid Chart](https://mermaid.ai/d/b595a5fc-d6c2-43d5-90e3-24bf3c659b3d)

```mermaid
flowchart LR
  subgraph CANON["Canonical Shared Rules & Docs"]
    SR["docs/ai-workflow/standing-rules.md (Ladder, Dictionary, 10 Pillars, 73 Rules)"]
    OC["docs/ai-workflow/owner-communication.md (Reporting Card & Terminal Layout)"]
    AG["AGENTS.md (Operating Contract & 0.0 / 0.0a)"]
    SK[".agents/skills/* (Unified Workspace & Workflow Skills)"]
  end

  subgraph LOADERS["Six One-Inode Consumers"]
    AGY["Antigravity (.agents/hooks/session-handoff.sh injectSteps)"]
    CC["Claude Code (CLAUDE.md @-includes + .claude/skills symlink)"]
    GRK["Grok CLI (.grok/hooks/capstone.json systemMessage)"]
    CUR["Cursor (.cursor/rules/standing-rules.mdc pointer)"]
    GRP["Greptile (.greptile/files.json + PR-scoped rules.md)"]
    REV["tools-review (tools/review/src/critique.ts critique-run bundle)"]
  end

  subgraph GATES["Lowest-Rung Deterministic Gates"]
    R3A["tools-lint Rung 3a (tools/lint/src/configs/create-config.ts & typed-config.ts)"]
    R3B["tools-lint Rung 3b (tools/lint/src/standards/rules/*.ts Custom AST)"]
    R4["tools-lint Rung 4 (tools/lint/src/standards/tests/entry-point-symbols.unit.ts)"]
    R5["Agent Hooks Rung 5 (.agents/hooks/lib.sh, gov.sh, gate-open.sh, approval.sh)"]
  end

  SR --> AGY
  SR --> CC
  SR --> GRK
  SR --> CUR
  SR --> GRP
  SR --> REV
  OC --> AG
  SK --> AGY
  SK --> CC
  SK --> GRK
  SR --> R3A
  R3A --> R3B
  R3B --> R4
  R4 --> R5
```

### Three-Agent Ring Rotation & `gate-open.sh` Unanimous Closure

[View in Mermaid Chart](https://mermaid.ai/d/546d3cd5-a9ee-4ae9-89b0-3859c4452cfd)

```mermaid
flowchart TD
  CH["$GOV_DIR/specs/016-.../reviews/#lt;topic#gt;/ (00-charter.md or 01-gemini.md with Ring: gemini claude grok)"]
  T1["Turn N%3==1: Gemini writes .NN-gemini.md.tmp -> mv NN-gemini.md (watches N+2)"]
  T2["Turn N%3==2: Claude writes .NN-claude.md.tmp -> mv NN-claude.md (watches N+2)"]
  T3["Turn N%3==0: Grok writes .NN-grok.md.tmp -> mv NN-grok.md (watches N+2)"]
  GO{".agents/hooks/gate-open.sh waiting() numeric 10# sort"}
  OPEN["Gate OPEN (turns scope): blocks non-turn repo & $GOV_DIR edits/commits"]
  CLOSED["Gate CLOSED: last 3 non-00 turns all Status: agreed from 3 distinct Ring members (or newest Status: moved / *-owner.md)"]
  APP[".agents/hooks/approval.sh check (requires owner approve #lt;code#gt; record for repo edits)"]

  CH --> T1
  T1 --> T2
  T2 --> T3
  T3 --> GO
  GO -- "your-turn, needs-owner, or < 3 distinct agreed" --> OPEN
  OPEN -. "next ring turn" .-> T1
  GO -- "3/3 distinct Status: agreed" --> CLOSED
  CLOSED --> APP
```

---

## Technical Context

- **Language/Version**: TypeScript 6.0.2 (`strict`, `erasableSyntaxOnly`, ESM), Node.js 24, Bash (`.agents/hooks/*.sh`).
- **Primary Dependencies**: Zero new npm dependencies added (`pnpm-lock.yaml` unchanged). Uses existing `tools-lint` dependencies (`eslint ^10`, `typescript-eslint ^8`, `eslint-plugin-import-x`, `@nx/devkit`, `@nx/eslint-plugin`, `typescript 6.0.2`), `tools-review` dependencies, and `jq` / `sha256sum` / `git` in `.agents/hooks/`.
- **Storage**: N/A (tracked Markdown/JSON config files in `capstone`; working review records in private `$GOV_DIR` Git repository).
- **Testing**:
  - `tools-lint`: Node.js built-in test runner (`node --test`, `tools/lint/src/**/*.unit.ts`) + `tools-lint:check-links` + `tools-lint:knip`.
  - `tools-review`: Vitest unit (`tools/review/src/**/*.unit.ts`) and functional (`tools/review/tests/functional/*.test.ts`) suites.
  - `.agents/hooks/`: Bash regression test suite (`bash .agents/hooks/tests/run.sh`).
- **Target Platform**: Linux, macOS, WSL2, and GitHub Actions (`ubuntu-latest`) developer/CI environments.
- **Project Type**: Monorepo tooling & AI-governance enhancement inside existing `tools/lint`, `tools/review`, `.agents/`, `.grok/`, `.cursor/`, `.greptile/`, and `docs/ai-workflow/`.
- **Performance Goals**: Custom Rung 3b rules execute purely on `TSESTree` syntax inside `eslint.js` without invoking TypeScript's `TypeChecker`, adding `< 150 ms` per project lint run; Rung 4 symbol-collision fitness test builds one shared `ts.Program` across consumable entry points in `< 5 s`.
- **Constraints**: Zero new Nx projects; zero new npm dependencies; zero new lint warnings (`AGENTS.md` §5 — all new lint rules run at `error` severity paired with ADR 0080 `eslint-suppressions.json` / `eslint-typed-suppressions.json` for untouched legacy files); zero personal or machine-private data (`D`-class memory items) in tracked files.
- **Scale/Scope**: 49 Nx workspace projects (`679` production/tooling `.ts`/`.tsx` files), `120` legacy memory topic files audited, `18` doc/config conflicts reconciled, `6` AI consumer loaders unified, `12` new/activated Rung 3 rules + `3` Rung 4 fitness suites + `5` upgraded Rung 5 hook scripts.

---

## Constitution Check

*GATE: Evaluated against `.specify/memory/constitution.md` (v2.10.0). Per Governance (`constitution.md:204`), Principle VII is checked first.*

- **Principle VII — Pluggable by Injection (Checked First — PASS):**
  - Spec 016 directly strengthens Principle VII by adding Rung 3 AST enforcement (`capstone/no-option-branching`, `capstone/upper-case-constants` for `UPPER_CASE` option registries) and codifying the injection boundary (`K3`) in `AGENTS.md` §0.0 and `docs/ai-workflow/standing-rules.md`.
  - Inside `tools/lint`, ESLint's flat-config plugin rule table (`capstonePlugin.rules`) registers independent rule modules keyed by rule ID (`upper-case-constants`, `no-cross-project-reexport`, etc.) with zero branching in generic ESLint runner plumbing (`tools/lint/bin/eslint.js`).
  - Inside `.agents/hooks/lib.sh` and `session-handoff.sh`, normalizing the three fixed local CLI harness wire envelopes (`agy`, `grok`, `claude` JSON/text protocol adapters in a 90-line POSIX shell helper) is fixed input/output envelope conversion (`AGENTS.md` §0.0: data conversion over fixed wire variants), with one shared guard implementation per hook script (ADR 0058).
- **Principle I — Monorepo Discipline (PASS):** Zero new workspace projects; zero Nx plugins or executors; existing `scope:tooling`, `type:tool`, `runtime:node` tags on `tools-lint` and `tools-review` preserved; locks entry-point consumption and bans cross-project workspace re-exports at Rung 3 and Rung 4.
- **Principle II — Tooling Through Tool Projects (PASS):** All static rules and TypeScript Compiler API fitness tests live inside `tools/lint`; critique bundle updates live inside `tools/review`; root `package.json` holds only `nx` and `typescript`; zero tooling code enters runtime app bundles.
- **Principle III — Test-Backed Changes (PASS):** Every new Rung 3 rule, Rung 4 fitness test, `tools-review` bundle/uncommitted check, and `.agents/hooks/` change ships with unskipped automated unit, functional, or shell regression tests (`SC-003`, `SC-004`).
- **Principle IV — Strict, Minimal TypeScript (PASS):** Enforces `noInlineConfig: true` (banning `eslint-disable`), `import-x/no-default-export`, `curly`, non-`as const` cast detection, `readonly` interface hygiene, and entry-point-only exports. Phase 1 `T001` amends Principle IV (`:83`) via `/speckit-constitution` (`constitution.md:198-203`) to record the owner-approved per-property multi-line JSDoc + `@example` carve-out (`K16`). Pre-existing legacy violations use ESLint 10's ADR 0080 suppressions files (`AGENTS.md` §4 `Never` exception).
- **Principle V — Accessible UI & Bounded AI Integration (PASS):** Phase 1 `T001` executes the formal `/speckit-constitution` amendment (`v2.10.0 -> v2.11.0`, owner decision `Q1`) adding `docs/ai-workflow/standing-rules.md` to `critique-run`'s authorized bundle list (`:99-110`) **before** Phase 2 `T007` modifies `tools/review/src/critique.ts`. `consult-run.ts` remains strictly `consult.json` `scope`-driven, and all model/reviewer outputs remain untrusted data.
- **Principle VI — Auditable by Default (PASS):** All Stage 1 and Stage 2 review turns and critique records are archived in `$GOV_DIR` with `Capstone-Commit` trailers; `critique-run` refuses uncommitted `standing-rules.md` edits so recorded commit SHAs match exact bundled inputs.
- **Governance (PASS):** Conflicts `K13` and `K16` between `constitution.md` and `AGENTS.md`/standing rules are explicitly flagged and resolved via `/speckit-constitution` with a Sync Impact Report in Phase 1 `T001` (`constitution.md:198-203`).

---

## Project Structure

### Documentation (this feature)

```text
specs/016-enforceable-agentic-standards/
├── spec.md                              # Feature specification (US1-US4, FR-001..024, SC-001..007)
├── plan.md                              # This implementation plan
├── research.md                          # Stage 1 foundation, K1-K18 audit, 120-file memory table, blast radius
├── quickstart.md                        # Local CI=true verification & Wave 2 recall proof runbook
├── contracts/
│   ├── standing-rules-home.md           # docs/ai-workflow/standing-rules.md schema, 6 loaders, .agents/skills/
│   ├── enforcement-matrix.md            # Rung 3a/3b AST rules, Rung 4 TS API symbol test, ADR 0080 rollout
│   └── exchange-ring.md                 # 3-agent Ring: protocol, 100+ numeric sort, Grok 1.0.112 hook contract
└── tasks.md                             # Dependency-ordered tasks across Phases 1-6 (T001-T021)
```

### Source Code & Configuration Touched (repository root)

```text
.specify/memory/constitution.md          # Phase 1 (T001): v2.11.0 amendment (K13, K16, Q1)
docs/
├── README.md                            # Phase 6 (T020): snapshot counts if affected
├── competencies.md                      # Phase 6 (T020): enforceable standards & multi-agent governance rows
├── adrs/
│   ├── README.md                        # Phase 1 (T002, T002a): counts 12 -> 13 and 21 -> 22, rows 0107 and 0108
│   ├── workspace-and-boundaries-000.md  # Phase 1 (T002): 0107 row and effective rule
│   ├── ai-assisted-workflow-000.md      # Phase 1 (T002a): 0108 row and effective rule
│   └── records/
│       ├── workspace-and-boundaries/
│       │   ├── 0050-file-names-follow-primary-export.md  # Phase 1 (T002): status "Accepted; amended by 0107"
│       │   └── 0107-react-component-and-icon-filenames.md  # Phase 1 (T002): NEW, PascalCase.tsx & <Name>Icon.tsx (Q2)
│       └── ai-assisted-workflow/
│           ├── 0021, 0059, 0060, 0066 records  # Phase 1 (T002a): status "amended by 0108"
│           └── 0108-gemini-led-phase-plans-and-pre-pr-branch-review.md  # Phase 1 (T002a): NEW workflow record
└── ai-workflow/
    ├── standing-rules.md                # Phase 2 (T003): NEW canonical dictionary, 10 pillars, 73 rules
    ├── owner-communication.md           # Phase 2 (T004): K17 push rule + terminal layout sections
    ├── agent-exchange.md                # Phase 2 (T004): K9 3-agent ring & 4-turns/agent/stage cap
    ├── process.md                       # Phase 2 (T004): 3-agent Phase 0 authoring flow
    └── README.md                        # Phase 2 (T004): standing-rules.md hub link & terms

AGENTS.md                                # Phase 2 (T004): 0.0a minimalism (Q8), K1-K5, K11, K14-K16, skills paths
CLAUDE.md                                # Phase 2 (T006): @AGENTS.md + @docs/ai-workflow/standing-rules.md
.claude/skills                           # Phase 2 (T005): relative POSIX symlink -> ../.agents/skills
.agents/
├── skills/                              # Phase 2 (T005): unified home for Nx + 14 workflow skills (skills.json deleted)
└── hooks/
    ├── lib.sh                           # Phase 3 (T008): AGENT=agy|grok|claude, GROK_WORKSPACE_ROOT, tool/path map
    ├── gov.sh                           # Phase 3 (T010): 2+ digit turn prefix validation
    ├── gate-open.sh                     # Phase 3 (T010): Ring:-aware R-turn closure & numeric 10# turn sort
    ├── approval.sh                      # Phase 3 (T010): 2+ digit turn plan discovery
    ├── session-handoff.sh               # Phase 3 (T009): 0.0a card bullet + per-harness standing-rules injection
    └── tests/run.sh                     # Phase 3 (T011): Grok CLI, 3-agent ring & 100+ turn regression tests
.grok/hooks/capstone.json                # Phase 3 (T009): NEW Grok-native SessionStart (new|load) & Pre/PostToolUse hooks
.cursor/rules/standing-rules.mdc         # Phase 2 (T006): NEW 3-line pointer to docs/ai-workflow/standing-rules.md
.greptile/
├── files.json                           # Phase 2 (T006): adds constitution.md and docs/ai-workflow/standing-rules.md
└── rules.md                             # Phase 2 (T006): ~8-line PR-scoped Rung 6 + ADR 0080 suppression directive

tools/
├── review/
│   ├── README.md                        # Phase 6 (T020): diagram & Competencies update
│   ├── src/critique.ts                  # Phase 2 (T007): bundle standing-rules.md + uncommitted() check
│   ├── src/critique.unit.ts             # Phase 2 (T007): unit tests
│   └── tests/functional/critique.test.ts# Phase 2 (T007): functional tests
└── lint/
    ├── README.md                        # Phase 6 (T020): diagram & Competencies update
    ├── package.json                     # Phase 5 (T018): unit target entry-point inputs
    └── src/
        ├── configs/
        │   ├── create-config.ts         # Phases 4-5 (T012, T017): Rung 3a rules + capstone/* plugin wiring
        │   ├── typed-config.ts          # Phase 4 (T012): switch-exhaustiveness-check
        │   └── tests/*.unit.ts          # Phase 4 (T012): config assertions
        └── standards/
            ├── plugin.ts                # Phase 5 (T017): internal capstone ESLint flat-config plugin
            ├── rules/
            │   ├── upper-case-constants.ts
            │   ├── no-cross-project-reexport.ts
            │   ├── no-refactor-alias.ts
            │   ├── no-filler-suffixes.ts
            │   ├── interface-hygiene.ts
            │   ├── role-layout-and-filename.ts
            │   └── no-option-branching.ts
            └── tests/
                ├── upper-case-constants.unit.ts
                ├── no-cross-project-reexport.unit.ts
                ├── no-refactor-alias.unit.ts
                ├── no-filler-suffixes.unit.ts
                ├── interface-hygiene.unit.ts
                ├── role-layout-and-filename.unit.ts
                ├── no-option-branching.unit.ts
                ├── entry-point-symbols.unit.ts
                ├── deep-imports.unit.ts
                ├── project-edges.unit.ts
                └── wave-2-bom-recall.unit.ts
```

**Structure Decision**: Extend existing `tools/lint` (`src/configs/` and a new internal `src/standards/` folder), `tools/review` (`src/critique.ts`), `.agents/{hooks,skills}/`, `.grok/hooks/`, `.cursor/rules/`, `.greptile/`, and `docs/ai-workflow/` with zero new workspace projects (`Pillar 5`).

---

## Implementation Phases Summary

1. **Phase 1 — Foundational Governance & ADR Amendments (`T001`, `T002`, `T002a`):** Ratify Constitution v2.11.0 (`/speckit-constitution`) and add two ADR amendment records in dedicated procedural changes:
   - `ADR 0107` amends `0050` (`PascalCase.tsx` components, `<Name>Icon.tsx` icons).
   - `ADR 0108` amends `0021`, `0059`, `0060`, and `0066` (Gemini-led phase plans, `phase-<N>-execution` step pairs, `milestone finish` -> `pre-pr-review` -> `milestone pr`).
2. **Phase 2 — Single Shared Rules Home, Doc Reconciliation & Skills Unification (`T003`–`T007`):** Publish `docs/ai-workflow/standing-rules.md`, then:
   - resolve `K1`–`K18` and record the `ADR 0108` workflow across `AGENTS.md` and `docs/ai-workflow/*.md`;
   - consolidate `.agents/skills/` with `.claude/skills -> ../.agents/skills`, adding `milestone finish` stopping before the PR and the new `milestone pr`;
   - wire the `CLAUDE.md`, Cursor and Greptile loaders, with Greptile loading `constitution.md` plus the PR-scoped directive;
   - update `tools/review/src/critique.ts`.
3. **Phase 3 — Three-Agent Ring Gate & Harness-Agnostic Hooks (`T008`–`T011`):** Upgrade `.agents/hooks/{lib,gov,gate-open,approval,session-handoff}.sh` (including the `gh pr create` pre-PR guard), add `.grok/hooks/capstone.json`, and expand `.agents/hooks/tests/run.sh` (including the 8 pre-PR guard cases).
4. **Phase 4 — Built-In Rung 3a Static Lint Gates & Mechanical `curly` Autofix (`T012`–`T013`):** Activate `noInlineConfig`, `import-x/no-default-export`, `curly` (with mechanical `eslint --fix`), non-`as const` assertion checking, and `switch-exhaustiveness-check`.
5. **Phase 5 — Custom Rung 3b AST Rules & Rung 4 Entry-Point Symbol Fitness Suite (`T014`–`T018`):** Implement and unit-test all seven `capstone/*` AST rules (`interface-hygiene` checking `readonly` only; `role-layout-and-filename` including `no-barrel-index-tests`) and `entry-point-symbols.unit.ts` / `deep-imports.unit.ts` / `project-edges.unit.ts`, establishing ADR 0080 `eslint-suppressions.json` baselines for untouched legacy packages.
6. **Phase 6 — Wave 2 Audit BOM Recall Validation & Documentation Close-Out (`T019`–`T021`):** Prove recall across the active Wave 2 BOM checks (marking dropped checks `"not enforced, owner decision"`), update only the facts that changed in `tools/lint` and `tools/review` READMEs, `docs/competencies.md`, and `docs/README.md` (with no new or re-uploaded Mermaid diagrams), and run full local `CI=true` verification. Then close Phase 6 with `milestone finish`, run Spec 016's own `reviews/pre-pr-review/` (`Reviewed-Head` equal to `HEAD`), and open the PR with `milestone pr`.

---

## Complexity Tracking

No Constitution violations exist; zero complexity exemptions are required.

---

## Plain-Language Overview (Recap)

- **Unifying engineering language and governance (Phases 1–2):** Gives every AI coding assistant and automated code reviewer one shared vocabulary, ten core engineering pillars, one shared rules home, and one unified workflow-skills directory, showcasing AI platform governance and single-source-of-truth design.
- **Automating multi-model adversarial collaboration (Phase 3):** Ensures three distinct AI models cross-examine designs automatically and hold edits gated until unanimous agreement across every local CLI assistant, showcasing resilient multi-agent workflow engineering.
- **Shifting quality checks left into automated static analysis (Phases 4–5):** Turns naming, boundary, immutability, project-dependency, and symbol-uniqueness standards into fast, deterministic linter and compiler checks, showcasing static analysis and architectural fitness functions.
- **Proving effectiveness against real refactoring findings (Phase 6):** Verifies the active automated gates against real findings from recent refactoring work and updates only the repository documentation facts that changed, showcasing empirical quality engineering.

---

## Terms

- **Dual-pass lint (`eslint` + `eslint-typed`):** `tools-lint`'s split between fast AST-only linting (`lint` target, `eslint-suppressions.json`) and type-checked linting (`typecheck` target, `eslint-typed-suppressions.json`).
- **One-inode loader:** a tool reference (`@`-include, `SessionStart` injection, `files.json` entry, pointer rule, or symlink) reading `docs/ai-workflow/standing-rules.md` directly without duplicating rule text.

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and workflow terms in [AI-assisted workflow](../../docs/ai-workflow/README.md#terms).
