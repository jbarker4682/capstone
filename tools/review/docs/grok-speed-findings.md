# Grok critique speed findings

Review of how `tools-review` runs Grok Build (grok CLI 1.0.70) as the plan critic, and how to make a round faster without losing much accuracy. Read and propose only; nothing in the review pipeline was changed to produce this note.

Measured on this machine: grok 1.0.70 (`f50904eaee6c`, stable). `grok models` lists `grok-4.7` (default), `grok-4.7-build-fast`, `grok-4.6`, and `grok-4.5`. Spec 011 inputs today are 12 files, 2,816 lines, 226,886 bytes.

## Where the 10 minutes goes

A round is slow because the default build model spends it on model turns. It is not sitting on the 600-second background wait. For today's spec 011 set, every document is under 1,000 lines, so the whole set is 12 `read_file` calls in one turn if the model batches them. The speed lever to try first is that batching, plus `--reasoning-effort low` on `grok-4.7`. Keep the full-read check.

Today's spec 011 inputs:

| File | Lines | Bytes |
|---|---:|---:|
| `specs/011-agent-chat-app/spec.md` | 436 | 30,261 |
| `specs/011-agent-chat-app/plan.md` | 202 | 16,908 |
| `specs/011-agent-chat-app/tasks.md` | 674 | 65,164 |
| `specs/011-agent-chat-app/data-model.md` | 172 | 10,411 |
| `specs/011-agent-chat-app/research.md` | 594 | 51,077 |
| `specs/011-agent-chat-app/quickstart.md` | 69 | 3,643 |
| `specs/011-agent-chat-app/contracts/cli.md` | 49 | 4,264 |
| `specs/011-agent-chat-app/contracts/data-access.md` | 88 | 7,240 |
| `specs/011-agent-chat-app/contracts/roles.md` | 110 | 7,601 |
| `specs/011-agent-chat-app/contracts/schema-dsl.md` | 162 | 13,675 |
| `specs/011-agent-chat-app/contracts/tool-changes.md` | 109 | 6,782 |
| `.specify/memory/constitution.md` | 151 | 9,860 |
| **Total** | **2,816** | **226,886** |

