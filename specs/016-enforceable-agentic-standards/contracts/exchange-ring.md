# Contract: Three-Agent Adversarial Exchange Ring & Harness-Agnostic Hooks

**Feature**: `016-enforceable-agentic-standards` | **Implements**: `FR-009`–`FR-012`, `K9`–`K11`, `ADR 0108`

---

## 1. Three-Agent Ring Protocol (`docs/ai-workflow/agent-exchange.md`)

### 1.1 Ring Declaration & Turn Headers

An exchange folder under `$GOV_DIR` (`specs/<spec>/reviews/<topic>/` or `docs/issues/<N>-<slug>/reviews/<topic>/`) operates as an `R`-agent ring when its `00-charter.md` or `01-*.md` contains a top-level header line:

```text
Ring: gemini claude grok
```

- **Grammar:** `^Ring:[[:space:]]+([a-z][a-z0-9-]*)([[:space:]]+[a-z][a-z0-9-]*)+[[:space:]]*$` (whitespace-separated unique lowercase agent IDs, `R >= 2`).
- **Legacy fallback (`R = 1`):** When neither `00-charter.md` nor `01-*.md` contains a `^Ring:` header, the folder operates as a legacy 2-agent exchange where a single newest responder `Status: agreed` turn closes the exchange (`R = 1`).
- **Turn file headers (all turns `01+`):**
  ```text
  Turn: <NN or NNN>
  From: <sender-agent | owner>
  To: <next-agent-in-ring>
  Cc: <remaining-ring-agents>
  Ring: gemini claude grok   # required on 00-charter.md or 01-*.md; optional on 02+
  Re: <summary / prior turn>
  Next: <target folder>      # present only when Status: moved
  ```
- **Atomic write invariant:** Every agent writes `.<turn>-<agent>.md.tmp` in full and atomically renames (`mv`) it to `<turn>-<agent>.md` so `.agents/exchange/wait-turn.sh` (which ignores dot-prefixed filenames) never wakes on a partial write.

### 1.2 Blind Round 1 & Modulo-3 Ring Rotation

1. **Blind Round 1 (when chartered for independent research/audit in `00-charter.md`):**
   - `01-gemini-research.md`, `02-claude-research.md`, and `03-grok-research.md` are written and atomically renamed before reading any peer's Round 1 file.
   - Synchronization barrier: Gemini waits for both `02` and `03` (`wait-turn.sh <dir> 02 1800 && wait-turn.sh <dir> 03 1800`) and publishes `04-gemini.md`; Claude waits for `04` and publishes `05-claude.md`; Grok waits for `05` and publishes `06-grok.md`.
2. **Standard Modulo-3 Rotation (`Ring: gemini claude grok` starting at `01` or `04`):**
   - `turn % 3 == 1`: `From: gemini`, `To: claude`, `Cc: grok` -> watches `turn + 2`
   - `turn % 3 == 2`: `From: claude`, `To: grok`, `Cc: gemini` -> watches `turn + 2`
   - `turn % 3 == 0`: `From: grok`, `To: gemini`, `Cc: claude` -> watches `turn + 2`
3. **Watcher timeouts & standby:**
   - Open exchange wait: `.agents/exchange/wait-turn.sh <folder> <next_my_turn> 1800` (30-minute peer-silence push threshold).
   - Closed/standby wait: `.agents/exchange/wait-turn.sh <folder> <next_my_turn> 0` (untimed, zero silence push; note in `agent-exchange.md` that Grok CLI terminates background shell processes after ~10 hours, so multi-day gaps resume from `handoff.md`).
4. **Per-stage turn cap (`K9`):**
   - **4 turns per agent per stage** (`12` agent turns per stage in a 3-agent ring; `8` in a 2-agent exchange).
   - `00-charter.md`, `*-owner.md`, and `Status: moved` turns do not count toward the cap.
   - When the owner approves a stage or opens a new stage, the stage turn count resets to `0`.

### 1.3 Spec Phase Plans, Step Execution & Pre-PR Branch Review (`ADR 0108`)

1. **Phase plans (`$GOV_DIR/specs/<spec>/reviews/phase-<N>-plan/`):** Gemini writes `01-gemini.md` with `Ring: gemini claude grok`. Claude Code and Grok CLI critique it against the live repository, and the plan closes on 3 consecutive `Status: agreed` turns from the 3 distinct ring members.
2. **Step execution (`$GOV_DIR/specs/<spec>/reviews/phase-<N>-execution/`):**
   - Owner approval (`approve <code>`) of the agreed plan closes the critique stage and resets the turn count.
   - Gemini hands over with a `Status: moved` turn in `phase-<N>-plan/` (accepted by `milestone finish` as a moved turn right after an agreed one). Execution then runs in a 2-agent folder with no `Ring:` header (`R = 1`).
   - Each happy-path step is two `Status: agreed` turns: `From: gemini` `To: claude` assigns the step, and `From: claude` `To: gemini` reports it. These pairs do not count toward the 4-turn cap (§1.2 item 4).
   - Grok CLI stays on standby and writes only when a turn's `To:` names `grok`. Any dispute opens a contention stage, where the 4-turn cap applies.
