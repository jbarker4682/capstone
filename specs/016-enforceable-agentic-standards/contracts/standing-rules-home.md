# Contract: Single Shared Read-Write Rules Home & Consumer Loaders

**Feature**: `016-enforceable-agentic-standards` | **Implements**: `FR-001`–`FR-008`, `K1`–`K9`, `K11`–`K18`

---

## 1. Canonical File Layout & Division of Responsibility

To satisfy Pillar 4 (One Source of Truth per Fact) without bloating the always-on operating contract:

1. **`AGENTS.md` (Root Operating Contract — always auto-loaded):**
   - Retains Section 0 Hard Rules (expanded with `0.0` injection boundary `K3`, `0.0a` minimalism hard rule `Q8`/`K7`, `0.1` relayed-decision vs. edit-approval sentence `K14`, and `0.2` own-branch target-failure fix bounds `K5`), Section 1 Repo Shape, Section 2 Commands (`pnpm nx:local` / `pnpm nx:ci`, `K1`), Section 3 Workflow (`3.1` Gemini, Claude Code, and Grok CLI roles `K11`, plus rescued `graphify-first` grep-scope/refresh/sub-agent lines), Section 4 Autonomy & Governance (with `3.1` and the milestone workflow in `4` recording `ADR 0108`: Gemini authors Phase 0 and leads every phase plan `reviews/phase-<N>-plan/01-gemini.md` in `Ring: gemini claude grok`; after owner approval Gemini delegates the approved steps to Claude Code in `reviews/phase-<N>-execution/`; after `milestone finish`, Gemini and Grok CLI review the whole branch in `reviews/pre-pr-review/`, and only then does `milestone pr` open the pull request; `contracts/exchange-ring.md` §1.3), Section 5 Definition of Done (`pnpm nx:local` / `pnpm nx:ci`, `K1`), Section 6 Code Conventions summary (`K2` `*.config.ts` default-export exemption, `K15` `mocks/*.mock.ts` rule, `K16` per-property JSDoc carve-out) pointing down to `docs/ai-workflow/standing-rules.md`, Sections 7–10, and the updated Control Surface Map (`.agents/skills/`, `.grok/hooks/capstone.json`, `docs/ai-workflow/standing-rules.md`).
2. **`docs/ai-workflow/standing-rules.md` (Canonical Shared Engineering Dictionary, Pillars & Standing Rules — target ~16 KB):**
   - **Section 1 — The 7-Rung Enforcement Ladder:** verbatim locked Stage 1 text (`now -> target`).
   - **Section 2 — Shared Engineering Dictionary & Controlling Interpretation Rule:** verbatim locked 25-term Stage 1 dictionary (including the owner-approved `D1` `*Item` collection-member clause) and Controlling Rule (*"Where a pillar states a rule in short form and a dictionary entry states it in full, the dictionary entry is the rule"*).
   - **Section 3 — Standing Rules by Core Pillar (Pillars 1–10):** consolidates the `73` engineering/workflow A-class memory rules (`research.md` §3.1) plus `.greptile/rules.md` conventions. Every rule entry follows one compact 3-part schema:
     - **Rule:** one imperative statement in unambiguous Capstone vocabulary.
     - **Why:** one sentence explaining the defect class prevented.
     - **Gate:** `Rung <now> -> <target>` naming the exact compiler flag, `tools-lint` rule ID (`capstone/<rule>` or ESLint core/plugin rule), fitness test path, or `.agents/hooks/<script>.sh` guard.
   - **Bottom `## Terms` / Link:** one-sentence link to `docs/glossary.md` and `docs/ai-workflow/README.md#terms` (`AGENTS.md` §5).
3. **`docs/ai-workflow/owner-communication.md` (Owner Reporting Card, Pushes & Terminal Layout Contract):**
   - Retains Gates, Reporting Card, Plans, Finding Triage Rule, and Contention Records.
   - Resolves `K17`: one phone push whenever an agent stops to wait on an owner question or approval (not only after multi-minute runs), with plain-ASCII `notify` titles (HTTP latin-1 header).
   - Absorbs the `5` communication/layout A-class files (`message-layout-rules`, `cursor-wsl-lowercase-uri`, `remote-control-iphone`, `decision-recaps`, `inline-term-explanations`): plain-text relative `path:line` terminal links (no `file://` OSC 8 links), phone-scannable self-contained questions (`approve <code>` works from phone; hold `!` shell commands until terminal), and per-harness Markdown rendering sections (`Shared`, `Claude Code CLI`, `Antigravity CLI`, `Grok CLI`).

---

## 2. `AGENTS.md` Section `0.0a` Minimalism Hard Rule (`Q8` / `K7`)

