# Contract: Private Governance Archive (`capstone-governance-logs`)

**Spec:** `specs/015-docs-by-audience`  
**Owner Decisions:** Separate private `capstone-governance-logs` repo (2026-12-03); nested `<capstone-root>/.governance/` default (2026-12-03, `spec.md` Clarifications); governance writer cutover, post-`T024a` refusal, and `.githooks/pre-commit` refusal with no `.gitignore` backstop (2026-12-04, `spec.md` Clarifications)  
**Touch Points:** `.gitignore`, `.githooks/pre-commit`, `.greptile/config.json`, `AGENTS.md`, `tools/review/src/{governance-root.ts,critique.ts,consult-run.ts}`, `.agents/hooks/{gov.sh,lib.sh,gate-open.sh,approval.sh,session-handoff.sh,no-raw-runs.sh}`, `.claude/skills/{handoff,milestone,review-critique,consult,speckit-specify,speckit-clarify,speckit-checklist,speckit-implement}/SKILL.md`, `docs/ai-workflow/*.md`

---

## Terms

- **`CAPSTONE_GOVERNANCE_DIR`:** optional environment variable overriding the local path to the `capstone-governance-logs` checkout.
- **Default nested checkout (`.governance/`):** `<capstoneRepoRoot>/.governance`, a gitignored clone of the private `capstone-governance-logs` GitHub repository inside the workspace root so both Claude Code and Antigravity can read and write exchange turns without extra sandbox or directory permissions.
- **Public spec directory:** `specs/<NNN>-<slug>/` inside `capstone` holding core design docs (`spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `research.md`, `quickstart.md`, `contracts/*.md`).
- **Private governance mirror directory:** `<GOV_DIR>/specs/<NNN>-<slug>/` holding `critique.md`, `critique.md.lock`, `critique-runs/`, `reviews/`, `checklists/`, `handoff.md`, `resolution.md`, and `issues/`.
- **Dual-read transition:** temporary fallback during Phase 1 → Phase 2 allowing hooks and `tools-review` to read pre-migration governance files still in `capstone` until `T008` moves them, removed in Phase 6 (`T024a`).
- **Governance path:** any path matching the archive globs in §4 (`specs/*/critique-runs/**`, `specs/**/reviews/**`, `specs/*/{critique,handoff,resolution}.md`, `docs/issues/**`, and the rest).
- **Governance writer:** an instruction file that tells an agent to create, update, or commit governance files: `AGENTS.md` and the eight skills listed in §3.
- **Pre-commit refusal:** the check in the repository's `.githooks/pre-commit` hook (the active Git hook, `core.hooksPath=.githooks`) that stops a commit staging any governance path inside `capstone`, whether or not an agent's own hooks are loaded.

---

## 1. Governance Root Resolution & Fail-Closed Presence Semantics

Both `tools/review` (`tools/review/src/governance-root.ts`) and `.agents/hooks/` (shared side-effect-free helper in `.agents/hooks/gov.sh`, sourced by `lib.sh`, `approval.sh`, and `gate-open.sh`) resolve the governance root identically:

```text
if CAPSTONE_GOVERNANCE_DIR is set and non-empty:
  govRoot = resolve(CAPSTONE_GOVERNANCE_DIR)
  explicit = true
else:
  govRoot = join(capstoneRepoRoot, '.governance')
  explicit = false
```

`.governance/` MUST be listed in `.gitignore` (`knip` and `graphify` honor `.gitignore` automatically), `.agents/hooks/no-raw-runs.sh`'s `covers()` guards `$GOV_DIR` and `$GOV_DIR/specs*`, and `$GOV_DIR` carries root `.ignore` (`specs/*/critique-runs/`) and `.gitignore` (`*.log`) files.

### Presence Semantics

| Caller | `govRoot` Exists | `govRoot` Missing & `explicit = true` (or `.agents/approvals/*.json` exists) | `govRoot` Missing & External Clone (`explicit = false` and no `.agents/approvals/*.json`) |
|---|---|---|---|
| `tools-review` CLI (`critique-run`, `critique-verify`, `critique-skip`, `consult-run`) | Reads/writes governance records under `govRoot`. | **Fail fast (exit 1)** naming `<govRoot>` and `CAPSTONE_GOVERNANCE_DIR`. | **Fail fast (exit 1)** naming `<govRoot>` and `CAPSTONE_GOVERNANCE_DIR`. |
| `.agents/hooks/gate-open.sh` | Checks `govRoot` (and `$top` during Phase 1–2 dual-read) for locks, `critique.md`, and turn gates. | **Fail closed:** refuse writes and print an explicit error naming the missing governance checkout at `<govRoot>`. | **Degrade cleanly:** report 0 governance gates so external contributors cloning public `capstone` are never blocked. |
| `.agents/hooks/session-handoff.sh` | Checks `govRoot` (and `$top` during dual-read) for the branch's `handoff.md`. | **Warn loudly:** print a visible warning that `<govRoot>` is missing while local owner approval state exists. | **Degrade cleanly:** omit hand-off pointer and print rules card with `Open gates: none`. |
| `.agents/hooks/approval.sh` | Discovers plans in `<capstone>/.agents/plans/<key>/*.md` and `<govRoot>/**/reviews/*/[0-9][0-9]-*.md`. | Fails `resolve` with explicit missing-governance message if a code is not in `.agents/plans/`. | Discovers plans in `<capstone>/.agents/plans/<key>/*.md` only. |

- **Missing `.governance/` during the dual-read window (Phase 1–2, before `T024a`):** when `explicit = false` and `.governance/` does not exist yet, the hooks fall back to `$top` cleanly, even if `.agents/approvals/*.json` exists, so no hook deadlocks Phase 1 (the owner clones `.governance/` before Phase 1, `quickstart.md` §3). `explicit = true` with a missing path still fails closed at once. From `T024a` on, the middle column applies unconditionally.
- **Warning versus fail-closed:** `session-handoff.sh` runs on `SessionStart`, which never blocks, so it can only warn loudly; `gate-open.sh` and `approval.sh` fail closed on every write and commit.

---

## 2. `tools/review` CLI Behavior

### `critique-run`, `critique-verify`, `critique-skip`

Command signature stays identical (`critique-run specs/<spec>`, `critique-verify specs/<spec> [--update-status]`, `critique-skip specs/<spec> --reason "..."`).

1. **Public inputs (from `capstone`):**
   - `specDir = resolve(io.cwd, dirArg)` inside `capstone`.
   - Reads and hashes `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `research.md`, `quickstart.md`, `contracts/*.md` from `specDir`, plus `.specify/memory/constitution.md` from `capstone`.
   - Verifies clean `git status` and `HEAD` in `capstone` for those spec artifacts.
2. **Governance outputs (in `govRoot`):**
   - Computes `relSpec = relative(capstoneRoot, specDir)` (rejecting paths outside `capstone/specs/`).
   - `govSpecDir = join(govRoot, relSpec)` (created via `mkdirSync(..., { recursive: true })` on first run).
   - During the Phase 1 → Phase 2 dual-read window (removed in `T024a`), if `join(govSpecDir, 'critique.md')` does not exist yet and `join(specDir, 'critique.md')` still exists in `capstone`, `critique-verify`, `critique-run`, and `critique-skip` operate on `specDir` (`critique.md`, its lock, and `critique-runs/`), so a re-critique or skip before `T008` extends the existing record instead of starting a second one in `govRoot`.
   - Reads and writes `join(govSpecDir, 'critique.md')`, `join(govSpecDir, 'critique.md.lock')`, and `join(govSpecDir, 'critique-runs', <timestamp>)`.
   - `critique.md` records `Reviewed commit` as the `capstone` `HEAD` SHA and stores relative artifact names identically to before.
   - `critique-verify --update-status` verifies `govRoot` is a Git repository and writes the updated status; `critique-verify` (without `--update-status`) and `critique-run` reject uncommitted changes on `critique.md` in `govRoot` (`git -C <govRoot> status --porcelain --ignored -- <path>`).

### `consult-run`

Command accepts a consult folder path `<consultDir>`: if `<consultDir>` is relative, resolve against `io.cwd` first and use it if it falls inside `govRoot` (for example `.governance/consults/topic`); otherwise resolve relative to `govRoot` (for example `consults/topic` or `specs/015-docs-by-audience/consults/topic`). Reject any path resolving outside `govRoot`.

1. **Consult definition (from `govRoot`):**
   - Reads `consult.json` and `brief.md` from `<consultDir>`.
   - Rejects any symlink on `consult.json` or `brief.md` escaping `govRoot`.
   - Verifies `govRoot` is a Git repository and `consult.json` + `brief.md` (and any symlink target inside `govRoot`) are committed cleanly, checking each path on its own: `git -C <govRoot> status --porcelain --ignored -- <rel-path>`.
2. **Scope files (from `capstone`):**
   - Resolves every entry in `consult.json`'s `scope[]` relative to `capstoneRoot`.
   - Rejects absolute paths, path traversal (`..`), or symlinks escaping `capstoneRoot`.
   - Verifies every `scope` file (and any symlink target inside `capstoneRoot`) is committed cleanly, checking each path on its own: `git -C <capstoneRoot> status --porcelain --ignored -- <scope-path>`.
   - Both checks use the per-path form `tools/review/src/consult-run.ts:148` already runs, and reject only when a checked path itself prints a status line (`M`, `??`, `!!`, and so on). Unrelated ignored folders (`.governance/`, `node_modules/`, `dist/`, `private/`) never fail the check (`T004` fixture).
3. **Run outputs (in `govRoot`):**
   - Writes `round-*.json`, `synthesis.md`, `raw/`, `run.json`, `run.log`, and lock file inside `<consultDir>` in `govRoot` (`consult-run --seats` calibration outputs and attempt paths stay under `capstone`'s `dist/reports/`).
   - Records `capstone` `HEAD` SHA in `round-*.json` and `run.json`.

---

## 3. `.agents/hooks/` Contract

### `.agents/hooks/gate-open.sh`

- **Governance target mapping (critical invariant):** Because `.governance/` is its own Git repository with no `.agents/hooks/approval.sh`, `gate-open.sh` MUST check whether any written target path lies inside `$GOV_DIR` BEFORE resolving `$top` via `git rev-parse --show-toplevel`. Any target inside `$GOV_DIR` MUST be mapped back to `capstone`'s checkout `$top` and rewritten to its canonical `gov:<rel>` path before evaluating open gates and invoking `$top/.agents/hooks/approval.sh check`.
- **Gate discovery:**
  - Scans `$GOV_DIR/specs/*/critique.md.lock` (and `$top/specs/*/critique.md.lock` during dual-read) for running critique rounds.
  - On spec branch `<NNN>-*`: checks `$GOV_DIR/specs/<NNN>-*/critique.md` for `- **Status**: open`, and `$GOV_DIR/specs/<NNN>-*/reviews/*/` and `$GOV_DIR/specs/<NNN>-*/issues/*/reviews/*/` for `Status: your-turn` / `Status: needs-owner` (with `$top` fallback during dual-read).
  - On issue branch `issue/<N>-<slug>`: checks `$GOV_DIR/specs/**/issues/<N>-<slug>/reviews/*/` and `$GOV_DIR/docs/issues/<N>-<slug>/reviews/*/` (and enclosing spec reviews, per ADR 0072).
- **Approval-free allow-list (matches existing `gate-open.sh:301`):**
  - ONLY exchange turn files (`gov:specs/*/reviews/*/[0-9][0-9]-*.md`, `gov:specs/*/issues/*/reviews/*/[0-9][0-9]-*.md`, `gov:docs/issues/*/reviews/*/[0-9][0-9]-*.md`, plus their atomic `.[0-9][0-9]-*.md.tmp` temporary files) and `.agents/plans/*` skip `approval.sh check`.
  - Writes to `gov:specs/*/critique.md` and `gov:**/handoff.md` STAY GATED by an owner approval record whose `files` block explicitly lists those `gov:` paths (verified by dedicated hook regression tests in `T005`).
- **Refusal of governance paths inside `capstone` (from `T024a` on):** once the dual-read fallback is removed, `gate-open.sh` refuses any write to a governance path under `$top`, with an error naming the matching `$GOV_DIR/<rel>` path, whatever the approval state (hook regression test in `.agents/hooks/tests/run.sh`).

### `.agents/hooks/approval.sh`

- `plans()` scans:
  1. `$top/.agents/plans/<branch-key>/*.md` (inside `capstone`),
  2. When `$GOV_DIR` exists: `$GOV_DIR/specs/**/reviews/*/[0-9][0-9]-*.md` and `$GOV_DIR/docs/issues/**/reviews/*/[0-9][0-9]-*.md` (recorded with `gov:<rel>`), and
  3. During Phase 1 → Phase 2 dual-read (removed in `T024a`): legacy `$top/specs/**/reviews/*/[0-9][0-9]-*.md` and `$top/docs/issues/**/reviews/*/[0-9][0-9]-*.md`.
- `is_plan_location()` accepts `.agents/plans/<key>/*.md`, `gov:specs/**/reviews/*/[0-9][0-9]-*.md`, `gov:docs/issues/**/reviews/*/[0-9][0-9]-*.md`, and (during dual-read) legacy unprefixed `specs/**/reviews/*/[0-9][0-9]-*.md` / `docs/issues/**/reviews/*/[0-9][0-9]-*.md`.
- `approval.sh check`:
  - Resolves `gov:<rel>` plan files against `$GOV_DIR/<rel>`.
  - During dual-read, resolves a legacy unprefixed review plan path against `$top/<plan>` first and falls back to `$GOV_DIR/<plan>` if moved (preventing broken approvals across the `T008` cutover).
  - Validates written `capstone` paths against relative globs in the plan's ```` ```files ```` block AND written `$GOV_DIR` paths against `gov:<rel>` globs in the same ```` ```files ```` block (strict `gov:`-to-`gov:` vs unprefixed glob isolation, rejecting `gov:/*`); stamps both `head` and `govHead` (`""` when `$GOV_DIR` is unborn) so one `approve <code>` covers one commit in either repository and queued approvals promote when either `HEAD` advances.

### `.agents/hooks/session-handoff.sh`

- On spec branch `<branch>`: checks `$GOV_DIR/specs/<branch>/handoff.md` (with `$top` fallback during dual-read).
- On issue branch `issue/<N>-<slug>`: searches `$GOV_DIR/specs` and `$GOV_DIR/docs/issues` (pruning `critique-runs`) for `*/issues/<N>-<slug>/handoff.md`.
- **Commit delta tracking (no cross-repo timestamps):** Reads an explicit `Capstone-Commit: <sha>` header line from `handoff.md` (written by `.claude/skills/handoff/SKILL.md` and `.claude/skills/milestone/SKILL.md` after `T005a`, and stamped during `T008` for the 33 migrated branch hand-offs — archiving `specs/015-docs-by-audience/handoff.md` as un-stamped `handoff-at-b1fc4b7.md` beside the live stamped hand-off and leaving the consult planning doc `specs/011-agent-chat-app/consults/t059-schema-change-test/handoff.md` untouched: before `git rm`, each branch hand-off missing the line got `git log -1 --format=%H -- <capstone-relative path>`, the last `capstone` commit that touched it; `T008` asserted every stamp resolves with `git cat-file -e "$sha^{commit}"` and that the stamps are not all the migration commit). If `<sha>` exists in `capstone` (`git cat-file -e "$sha^{commit}"`), runs `git log --oneline "$sha..HEAD"` in `capstone`. If `Capstone-Commit:` is absent or `<sha>` is not present in `capstone` (for example after a history rewrite), prints the hand-off path cleanly without reporting a misleading `none`.

### Governance writers (`T005a`)

`tools-review` and the hooks resolve `$GOV_DIR` themselves (§1–§3), but most governance files are written by agents following these instructions, so each one moves to `$GOV_DIR`:

| Writer | Governance files it creates, updates, or commits |
|---|---|
| `AGENTS.md` | Phase plans (`reviews/phase-<N>-plan/`), `critique.md`, `handoff.md`, `resolution.md`, `docs/issues/` |
| `.claude/skills/handoff/SKILL.md` | `specs/<branch>/handoff.md`, `*/issues/<N>-<slug>/handoff.md` |
| `.claude/skills/milestone/SKILL.md` | `reviews/phase-<N>-plan/`, `handoff.md`, `resolution.md`, `docs/issues/` |
| `.claude/skills/review-critique/SKILL.md` | `critique.md`, `critique.md.lock`, `critique-runs/`, `reviews/round-<N>-contentions-<model>.md` |
| `.claude/skills/consult/SKILL.md` | `consults/<name>/` |
| `.claude/skills/{speckit-specify,speckit-clarify,speckit-checklist,speckit-implement}/SKILL.md` | `checklists/` |

- Each writer creates, updates, and commits these files only under `$GOV_DIR` (default `<capstone-root>/.governance/`, overridable via `CAPSTONE_GOVERNANCE_DIR`), at the same relative path they had in `capstone`.
- Approval plans list those files as `gov:<rel>` globs in their ```` ```files ```` block; every hand-off carries `Capstone-Commit: <sha>`.
- No other file writes a governance path: `.specify/scripts/bash/` writes none, and `.specify/memory/constitution.md` and `.specify/templates/checklist-template.md` name one without a location and need no change.

### `.githooks/pre-commit`

- **Pre-commit refusal (from `T024a` on):** `.githooks/pre-commit` (the repository's active Git hook, which already runs gitleaks) refuses any commit that stages a governance path inside `capstone`, naming the path and `$GOV_DIR`. It runs for every commit, including sessions whose agent hooks did not load.

---

## 4. Migration Boundary & Cleanup

1. **Files migrated to `capstone-governance-logs` (1,054 tracked files, 141.02 MiB at `ff579f2`, plus Spec 015 Phase 0–1 records: 1,153 files / 152.36 MiB migrated in `T008` at `f7be87e`):**
   - `specs/*/critique-runs/**`
   - `specs/*/consults/**` and top-level `consults/**`
   - `specs/**/reviews/**`
   - `specs/*/checklists/**`
   - `specs/*/issues/**`
   - `specs/*/{critique.md,handoff.md,resolution.md}`
   - `docs/issues/**`
2. **Files kept public in `capstone`:**
   - `specs/001-*`..`specs/015-*`: `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `research.md`, `quickstart.md`, `contracts/*.md`.
3. **Post-migration cleanup (`T024a`):** Once `T008` completes and `capstone` holds 0 tracked governance files, Phase 6 removes the temporary `$top` dual-read fallback from `.agents/hooks/` and `tools/review` and removes the dead `.greptile/config.json` rule on `specs/*/critique.md` (owner Q2 decision, 2026-12-06) so no dead transition code or dead review rule remains.
4. **No new governance files in `capstone`:** from `T005a` on, every writer in §3 writes only under `$GOV_DIR`; from `T024a` on, `gate-open.sh` refuses writes to governance paths inside `capstone` and `.githooks/pre-commit` refuses commits that stage them. There is no `.gitignore` backstop: ignoring these paths in `capstone` would hide a misplaced file from `git status` instead of refusing it. `T026` reruns `quickstart.md` §1.4 after the close-out hand-off to confirm 0 governance files are tracked in `capstone`.