All twelve are under the 1,000-line read cap. Inlined, they would be cut: the prompt-cut threshold is about 100 KB (issue #53). 227 KB is over that threshold.

### Known

- One successful invocation is what takes about 10 minutes (`specs/008-ai-review-agents/research.md` lines 84–85; issue #116). The sign-in probe is a separate one-turn run (`tools/review/src/critique.ts` lines 387–407). A no-read answer is about 9 seconds, one model call, 183 reasoning tokens, `toolCallCount: 0` (issue #106). An expired token used to burn about 10 minutes and then read nothing (issue #100); the probe exists so that path stops first.
- The process is `grok --prompt-file … --json-schema … --sandbox read-only --permission-mode dontAsk --disable-web-search --tools read_file,todo_write --disallowed-tools search_tool,use_tool --no-subagents --no-plan` (`critique.ts` lines 362–385). No shell tool, so the model cannot start a background shell. `--no-subagents` means it cannot start a child. `--json-schema` also suppresses the plan-mode follow-up.
- The background wait runs only while background work is still going, and it never cuts a running model turn short. If that wait expires, the process exits 1. Recorded rounds exit 0. So a finished round is not the 600-second timeout firing.
- `--no-wait-for-background` exits when the first turn ends and stops leftover background work, with exit code 0 (`grok-cli.md` lines 78–79; user guide `14-headless-mode.md` lines 632–634). It does not shorten a model turn. On this command it should change nothing, because nothing is left in the background. It is unsafe to add as a shortcut until a two-file probe shows the tool loop still finishes: the guide's "first turn" means the prompt's answer before later background wake-ups, and if this build instead treats it as the first model round, the run would exit before the JSON answer.
- `read_file` returns at most 1,000 lines (`tools/review/src/prompt.ts` lines 37–38; the tool also fails a read that is too large, and a skill body shares a 25,000-token cap). Several `read_file` calls can be issued in one turn. There is no documented cap for parallel `read_file` (only for image and video generation). Spec 011 needs 12 calls, one per file, with no `offset` or `limit`.
- Successful runs delete the session (`critique.ts` lines 574–576). `num_turns` and `signals.json` are not kept. Nobody has measured turns versus read calls versus reasoning for a good round (issue #116).

### Best picture, with the guesses marked

The model is called once per step. Tool results arrive on the next step. Local reads are cheap. Almost all of the wall time is model time: prefill of a growing transcript, plus reasoning, plus writing the JSON.

Two shapes both fit a 10-minute success and the 9-second empty answer:

- **Serial reads (guess, and the one issue #116 assumes).** About 13 model rounds: one file per round, then an answer round. At roughly 30–60 seconds each, that is about 10 minutes. Each round re-sends the system prompt and the files already read.
- **Batched reads (also possible).** The prompt already gives every line count (`prompt.ts` lines 68–70) and asks for read calls first. One round of 12 reads, then one answer round over ~60k tokens of markdown (227 KB). A long reasoning pass on that context can be several minutes by itself. Issue #70 says 4.7 sometimes writes the JSON in the same turn as the `read_file` calls; when that happens with no tool calls, the run ends unread. When the calls are present, the final structured object should be the later turn, which is why round 8 cites real line ranges (`specs/011-agent-chat-app/critique.md` lines 27–46).

The default model is whatever the CLI uses when `-m` is omitted. Rounds record that usage id as `grok-4.7-build`. Compaction, `todo_write`, and memory injection are possible extra rounds. `signals.json` has `compactionCount` (`critique.ts` lines 162–168), and successful runs throw it away, so this is unknown. The numerical match with the 600-second default is real, and the exit-0 evidence says it is not the timeout. Streaming timestamps are how to prove there is no idle gap after the last model response.

### Background wait, specifically

With `--no-subagents`, no shell tool, and `--json-schema`, a headless run can still wait after its last turn, but only if it started background work. This invocation starts none. Lowering `--background-wait-timeout` (default 600) does not shorten a model turn. `--no-wait-for-background` is not a speedup for critique until a probe shows the tool loop still completes.

## Models and reasoning

| Id | What it is |
|---|---|
| `grok-4.7` | Catalog name of the default. `-m grok-4.7` selects it. |
| `grok-4.7-build` | `modelUsage` id that rounds record (`critique.md` line 21; `critique.ts` lines 104–109). Issue #70 calls the default's change from `grok-4.6-build` to `grok-4.7-build`. Same default model as `grok-4.7`, reported with a `-build` ledger suffix. Not listed by `grok models`. `-m grok-4.7-build` was not sent. |
| `grok-4.7-build-fast` | Separate catalog model. The documented speed switch (`grok-cli.md` lines 27 and 36). Not described as the same weights on a faster serving tier. |
| `grok-4.7[fast=true]` | Serving-tier setting on that model: same model, faster serving. Documented as valid for `-m`. The built-in agent does not offer the picker. Not sent to the API (`grok-cli.md` lines 3, 38–39). |
| `grok-4.7-high-fast` | Flat id that bakes high effort and the fast tier. `grok models` does not list it. Not sent. |

`--reasoning-effort` / `--effort` accepts canonical levels `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. The model accepts only the levels its own menu advertises (`grok-cli.md` lines 49–52). `grok models` on this install prints names only, so the per-model menus for `grok-4.7` and `grok-4.7-build-fast` are not known. The default when the flag is omitted is not published. `grok inspect --json` showed no `default_reasoning_effort` among the non-secret keys. Issue #106's 183 reasoning tokens means the live default is not `none`. How each level scales time per turn is not documented. A short think is seconds (the 9-second empty answer). A long think on the full document set can be minutes. That ratio is a guess.

## Options, ranked by speed gained per accuracy lost

Triage rule, from `specs/009-workspace-generators/handoff.md` lines 15–17: a finding blocks only when it is a concrete failure, on the normal path, uncaught by any gate, and expensive to fix later. Round 8 is 6 high, 13 medium, 1 low, and every one was kept (`critique.md` lines 27–46). "Would survive triage" is a harsh score. Recall of those 6 high cross-document defects is the accuracy measure that matches how this review is actually used.

| Rank | Change | Time (guess) | Accuracy risk | Effort and constraints |
|---|---|---|---|---|
| 1 | Prompt: one `read_file` per file, all in the first turn, no `offset`/`limit`; no JSON until the tool results are back. Say each file is under 1,000 lines. | If reads are serial, from ~13 rounds to 2: on the order of several minutes, possibly half or more. If they are already batched, about 0. Also cuts the #70 same-turn JSON failure. | Low. The answer turn still sees every line. A parallel-call cap, if one exists, would fail the read check (partial reads are not retried, #106). | `prompt.ts` only. Full-read check stays. |
| 2 | `--reasoning-effort low` on the current model (`-m grok-4.7`). | Large if the answer turn is a long think; small if the time is serial prefill. The 183-token empty answer took 9 seconds, so short thinks are seconds. No documented multiplier per level. | Misses subtle wording notes (round 8's medium "stale research" items). Concrete cross-file contradictions usually remain at low effort. | One flag in `grokArgs` (`critique.ts` lines 366–385). Record the effort. ADR 0022 describes the invocation and should mention the new flags. |
| 3 | Ranks 1 and 2 together. | The candidate default. Guess: a spec 011 round moves from ~10 minutes toward roughly 3–6. | Same as rank 2, with a more stable read. | Same two edits. |
| 4 | `-m grok-4.7-build-fast`, with `--reasoning-effort low` if that model accepts it. | The catalog speed switch (`grok-cli.md` lines 27 and 36). Largest model-side cut. Treat the gain as unknown until measured. | A different catalog model, so different blind spots. This is the accuracy risk worth paying only if rank 3 is still too slow. | Same flag. Family check already rejects only a Claude prefix (`critique.ts` lines 497–501). |
| 5 | `--system-prompt-override` with a short reviewer prompt that still requires the reads. | Guess: meaningful prefill cut on every round. The coding-agent prompt is large and this jail has no repo to explore. | Tool calls might get worse if the override drops tool guidance. Must be probed. | Medium. Flag is on `grok --help`. |
| 6 | Drop `todo_write` from `--tools`. | Small. One less planning tool. | Low. `read_file` alone keeps the list non-empty (an empty list is ignored, research R1). | One argument. |
| 7 | Re-review mode: read only files whose hash changed, plus `constitution.md`, plus the previous round's findings. | The large cut for rounds 2 and 3. Unchanged spec 011 text is most of the 227 KB. | Misses a new contradiction against a file it did not re-read. | Breaks the every-line rule (#53, ADR 0022 lines 19–20, ADR 0044 lines 21–22). Replacement: the read check is every line of the files this round claims to cover, and `critique-verify` still hashes every covered file. First round of a spec stays full. |
| 8 | `explore` children read in parallel. | Wall clock might fall. Total tokens rise. The parent only gets summaries (user guide `16-subagents.md` lines 3 and 55). | High for this review. Round 8's findings are cross-document. The parent would be judging summaries. | Breaks #104. `linesRead` only walks the main `chat_history.jsonl` (`critique.ts` lines 191–221 and 362–364). Replacement: union the same numbered `read_file` results across every session directory under the run's sessions folder, and give children `read_file` only. The guide also says the model cannot pick the built-in `explore` type by name (`16-subagents.md` lines 61–71), while `grok-cli.md` line 82 lists it. A custom `--agents` reader is the reliable version, and it is more work than rank 3. |
| 9 | `--background-wait-timeout` or `--no-wait-for-background`. | About 0 on the current command. | The second flag can drop the answer if "first turn" means the first model round. A timeout expiry exits 1 and records nothing. | Do not add them for speed. |
| 10 | Inline the files, or concatenate them. | Removes tool rounds. | 227 KB is over the ~100 KB cut (#53). Concatenation breaks `file:line` locations in the record. | Do not. |
| 11 | Smaller context window. | Can force an earlier compact. | The answer is then written from a summary. The read check can still pass. | Do not. |

### Subagents and proof of reading

Child sessions are on disk during the run (`critique.ts` lines 171–178; issue #104). `grok trace <id> [--local] [--json]` exports one session (`grok-cli.md` line 198); whether a trace includes children is not specified. `streaming-json` on the parent shows the parent's tool calls. The numbered `read_file` lines the checker already understands live in each session's `chat_history.jsonl`. Walking every session directory under the run's sessions folder would make child reads provable. The accuracy cost remains: the parent answers from summaries, and this review's value is cross-document contradictions.

### Constraints, and what would replace them

| Constraint | Why it exists | What replaces the guarantee |
|---|---|---|
| Every line of every document returned by `read_file` | Issue #53. Grok sometimes answered from excerpts or file names. Prompts over about 100 KB are cut. | Keep it for a full round. For a re-review, require every line of the files that round claims to cover, and keep hashing every covered file in `critique-verify`. |
| bubblewrap jail, read-only sandbox, tool allow-list, no web, no shell | Research R1 and #53. `read_file` is not confined by `--cwd` or permission rules. | Unchanged. A custom read-only child must still run inside the same jail. |
| `--no-subagents --no-plan` | Issue #104. Child and plan-step reads are absent from the main `chat_history.jsonl`. | Union child `chat_history.jsonl` files with the same line parser, and restrict children to `read_file`. |
| Retry when the run reads nothing (up to 3) | Issue #106. A one-turn invented review costs seconds. A partial read still fails immediately. | Unchanged. |
| One-turn sign-in check first | Issue #100. A signed-out run used to take about 10 minutes and then read nothing. | Unchanged. |
| No `-m` or `--reasoning-effort` today | Defaults. Rounds recorded `grok-4.7-build`. | Pass `-m grok-4.7` and `--reasoning-effort low`, and record both. ADR 0022 should mention the flags. |
| Reviewer is a different family from Claude | ADR 0022. | Unchanged. `grok-4.7` and `grok-4.7-build-fast` both satisfy it. The family check rejects a Claude prefix (`critique.ts` lines 497–501). |

## Recommended configuration

### Default, for a full spec round

```text
-m grok-4.7
--reasoning-effort low
```

Leave the rest of `grokArgs` as it is, including `--no-subagents`, `--no-plan`, `--json-schema`, and the jail. Change the prompt so the first turn is exactly one `read_file` per listed file, with no paging when the prompt's own line count is at most 1,000, and the JSON is produced only after those results. Keep the every-line check.

`--reasoning-effort low` is the effort to benchmark, not a claim that the current default is `high`. Nothing on this install advertises the default level.

### Cheaper re-review, after a few edits

Same flags, but `-m grok-4.7-build-fast` and `--reasoning-effort low` if the benchmark accepts it. Send only changed documents, `constitution.md`, and the previous round's finding table. The prompt asks for findings that are still true or new, and the read check applies to that smaller set only. Use the full default for the first round and whenever a contract or data model changed.

## Benchmark

Use a throwaway copy of spec 011's documents and the constitution. Do not write `specs/011-agent-chat-app/critique.md`. Run the same `bwrap` arguments. On success, log and then delete the session, after copying counters out.

### Arms

1. Today's flags (baseline).
2. Baseline plus the batched-read prompt.
3. Baseline plus `--reasoning-effort low`.
4. Batched prompt plus `--reasoning-effort low` (the proposed default).
5. `-m grok-4.7-build-fast` with the batched prompt.
6. Arm 5 plus `--reasoning-effort low`.

Skip `[fast=true]`, subagents, and `--no-wait-for-background` until 1–4 are measured. One two-file probe with `--no-wait-for-background` is enough to see whether the process still emits `structuredOutput` after a read.

### Measure, per run

- Wall time around the `bwrap` invocation.
- From stdout JSON: `num_turns`, `usage` (`input_tokens`, `output_tokens`, `reasoning_tokens`, both cache fields), `modelUsage` key and `modelCalls`. `--json-schema` already forces `--output-format json` (`grok-cli.md` line 98), so this does not require keeping the session.
- From `signals.json` before the temp directory is removed: `toolCallCount`, `toolsUsed`, `compactionCount`.
- From `chat_history.jsonl`: how many assistant rows contain `read_file`, and whether the 12 calls share one row.
- Findings: count, severity, file, line range, title.
- Recall against round 8's six high items (R8-C1 through R8-C6): soft-delete history actor, admin password file mode, drift check not in a task, schema-helper API mismatch, soft-delete columns the writer cannot set, install missing tenant name and app version.
- Of the new findings, how many meet all four triage conditions. Expect this number to be near zero even for the baseline, because round 8's were all kept.

### How many runs

Three successful runs of arms 1 and 4. One successful run of arms 2, 3, 5, and 6. If arm 1's wall times differ by more than about 2 minutes, or any arm no-read-retries more than once, add runs of that arm until there are three successes. Report the no-read retry rate beside the median. Do not count a 9-second failed attempt inside the success median.

Per-turn time needs a clock on events. `streaming-json` is the format that emits one object per model response (`grok-cli.md` lines 94–96). Because `--json-schema` forces `json`, take per-turn timing from a twin run without the schema, or from timestamps if `updates.jsonl` has them (not confirmed). `grok usage <id>` is per session and per turn for tokens and cost, not duration (`grok-cli.md` line 185). The critique jail bind-mounts a temp sessions directory, so `grok usage` has to be pointed at that directory before it is deleted.

## Flags and behavior used

Confirmed in `grok-cli.md` (checked against grok 1.0.70) or by `grok --help` / `grok models` run for this note:

| Item | Status |
|---|---|
| `-m` / `--model`. Catalog from `grok models` on 1.0.70: `grok-4.7` (default), `grok-4.7-build-fast`, `grok-4.6`, `grok-4.5`. | Confirmed, this machine. |
| `grok-4.7-build` is the `modelUsage` id rounds record. Issue #70 calls the default's change from `grok-4.6-build` to `grok-4.7-build`. `grok models` prints `grok-4.7`. | Confirmed as the recorded usage id. Not listed by `grok models`. `-m grok-4.7-build` was not sent. |
| `grok-4.7-build-fast` is a separate catalog model and the documented speed switch (`grok-cli.md` lines 27, 36). | Confirmed as a catalog id. Not described as the same weights on a faster tier. |
| `grok-4.7[fast=true]` is a serving-tier setting on that model. Valid for `-m`. The built-in agent does not offer the picker. `grok-4.7-high-fast` is a flat id that bakes high effort and the fast tier; `grok models` does not list it (`grok-cli.md` lines 3, 38–39). | Documented. Neither string was sent to the API. |
| `--reasoning-effort` / `--effort`. Canonical levels `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. The model accepts only its own menu (`grok-cli.md` lines 49–52; `grok --help` shows the flag, not the levels). | Flag confirmed. Per-model menus are not in `grok models` output. |
| Default effort when the flag is omitted. | Not published. `grok inspect --json` showed no `default_reasoning_effort` in the non-secret keys. Issue #106's 183 reasoning tokens means the live default is not `none`. How each level scales time is not documented. |
| `--no-subagents`, `--no-plan`, `--json-schema` (implies `json`), `--output-format json` fields `num_turns`, `usage`, `modelUsage`, `--max-turns`, `--tools`, `--disable-web-search`, `--sandbox read-only`, `--system-prompt-override`. | Confirmed, `grok-cli.md` and `grok --help`. |
| `--background-wait-timeout` default 600; `--no-wait-for-background`. Hidden from `grok --help`. | Confirmed in `grok-cli.md` lines 78–79 and user guide `14-headless-mode.md` lines 632–634. |
| `grok usage`, `grok trace <id> [--local] [--json]`. | Confirmed in `grok-cli.md` lines 185 and 198. Trace contents for child sessions are not specified. |
| `read_file` cap of 1,000 lines; parallel tool calls. | 1,000 lines is in `prompt.ts` lines 37–38 and matches the tool. Parallel calls are how this agent runs. No documented `read_file` batch limit. |
| Subagent transcripts are separate, and the parent sees a summary. Child sessions are on disk during the run (`critique.ts` lines 171–178; issue #104). | Confirmed. |

```
Changed:   grok-speed-findings.md (this note)
Verified:  read-only measurements already recorded above. No critique run. No timed benchmark.
Not done:  no timed runs, so every minute estimate is a guess. -m grok-4.7[fast=true], grok-4.7-high-fast, and grok-4.7-build were not sent.
Follow-up: benchmark arms 1 and 4 first; add the fast catalog model only if low effort on grok-4.7 is still too slow.
```
