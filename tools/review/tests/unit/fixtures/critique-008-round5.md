# Critique: AI review agents

- **Status**: open
- **Reviewer**: Grok Build (xAI), plugin grok-build@xai-grok-build 0.2.1
- **Model**: grok-4.7-build
- **Date**: 2026-10-22
- **Reviewed commit**: 438c087e04ab6010f4ab493eb3afef9462a5ae9d
- **Reviewed diff**: includes spec.md, plan.md, tasks.md (15 files)
- **Artifact hashes**:
  - spec.md: 2fa5a37409ade620215b444e6960b6499b968690
  - plan.md: fa30124396c7c8e8483405d1461922000c7c150e
  - tasks.md: 5ee3122b4b29cfcdf33256d324d5e09ce9d6535e
- **Verdict**: needs-attention

Rounds 1–5 ran through the Grok Claude Code plugin before the `review` tool existed, recorded by
hand. Status stays `open`: under the FR-014 bootstrap exception the owner approved Phases 1–3 on
these rounds (2026-10-22); spec 008's first tool-made round (T012) must reach `complete` before
Phase 4.

## Round 5

Reviewer summary: do not ship this plan. After the gates exist, a required re-critique of spec,
plan, or tasks cannot be committed, the record that unlocks implementation is still a hand-written
plugin run the spec forbids, and a later empty round can drop unresolved findings.

Source: the run's job file (`status` completed, `grok.status` 0, `parseError` null, findings array),
with `CLAUDE_CODE_MESSAGING_TOKEN` unset for the run.

| ID | Severity | Title | Location | Resolution | Reason |
|---|---|---|---|---|---|
| R5-C1 | high | Artifact re-critique deadlocks, and deleting the record skips finish | tasks.md:100-104 | changed | One legal sequence: the artifact change gets its own approved `docs(spec)` commit, then `/review-critique`, then `finish`; `critique-verify` fails on a missing `critique.md` for spec 008 and later; T012 exercises the sequence (research R3, contract "Artifact changes during a phase") |
| R5-C2 | high | The gate record is still a plugin critique the spec forbids | tasks.md:44-62 | changed | FR-014 bootstrap exception: plugin-made rounds gate only Phases 1–3 (no automated gate exists before T010); T012's tool-made round must reach `complete` before Phase 4; from spec 009 `critique-verify` accepts only rounds ending `via tools-review`; no further plugin round. Kept: removing the plugin procedure from handoff.md, which is history and has served its purpose |
| R5-C3 | high | A later empty round clears unresolved findings | tasks.md:99-101 | changed | Earlier rounds keep their findings tables; a `?` cell in any round blocks; `critique-run` takes a `critique.md.lock` and is under `permissions.ask` (research R3) |
| R5-C4 | medium | Secrets row can pass while grok still receives HOME | plan.md:52-74 | changed | `grok` runs with a temporary `HOME` holding only a link to `~/.grok`; T003 adds a test file in the real home that must be unreadable and absent from the output; the secrets row is Pass only once T003 holds; a unit test pins the environment, `HOME`, and `--cwd` (research R1) |

## Round 4

- **Model**: grok-4.7-build **Date**: 2026-10-22 **Reviewed commit**: 246130fea5bfb5fc8be68e8a629d3aa52bdacc9a **Verdict**: needs-attention

Reviewer summary: do not ship this plan. The critique gate can mark a round complete when plugin
0.2.1 never put the three artifacts in the prompt, that round is hashed after a multi-minute
background run, the Principle V amendment still lets non-matching secrets reach Grok, and the PR
merge check treats an agent-written body line as an owner skip.

Source: the run's job file (`status` completed, `grok.status` 0, `parseError` null, findings array),
with `CLAUDE_CODE_MESSAGING_TOKEN` unset for the run.