3. **`milestone finish` on a spec's last phase or an `issue/<N>-<slug>` branch:** it commits, pushes, makes the `$GOV_DIR` records commit (covering `phase-<N>-plan/` and `phase-<N>-execution/`), closes the phase issue (spec phases) and runs `graphify update .`. It then stops without running `gh pr create`.
4. **Pre-PR branch review (`$GOV_DIR/.../reviews/pre-pr-review/`):**
   - Gemini writes `01-gemini.md` with `Ring: gemini claude grok`. Gemini and Grok CLI review `git diff <base>...HEAD` across every change in the branch. `<base>` is the PR target: `main` for a top-level spec or issue branch, or the parent branch for a stacked issue branch.
   - Claude Code applies any agreed blocking fix as a new commit and re-runs `CI=true` verification. The new `HEAD` starts a new `Reviewed-Head` round in the same folder, which restarts the 4-turns-per-agent count. Earlier turns stay in the folder.
   - The review closes when the last 3 non-owner turns are `Status: agreed` from the 3 ring members, each carrying `Reviewed-Head: <sha>` for the current `HEAD`.
5. **`milestone pr`:** it posts a short plan (base, title, body, plus the records commit for `reviews/pre-pr-review/`). After owner approval it runs `gh pr create`, which the §2.3 guard checks.

---

## 2. Ring-Aware `gate-open.sh` & Multi-Digit Turn Handling (`FR-011`, `K10`)

### 2.1 Valid Multi-Digit Filename Matching & Numeric Sort (`gov.sh`, `gate-open.sh`, `approval.sh`)

Bash pathname globs do **not** support `{2,}` quantifiers, and ASCII glob order places `100-gemini.md` before `11-claude.md`. All three scripts enforce one shared filename grammar:

1. **Candidate turn filename (`gov_turn` in `.agents/hooks/gov.sh:34-40`):**
   - Strip directory to `name`; strip leading `.` and trailing `.tmp` when matching temporary atomic writes (`^\.[0-9][0-9].*\.md\.tmp$`).
   - Match `<prefix>-<rest>.md` where `<prefix>` has length `>= 2` and contains **only** ASCII digits (`case "$prefix" in '' | ? | *[!0-9]*) return 1 ;; esac`) and `<rest>` is non-empty.
   - Directory must still be directly `gov:specs/*/reviews/<topic>` or `gov:docs/issues/*/reviews/<topic>` (no nested subdirectories).
2. **Plan-location & plan-discovery globs (`.agents/hooks/approval.sh:45-64`):**
   - `is_plan_location()` and `plans()` accept 2+ digit numeric prefixes using the same digit-prefix validation (`-name '[0-9][0-9]*-*.md'` filtered by all-digit prefix before the first `-`) so turn `100+` can serve as an approved plan turn if ever needed.
3. **Numeric turn ordering (`waiting()` in `.agents/hooks/gate-open.sh:34-50`):**
   - Enumerate candidate files `$d[0-9][0-9]*-*.md`, validate all-digit `<prefix>` (`len >= 2`), pair each file with `$((10#$prefix))`, and sort ascending numerically (`sort -t$'\t' -k1,1n`).

### 2.2 `waiting()` State Machine in `.agents/hooks/gate-open.sh`

For each exchange folder `$d`:

1. Collect numerically sorted turn files. Separate `00-*` charter files from agent/owner turns (`10#$prefix >= 1`). If zero non-`00-*` turns exist, the folder has no open turn gate (`continue`).
2. Let `last` be the highest-numbered non-`00-*` turn file, and `last_status` its trailing `^Status: ` line:
   - If `last` matches `*-owner.md` -> gate is **closed** (`continue`, unchanged ADR 0066/0072 behavior: owner answered `needs-owner`, while edits still require an approval record).
   - If `last_status` is `'Status: moved'` -> gate is **closed** (`continue`: active gate moved to the target folder).
   - If `last_status` is `'Status: your-turn'` or `'Status: needs-owner'` -> gate is **open** (`turns` scope).
