# Quickstart & Verification Runbook: Enforceable Agentic Standards (Spec 016)

**Feature**: `016-enforceable-agentic-standards` | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

Every command below uses the repository's non-interactive Nx wrapper (`pnpm nx:local` locally or `pnpm nx:ci` with `CI=true`) with `--skip-nx-cache --output-style=stream` so results always reflect fresh execution rather than cached artifacts ([AGENTS.md](../../AGENTS.md), sections 2 and 5).

---

## 1. Environment Pre-Check (POSIX Symlinks)

Phase 2 replaces `.claude/skills` with a relative POSIX directory symlink (`../.agents/skills`) so Antigravity, Grok CLI, and Claude Code discover one canonical `.agents/skills/` folder (`contracts/standing-rules-home.md` §4). Linux, macOS, WSL2, and GitHub Actions (`ubuntu-latest`) support directory symlinks out of the box; native Windows Git users verify symlinks are enabled before pulling:

```bash
git config --get core.symlinks
```

- **What & why:** Prints whether Git checks out tracked mode-`120000` symlinks as real filesystem links (`true`) rather than plain text files (`false`). On native Windows (outside WSL2), set `git config core.symlinks true` with Developer Mode enabled ([contracts/standing-rules-home.md](contracts/standing-rules-home.md)).

---

## 2. Verify Shared Rules Home, Critique Bundle & Markdown Links (Phases 1–2)

### 2.1 Validate Markdown Links & ADR Topic Structure

```bash
pnpm nx:local run tools-lint:check-links --skip-nx-cache --output-style=stream
```

- **What & why:** Runs `tools/lint/bin/check-links.js` across `README.md`, `AGENTS.md`, `docs/**`, `packages/README.md`, and all 49 Nx project `README.md` files, verifying zero broken relative links after adding `docs/ai-workflow/standing-rules.md`, amending `ADR 0050`, and moving `.claude/skills/*` into `.agents/skills/` ([contracts/standing-rules-home.md](contracts/standing-rules-home.md)).

```bash
pnpm nx:local run tools-lint:check-links --skip-nx-cache --output-style=stream -- specs/016-enforceable-agentic-standards
```

- **What & why:** Runs the same relative-link validator scoped specifically to all eight Spec 016 design documents under `specs/016-enforceable-agentic-standards/`.

### 2.2 Verify `tools-review` Critique Bundle & Uncommitted Baseline Refusal (`Q1`)

```bash
pnpm nx:ci run-many -p tools-review -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache --output-style=stream
```

- **What & why:** Exercises `tools/review/src/critique.ts` unit and functional suites, proving `critique-run` auto-bundles `docs/ai-workflow/standing-rules.md` alongside `.specify/memory/constitution.md`, keeps `sent` artifact hashes scoped to spec artifacts, refuses uncommitted edits in `docs/ai-workflow/standing-rules.md`, and preserves `consult-run`'s explicit `consult.json` `scope` boundary ([contracts/standing-rules-home.md](contracts/standing-rules-home.md)).

---

## 3. Verify Three-Agent Ring Gate & Multi-Harness Hooks (Phase 3)

```bash
bash .agents/hooks/tests/run.sh
```

- **What & why:** Runs the shell regression suite in `.agents/hooks/tests/run.sh` across Antigravity (`AGENT=agy`), Claude Code (`AGENT=claude`), and Grok CLI (`AGENT=grok`, `GROK_WORKSPACE_ROOT`) payloads, asserting:
  1. Grok tool names (`run_terminal_command`, `read_file` with `target_file`, `grep`, `list_dir`, `search_replace`, `write`) enforce every `PreToolUse` guard identically to Claude and Antigravity.
  2. `session-handoff.sh` emits `injectSteps` JSON (with `standing-rules.md`) for Antigravity, `{"systemMessage":"..."}` JSON (with `standing-rules.md`) for Grok CLI, and plain text (omitting `standing-rules.md` to avoid `CLAUDE.md` `@`-include duplication) for Claude Code.
  3. `gate-open.sh` blocks edits until 3 distinct ring members post consecutive `Status: agreed` turns when `Ring: gemini claude grok` is declared in `00-charter.md` or `01-*.md`, preserves single-turn `R = 1` closure when `Ring:` is absent, clears on a single newest `Status: moved` or `*-owner.md`, and sorts `09`..`101+` numerically ([contracts/exchange-ring.md](contracts/exchange-ring.md)).
  4. `gate-open.sh` refuses `gh pr create` (and `gh api` POSTing to `/pulls`) unless the branch's own `reviews/pre-pr-review/` has closed for the current `HEAD`. The 8 cases in `contracts/exchange-ring.md` §4 item 5 cover:
     - a missing folder;
     - a stacked issue branch whose parent spec has a closed review but whose own folder has none;
     - `Ring:` without `grok`;
     - partial agreement;
     - a stale `Reviewed-Head` after a fix commit;
     - both newest-`*-owner.md` cases, refused and allowed;
     - a matching `Reviewed-Head`.