Inserted immediately after `0.0 Pluggable by injection (first rule)` in `AGENTS.md` (and summarized in the `SessionStart` rules card in `.agents/hooks/session-handoff.sh`):

- **Fewest projects, files, types, and properties:** build the smallest shape that satisfies current requirements without sacrificing cohesion (extend first, modify pre-live second, add only third). Ask before creating any new Nx project; keep features as folders inside their owning page or app until a second consumer exists (ADR 0025/0026).
- **Zero speculative generality or 1:1 sub-type mirrors:** never add unrequested properties, methods, flags, or edge cases; never create shallow wrapper functions/types or 1:1 cross-layer sub-component mirrors that have no independent boundary invariant.
- **Zero refactor aliases or cross-project re-exports:** never keep legacy type/import/export aliases (`type Y = X`, workspace `import/export { X as Y }`) and never re-export another workspace project's symbols (`export ... from '<workspace-project>'`); update consumers directly to the symbol's home project.

---

## 3. Six One-Inode Consumer Loaders (Zero Duplicated Text, Zero Double-Loading)

| Consumer | Loader Mechanism | Double-Load / Drift Prevention |
| --- | --- | --- |
| **1. Antigravity (Gemini)** | Root/nested `AGENTS.md` native auto-load + `.agents/hooks/session-handoff.sh` (`SessionStart` in `.agents/hooks.json`, `AGENT=agy`) emitting `{injectSteps: [{systemMessage: {systemMessage: $m}}]}` with hand-off pointer, rules card, open gates, and full `docs/ai-workflow/standing-rules.md`. | Antigravity does not expand `@path` includes in `CLAUDE.md`, so `session-handoff.sh` injects `standing-rules.md` exactly once at session start. |
| **2. Claude Code CLI** | `CLAUDE.md` contains `@AGENTS.md` and `@docs/ai-workflow/standing-rules.md` (two lines total). `.agents/hooks/session-handoff.sh` (`SessionStart` in `.claude/settings.json`, `AGENT=claude`) emits plain-text hand-off pointer, rules card, and open gates **without** repeating `standing-rules.md`. | Omitting `standing-rules.md` from `session-handoff.sh` when `AGENT=claude` prevents loading 16 KB twice on startup and on every `/compact`. |
| **3. Grok CLI** | Root `AGENTS.md` native auto-load (naming `docs/ai-workflow/standing-rules.md` and `docs/ai-workflow/owner-communication.md` as mandatory reading) + `<repo>/.grok/hooks/capstone.json` (`SessionStart` matcher `"new\|load"`, `AGENT=grok` via `GROK_WORKSPACE_ROOT`) emitting `{"systemMessage":"<body>"}` JSON carrying hand-off pointer, rules card, open gates, and full `docs/ai-workflow/standing-rules.md`. | Grok does not expand `@path` in `CLAUDE.md` and ignores Claude's `startup\|resume\|clear\|compact` `SessionStart` matcher, so `standing-rules.md` is injected exactly once via `"new\|load"`. |
| **4. Cursor** | Root `AGENTS.md` native auto-load + `.cursor/rules/standing-rules.mdc` (`alwaysApply: true`) containing a 3-line pointer instructing Cursor to read and enforce `docs/ai-workflow/standing-rules.md`. | Pointer-only `.mdc` keeps zero rule text copied under `.cursor/rules/`. |
| **5. Greptile** | `.greptile/files.json` lists `.specify/memory/constitution.md`, `AGENTS.md`, `docs/adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md`, and `docs/ai-workflow/standing-rules.md`. `.greptile/rules.md` holds a concise PR-scoped directive of about 8 lines, with no convention list copied: (1) enforce the code, architecture, boundary, naming, TypeScript/JSDoc, testing, security, WCAG 2.2 AA and `## Competencies` invariants in those four files, and ignore local CLI session mechanics (`approve <code>`, `wait-turn.sh`, `$GOV_DIR` commits, phone pushes); (2) put first the Rung 6 judgment rules that `tsc` and `tools-lint` cannot decide (pluggable-by-injection violations, minimalism and shallow wrappers or 1:1 sub-type mirrors, semantic duplication, vacuous `*Item` names or domain-agnostic coupling, trust-boundary parsing bypasses, test tautologies or tests of vendor internals, missing `## Competencies` or register updates); (3) enforce ADR 0080 suppression discipline on `**/eslint-suppressions.json` and `**/eslint-typed-suppressions.json`: a new or increased entry is flagged unless the PR itself introduces or tightens that rule across untouched legacy code with a linked cleanup issue; other PRs only keep or prune entries. `.greptile/config.json` stays unchanged, so `**/eslint-*suppressions.json` stays unignored in PR diffs. | Eliminates all 25 lines of hand-copied rules in `.greptile/rules.md`; Greptile reads the four baseline files whole and spends its review on what deterministic gates cannot catch. |
| **6. `tools-review` (`critique-run`, `Q1`)** | `tools/review/src/critique.ts`: `uncommitted()` (`:135-149`) checks `git status --porcelain` on `docs/ai-workflow/standing-rules.md` and `.specify/memory/constitution.md` in `capstoneRoot` (refusing dirty baseline files before a run), and `critiqueRun()` (`:338-343`) appends `{ name: 'docs/ai-workflow/standing-rules.md', text }` to `files` (citable in `locationProblem`, excluded from spec-artifact `sent` hashes). `tools/review/src/consult-run.ts` remains strictly `consult.json` `scope`-driven per Principle V; `.agents/skills/consult/SKILL.md` (`new` step 1) directs including `docs/ai-workflow/standing-rules.md` in `scope` for code/architecture consults. | Critique seats evaluate every spec against identical committed `constitution.md` + `standing-rules.md` lines without changing `consult-run`'s explicit `scope` privacy boundary. |