| ID | Severity | Title | Location | Resolution | Reason |
|---|---|---|---|---|---|
| R4-C1 | high | Three-artifact rule forces a critique with no artifact text | tasks.md:93-93 | changed | Verified in the plugin (more than 2 files → file list only). The `review` tool now runs `grok` directly with the full text of spec, plan, tasks, and constitution embedded in the prompt; no diff or comparison point; FR-002 says so; the plugin is dropped (research R1, R2; clarification 2026-10-22) |
| R4-C2 | high | Background critique stamps hashes onto later tree state | tasks.md:93-94 | changed | Hashes are taken from the copies sent to `grok`; `critique-run` fails with no round if `HEAD` or any artifact changed during the run (research R2) |
| R4-C3 | high | Principle V amendment still sends secrets to Grok | plan.md:141-143 | changed | `grok` runs with only `PATH`, `HOME`, `USER`, `LANG`, `TERM`, `TMPDIR`, `SHELL` and a temporary folder holding only the four files; the amendment (FR-012, R6) names exactly that; T003 confirms the sandbox and sign-in before code relies on them; the environment waiver is gone |
| R4-C4 | high | Agent-written PR body text bypasses the Greptile gate | tasks.md:109-110 | changed | Merge pinned with `--match-head-commit` to the SHA `pr-check` verified; skips only through `critique-skip` / `pr-skip`, under `permissions.ask`; skip lines typed elsewhere ignored (research R5). Kept: an agent using the owner's credentials can still write anything; stated as the spec's threat-model assumption with its layers (research R9) |

## Round 3

- **Model**: grok-4.7-build **Date**: 2026-10-21 **Reviewed commit**: cf0de6b5015c7c8c0564592873235e2ab9f26ffe **Verdict**: needs-attention

Reviewer summary: do not ship this plan. A one- or two-file re-critique is recorded as coverage of
spec, plan, and tasks while plugin 0.2.1 only inlines the branch diff; the record is parsed from JSON
the prescribed command never prints; a phase can commit plan changes the start gate never sees; and
the constitution check marks the secrets rule Pass while Grok is spawned with the parent environment.

Source: rounds 1–3 were transcribed from stdout before the job-file rule existed; round 3's job file
has `parseError: null` and a valid `structuredOutput` matching the findings below.

| ID | Severity | Title | Location | Resolution | Reason |
|---|---|---|---|---|---|
| R3-C1 | high | One-file re-critique does not show Grok the other artifacts | tasks.md:76-79 | changed | Verified in git.mjs (inline diff "as primary evidence" at ≤2 files). Every round now needs all three artifacts in the diff; after the squash the base is the parent of the commit that added spec.md, so all three arrive as full new files; every round records all three hashes; FR-002 says so; quickstart scenario 3 refuses a plan.md-only diff (research R2) |
| R3-C2 | high | Record parser accepts a failed critique as the latest round | tasks.md:76-76 | changed | Verified: stdout is rendered Markdown. The round is drafted only from the job file (`status` completed, `grok.status` 0, `parseError` null, `structuredOutput.findings` array, model from `modelUsage`); anything else stops with no round (research R2) |
| R3-C3 | high | Plan edits during a phase merge with no new critique | spec.md:144-145 | changed | `milestone finish` runs the hash check before committing and stops until a new round covers the change (research R3, contract "finish"). Kept: the second `start` check running after the push; it stops before implementation and an empty branch costs nothing |
| R3-C4 | high | Secrets rule is marked Pass while Grok inherits the shell environment | plan.md:66-66 | changed | Verified (`env: options.env ?? process.env`). The secrets row is now Justified with a Complexity Tracking waiver; `milestone critique` runs the bridge with credential-like variables unset (`env -u`, names only); a stop would always fire because Claude Code sets `CLAUDE_CODE_MESSAGING_TOKEN`, which reached Grok in rounds 1–3 (research R1) |

## Round 2

- **Model**: grok-4.7-build **Date**: 2026-10-21 **Reviewed commit**: f30178b06a7cdb7d5761fabcfef15051455cc89a **Verdict**: needs-attention

Reviewer summary: block this plan. The critique gate can certify a tree the phase branch will not
implement, a required re-critique cannot run after squash-merge, one skip exempts every later phase,
and the write-capable Grok delegate is already enabled with deny rules that do not match the plugin.