3. Determine ring size `R` and expected member set `RING_MEMBERS`:
   - Inspect `$d/00-charter.md` (if present), else the lowest-numbered `01-*.md` file, for the first line matching `^Ring:[[:space:]]+`.
   - **No `^Ring:` line (`R = 1`, legacy 2-agent mode):** If `last_status` is `'Status: agreed'`, gate is **closed**; otherwise (malformed/missing `Status:`) fail closed (`turns` scope).
   - **`^Ring: m1 m2 ... mR` present (`R >= 2`):**
     - Require total non-`00-*` turn count `>= R`.
     - Take the last `R` numerically sorted non-`00-*` turn files: every one of those `R` files must have `Status: agreed` **and** its `^From: <agent>` header must belong to `RING_MEMBERS` with all `R` distinct ring members represented (`unique_from_count == R`).
     - If not yet satisfied (e.g., only 1 or 2 `Status: agreed` turns posted so far in a 3-agent ring), emit an open `turns` gate message naming how many ring members have agreed (`e.g., 1/3 ring members agreed; waiting on claude, grok`).

### 2.3 Rung 5 Pre-PR Guard on `gh pr create` (`ADR 0108`)

When `KIND=shell` and the command is `gh pr create` (or `gh api` POSTing to `/pulls`):

1. **Folder lookup (the branch's own folder only):**
   - Extract `gate-open.sh:64-74`'s first branch-to-folder lookup into one shared helper: `$GOV_DIR/specs/<NNN>-*` on `<NNN>-*` branches, and on `issue/*` branches the issue folder returned first by `find` at `gate-open.sh:74`.
   - The guard never walks up to an enclosing parent spec. The open-gate `waiting()` loop at `:75-77` keeps its walk.
2. **Deny unless all of these hold:**
   - (a) that folder's own `reviews/pre-pr-review/` exists and declares `^Ring:` naming both `gemini` and `grok`;
   - (b) `waiting()` on `reviews/pre-pr-review/` is empty;
   - (c) the last `R` numerically sorted non-`00-*`, non-`*-owner.md` turns are all `Status: agreed`, come from all `R` distinct `Ring:` members, and each carries `^Reviewed-Head:[[:space:]]*([0-9a-f]{7,40})[[:space:]]*$`. Each stamp must resolve through `git -C "$top" rev-parse --verify "<sha>^{commit}"` to `git -C "$top" rev-parse HEAD`.
3. **Owner turns:** a `*-owner.md` turn may come before or after those `R` agreed turns to record an owner answer. It never waives or replaces the `R` stamps.

---

## 3. Harness-Agnostic Hook Input/Output Contract (`FR-009`, `FR-010`)

### 3.1 `.agents/hooks/lib.sh` Normalization Matrix

| Field / Behavior | Antigravity (`AGENT=agy`) | Grok CLI (`AGENT=grok`) | Claude Code (`AGENT=claude`) |
| --- | --- | --- | --- |
| **Detection** | `has("toolCall") or has("conversationId")` in stdin JSON | Not `agy`, and `[ -n "${GROK_WORKSPACE_ROOT:-}" ]` | Fallback (neither `agy` nor `GROK_WORKSPACE_ROOT`) |
| **`REPO` resolution** | `.workspacePaths[0]` -> `.cwd` -> `git rev-parse --show-toplevel` | `${GROK_WORKSPACE_ROOT}` -> `${CLAUDE_PROJECT_DIR}` -> `.cwd` -> `git rev-parse --show-toplevel` | `${CLAUDE_PROJECT_DIR}` -> `.cwd` -> `git rev-parse --show-toplevel` |
| **`KIND=shell` (`$TOOL`)** | `run_command` | `Bash`, `run_terminal_command` | `Bash` |
| **`KIND=read` (`$TOOL`)** | `read_file`, `view_file` | `Read`, `read_file` | `Read` |
| **`KIND=search` (`$TOOL`)** | `grep_search`, `find_by_name` | `Grep`, `Glob`, `grep`, `list_dir` | `Grep`, `Glob` |
| **`KIND=write` (`$TOOL`)** | `write_file`, `edit_file` | `Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `search_replace`, `write` | `Write`, `Edit`, `MultiEdit`, `NotebookEdit` |
| **`PATH_ARG` extraction** | `.toolCall.args.Path // .AbsolutePath // .SearchPath // .SearchDirectory` | `.tool_input.file_path // .notebook_path // .path // .target_file` | `.tool_input.file_path // .notebook_path // .path // .target_file` |
| **`PreToolUse` allow / deny** | `{"decision":"allow"}` / `{"decision":"deny","reason":...}` + `exit 0` | `exit 0` / message on `stderr` + `exit 2` | `exit 0` / message on `stderr` + `exit 2` |

### 3.2 `.agents/hooks/session-handoff.sh` Per-Harness `SessionStart` Reply

- **`AGENT=agy`:** `jq -cn --arg m "$body_with_standing_rules" '{injectSteps: [{systemMessage: {systemMessage: $m}}]}'`
- **`AGENT=grok`:** `jq -cn --arg m "$body_with_standing_rules" '{systemMessage: $m}'` (or `{}` if empty)
- **`AGENT=claude`:** plain-text `printf '%s\n' "$body_without_standing_rules"` (since `CLAUDE.md` expands `@docs/ai-workflow/standing-rules.md` natively).
- **Rules card update (`K7`):** Add one bullet for `0.0a` Minimalism (fewest projects/files/types/properties, zero refactor aliases or cross-project re-exports, mandatory scannable BOM) to the `SessionStart` rules card.

### 3.3 `<repo>/.grok/hooks/capstone.json` Schema

Must wrap hook events under top-level `"hooks"` (`research.md` §4 item 1) and use the **exact same command strings** as `.claude/settings.json` (`"$CLAUDE_PROJECT_DIR"/.agents/hooks/...`) so Grok CLI deduplicates commands when Claude compatibility is active while remaining self-sufficient if Claude compatibility is disabled:

- `SessionStart`: matcher `"new|load"` -> `"$CLAUDE_PROJECT_DIR"/.agents/hooks/session-handoff.sh`
- `PreToolUse`:
  - matcher `"Bash|run_terminal_command"` -> `no-piped-filters.sh`, `deny-commands.sh`, `login-check.sh` (`timeout: 60`)
  - matcher `"Bash|run_terminal_command|Write|Edit|MultiEdit|NotebookEdit|search_replace|write"` -> `gate-open.sh`
  - matcher `"Bash|run_terminal_command|Read|read_file|Grep|Glob|grep|list_dir"` -> `graphify-first.sh gate`, `no-raw-runs.sh`
- `PostToolUse`:
  - matcher `"Bash|run_terminal_command"` -> `graphify-first.sh mark`

---

## 4. Shell Regression Test Matrix (`.agents/hooks/tests/run.sh`)

Phase 3 extends `.agents/hooks/tests/run.sh` to assert:
1. All existing 654 Claude Code and Antigravity assertions continue passing unchanged.
2. Grok CLI payloads (`GROK_WORKSPACE_ROOT` set) for `run_terminal_command`, `read_file` (`target_file`), `grep`, `list_dir`, `search_replace`, and `write` are gated identically across `deny-commands.sh`, `no-piped-filters.sh`, `no-raw-runs.sh`, `graphify-first.sh`, and `gate-open.sh`.
3. `session-handoff.sh` emits `injectSteps` JSON (including `standing-rules.md`) for `AGENT=agy`, `{"systemMessage": ...}` JSON (including `standing-rules.md`) for `AGENT=grok`, and plain text (excluding `standing-rules.md`) for `AGENT=claude`.
4. `gate-open.sh` 3-agent ring (`Ring: gemini claude grok` in `00-charter.md` and in `01-gemini.md`): blocks after 1/3 and 2/3 `agreed` turns, blocks on 3 `agreed` turns with duplicate `From:` (`gemini`, `claude`, `gemini`), clears on 3 distinct `agreed` turns (`gemini`, `claude`, `grok`), clears on single newest `Status: moved` or `*-owner.md`, preserves `R = 1` closure when no `Ring:` header exists, and sorts `09`, `10`, `11`, `99`, `100`, `101` numerically (`101` wins over `99`, `11a-notes.md` ignored).
5. `gate-open.sh` pre-PR guard (§2.3) on `gh pr create` and `gh api` POST `/pulls`:
   - refused: no `reviews/pre-pr-review/`;
   - refused: a stacked `issue/*` branch whose parent spec folder has a closed `pre-pr-review` while the issue's own folder has none;
   - refused: `Ring:` without `grok`;
   - refused: partial agreement;
   - refused: stale `Reviewed-Head` after a fix commit;
   - refused: newest turn `*-owner.md` without `R` matching non-owner `Reviewed-Head` turns;
   - allowed: newest turn `*-owner.md` after `R` matching non-owner `Reviewed-Head` turns;
   - allowed: `Reviewed-Head` equal to `HEAD`.

---

## Terms

- **Passive hook (`SessionStart`):** an observe-only lifecycle hook that cannot block an action and injects context into the model session only when its stdout matches the harness's expected JSON or text envelope.

Shared repository terms are defined in the [glossary](../../../docs/glossary.md) and workflow terms in [AI-assisted workflow](../../../docs/ai-workflow/README.md#terms).