---

## 4. Vendor-Neutral `.agents/skills/` Unification (`FR-007`, `D2`)

1. **Move 14 shared workflow skills:** `git mv .claude/skills/<skill> .agents/skills/<skill>` for `consult`, `handoff`, `milestone`, `review-critique`, `speckit-analyze`, `speckit-checklist`, `speckit-clarify`, `speckit-constitution`, `speckit-converge`, `speckit-implement`, `speckit-plan`, `speckit-specify`, `speckit-tasks`, and `speckit-taskstoissues`.
2. **Relative depth invariant:** `.agents/skills/<skill>/SKILL.md` sits at the exact same 3-directory depth from workspace root as `.claude/skills/<skill>/SKILL.md`, so internal `../../../docs/...` relative links inside `SKILL.md` remain valid unchanged.
3. **Claude Code compatibility symlink & cleanup:** Create tracked POSIX relative directory symlink `.claude/skills -> ../.agents/skills` (Git mode `120000`) and `git rm .agents/skills.json` (Antigravity and Grok CLI both discover `.agents/skills/*/SKILL.md` natively).
4. **Link-checker invariant (`tools/lint/bin/check-links.js:25-32`):** Because `git ls-files` lists `.claude/skills` as a single symlink blob rather than enumerating `.claude/skills/<name>/SKILL.md`, update all active references in `README.md`, `AGENTS.md`, `docs/**`, and `.agents/skills/**` from `.claude/skills/<name>` to `.agents/skills/<name>` so `tools-lint:check-links` passes with `0` broken links.
5. **`.agents/skills/milestone/SKILL.md` workflow updates (`ADR 0108`, `contracts/exchange-ring.md` §1.3):** Gemini authors `reviews/phase-<N>-plan/01-gemini.md`; `finish` step 4's `$GOV_DIR` records commit covers `reviews/phase-<N>-execution/` as well as `reviews/phase-<N>-plan/`; on a spec's last phase or an `issue/<N>-<slug>` branch, `finish` stops after commit, push, records commit, phase-issue close (spec phases) and `graphify update .`, without running `gh pr create`; a new `pr` subcommand (`argument-hint` adds `| pr`) opens the pull request after `reviews/pre-pr-review/` closes for the current `HEAD`.
6. **ADR 0058 after the move:** ADR 0058 changes only if `tools-lint:check-links` flags a `.claude/skills` link in it after the move. The link is re-pointed, with no change to decision text or status, following the precedent at `docs/adrs/README.md:33-35`.

---

## 5. Read-Write Maintenance & Post-Phase-2 Local Retirement Protocol

- **Read-write rule:** Any new or amended standing engineering or workflow rule given by the owner is proposed via a plan + `approve <code>` editing `docs/ai-workflow/standing-rules.md` (or `AGENTS.md` / `docs/ai-workflow/owner-communication.md`), never saved into a tool-private local directory.
- **Post-Phase-2 developer-local cleanup (untracked, outside Git):** After Phase 2 merges/commits on the branch, retire the `114` migrated/historical `A`/`B`/`C` files from `~/.claude/projects/<project>/memory/` (retaining only the `6` D-class files + slim `MEMORY.md` pointer) and update `~/.gemini/GEMINI.md` to point at `AGENTS.md` and `docs/ai-workflow/standing-rules.md`.

---

## Terms

- **One-inode loader:** a configuration entry (`@`-include, `SessionStart` script read, `files.json` entry, or directory symlink) that reads a single canonical tracked file rather than duplicating its contents.

Shared repository terms are defined in the [glossary](../../../docs/glossary.md) and workflow terms in [AI-assisted workflow](../../../docs/ai-workflow/README.md#terms).