| ID | Severity | Title | Location | Resolution | Reason |
|---|---|---|---|---|---|
| R2-C1 | high | Critique gate runs before start replaces the tree | tasks.md:76-76 | changed | Verified in SKILL.md (check in step 1, `git switch main && git pull` in step 4). The check now runs again on the new branch's files after the pull and stops before implementation; plan.md Summary says every phase (research R3) |
| R2-C2 | high | Re-critique of a changed plan cannot run after squash-merge | spec.md:144-145 | changed | Precondition now requires the branch diff to list only the artifacts whose hash differs from the record; per-artifact hashes keep the round that reviewed them; quickstart scenario 3 adds the post-merge flow. Sending all three blobs regardless is not possible without changing the plugin; the focus text names all three so Grok can read them (research R2) |
| R2-C3 | high | One plan-side skip permanently disables the gate | contracts/milestone-commands.md:24-28 | changed | Skip records store the artifact hashes they cover and the hash check applies to them; FR-010 binds skips to reviewed content. Binding a skip to a single phase as well: kept, since any content change already forces a new decision |
| R2-C4 | high | Write-capable Grok delegate stays reachable | tasks.md:38-55 | changed | Local deny rules added now in gitignored `.claude/settings.local.json` (delegate agent, `delegate` and `grok-delegate-runtime` skills, bridge `run`); T002 adds the same rules, pinning is required or T002 stops; T003 checks refusal without a live write run. Kept: stripping the parent environment and adding `disable-model-invocation` (plugin files, not ours; owner keeps secrets out of the session environment; the skill deny covers the command) |

## Round 1

- **Model**: grok-4.7-build **Date**: 2026-10-21 **Reviewed commit**: 0ab187a4312ead15a79360f9dff4a277009257a4 **Verdict**: needs-attention

Reviewer summary: do not ship this plan. It enables a write-capable Grok agent under a read-only
claim, the critique gate does not bind the artifacts that will be implemented, and the Greptile merge
check accepts the only review shape already observed while it can drop the squash-merge record.

SC-005: the owner judged the findings useful (five changes to the plan; R1-C1 is a security gap the
authoring agent missed).

| ID | Severity | Title | Location | Resolution | Reason |
|---|---|---|---|---|---|
| R1-C1 | high | Repo-wide plugin enablement ships a proactive write agent | plan.md:45-48 | changed | Verified in plugin 0.2.1 (`agents/grok-delegate.md`, bridge `sandbox: write ? undefined : "read-only"`). T002 now denies the delegate agent, delegate skill, and bridge `run`, and pins the revision if possible; `critique` checks the plugin version otherwise; Complexity Tracking row added (research R1) |
| R1-C2 | high | Authoring handoff critiques an empty branch diff | handoff.md:22-22 | changed | Partly stale: the artifacts were committed before this run and the diff listed all three. Handoff step 3 corrected; `critique` now requires `main...HEAD` to list spec, plan, and tasks, and a round without them is invalid (research R2) |
| R1-C3 | high | Critique freshness check misses the tree implementation will use | tasks.md:71-71 | changed | Freshness now compares recorded `git hash-object` hashes with the working-tree files (survives the squash, catches uncommitted edits); a round with `changed` resolutions leaves `Status: open` until the next round; model taken from the run's job file (research R2, R3) |
| R1-C4 | high | Merge can proceed with unanswered summary findings and a destroyed PR body | tasks.md:85-86 | changed | `merge` requires an answer for the latest summary URL and every inline URL (`--paginate`); skips are bound to the head SHA; the PR body is edited read-modify-write and the edit is refused if `Closes #` would disappear (research R4, R5) |
| R1-C5 | high | Principle V amendment over-authorizes reads and is not a tracked violation | plan.md:63-64 | changed | Amendment moved to Phase 1 (T001) before enablement; the grant names Grok's read-only repository reads and excludes `.env*` and secrets; `critique` stops if a `.env*` file exists; FR-012 and the Constitution Check rows updated (research R6) |
| R1-N1 | — | Next step: replace the Principle III waiver with a tested regression check | (next_steps) | kept | The owner approved the waiver in the plan; a tested script plus hook is revisited with CI (#18) |