---

## 4. Verify Rung 3 AST Gates & Rung 4 Entry-Point Symbol Fitness Suite (Phases 4–5)

### 4.1 Run `tools-lint` Unit & Fitness Tests (`node --test`)

```bash
pnpm nx:ci run-many -p tools-lint -t typecheck typecheck-unit unit knip --skip-nx-cache --output-style=stream
```

- **What & why:** Compiles `tools/lint` (`tsc` + `eslint-typed`), runs all `node --test` unit suites—including positive/negative AST fixtures for every Rung 3a/3b rule (`upper-case-constants`, `no-cross-project-reexport`, `no-refactor-alias`, `no-filler-suffixes`, `interface-hygiene`, `role-layout-and-filename`, `no-option-branching`), the TypeScript Compiler API entry-point symbol-collision fitness test (`entry-point-symbols.unit.ts`), deep-import boundary regression tests (`deep-imports.unit.ts`), and approved workspace project-edge checks (`project-edges.unit.ts`)—and runs `knip` unused-code analysis ([contracts/enforcement-matrix.md](contracts/enforcement-matrix.md)).

### 4.2 Run Full Workspace Affected Verification (`CI=true`)

```bash
pnpm nx:ci affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache --output-style=stream
```

- **What & why:** Executes the repository Definition of Done ([AGENTS.md](../../AGENTS.md), section 5) across every project touched by `tools-lint`, `tools-review`, and mechanical `curly` autofixes, confirming zero lint warnings, zero type errors, and clean ADR 0080 suppression baselines (`eslint-suppressions.json` / `eslint-typed-suppressions.json`).

---

## 5. Validate Paused Wave 2 Audit BOM Coverage (Phase 6)

Phase 6 proves recall against the 23 defects recorded on paused branch `issue/19-wave-2-runtime-agnostic` (`9d8b68e`, archived in `$GOV_DIR/docs/issues/19-wave-2-runtime-agnostic/handoff.md`):

1. `tools/lint/src/standards/tests/wave-2-bom-recall.unit.ts` feeds representative AST/TypeScript fixtures reproducing the active syntactic and structural Wave 2 audit items into `createESLintConfig()` and the entry-point symbol-collision checker, asserting each triggers its expected rule ID (`capstone/no-cross-project-reexport`, `capstone/no-refactor-alias`, `capstone/no-filler-suffixes`, `capstone/interface-hygiene`, `capstone/role-layout-and-filename`, or Rung 4 symbol collision). Items relying on checks dropped by owner decision (mandatory property JSDoc/`@example`, member ordering) are marked `"not enforced, owner decision"` in the 23-item coverage table.
2. If the owner also approves an optional read-only temporary worktree probe against `9d8b68e`, run `tools-lint` in check-only mode without modifying `issue/19-wave-2-runtime-agnostic` and clean up the temporary worktree immediately afterward.

---

## 6. Pre-PR Branch Review & `milestone pr` (Phase 6 Close-Out, `ADR 0108`)

After §4.2, `bash .agents/hooks/tests/run.sh` and `graphify update .` pass, run `milestone finish` for Phase 6. On the spec's last phase it commits, pushes, makes the records commit and closes the phase issue, then stops without opening the PR.

```bash
git diff main...HEAD --stat
```

- **What & why:** Lists every file the branch changes against its PR base, the scope Gemini and Grok CLI review in `$GOV_DIR/specs/016-enforceable-agentic-standards/reviews/pre-pr-review/` (`Ring: gemini claude grok`). A blocking finding becomes a Claude Code fix commit with fresh `CI=true` verification, and the review runs again for the new `HEAD` ([contracts/exchange-ring.md](contracts/exchange-ring.md) §1.3).

```bash
git rev-parse HEAD
```

- **What & why:** Prints the commit the closing turns must name in `Reviewed-Head: <sha>`. When the last three non-owner turns are `Status: agreed` from `gemini`, `claude`, and `grok` with that stamp, `milestone pr` posts its PR plan. After the owner approves, it runs `gh pr create`, which the `gate-open.sh` pre-PR guard allows only for a matching stamp ([contracts/exchange-ring.md](contracts/exchange-ring.md) §2.3).

---

## Terms

- **Recall proof (`wave-2-bom-recall.unit.ts`):** the automated `node --test` fixture suite proving that Spec 016's Rung 3 and Rung 4 gates deterministically catch the real-world defects cataloged during the paused Wave 2 code-hygiene audit.

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and workflow terms in [AI-assisted workflow](../../docs/ai-workflow/README.md#terms).
