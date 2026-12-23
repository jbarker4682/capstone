# tools-review

Review checks for the milestone workflow (spec 008): the critique of a spec's plan by Grok, Gemini and a blind
Claude, and Greptile's review of a pull request. It also runs design consults (#130, ADR 0051), where the same three
answer an open design question and then cross-examine each other.

- **Used by:** the skills call the bin; nothing imports it.
- **Records:** critique records and consult folders live under the governance root, `$GOV_DIR`, not in this
  repository; where it is and how its commits work: [Where things live](../../docs/ai-workflow/process.md#where-things-live).

```bash
node tools/review/bin/review.js <command> [args]
```

---

## Competencies

What this project does for items of the [competency register](../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: [How the critique calls the reviewers](#how-the-critique-calls-the-reviewers) and
[How a consult works](#how-a-consult-works).

### Implemented

- **[AI-assisted engineering: specs, critique, consult, AI PR review](../../docs/competencies.md#ai-assisted-engineering-specs-critique-consult-ai-pr-review):**
  the multi-model critique and consult, and the checks on Greptile's pull request review. Diagrams: both above.
- **[Milestones, one issue per change, squash PRs, reviewed merges](../../docs/competencies.md#milestones-one-issue-per-change-squash-prs-reviewed-merges):**
  `pr-check` and `pr-findings`.
- **[Agents stop at open gates: hook, rules card, checked triage format](../../docs/competencies.md#agents-stop-at-open-gates-hook-rules-card-checked-triage-format):**
  `critique-verify`'s check of each `kept` reason.
- **[Tooling keys read from Bitwarden inside the tool's process](../../docs/competencies.md#tooling-keys-read-from-bitwarden-inside-the-tools-process):**
  the Grok and Gemini keys through `tools-secrets`, with no key file (#272). Diagram:
  [How the critique calls the reviewers](#how-the-critique-calls-the-reviewers) (its preflight).

### Planned

Nothing open for this project; the register lists the AI workflow items still to come.

---

## Commands

Every check and message is in
[`specs/008-ai-review-agents/contracts/review-cli.md`](../../specs/008-ai-review-agents/contracts/review-cli.md),
except `critique-run`'s and the `backlog` resolution, which changed with ADR 0047, ADR 0053 and ADR 0104 (#116, #110,
#134, #56) and are listed below.

Exit codes: `0` pass, `1` a check failed (one line per reason on stderr), `2` usage error.

| Command | Does |
|---|---|
| `critique-run <spec-dir> [--grok-model <id>] [--gemini-model <id>] [--claude-model <id>] [--effort <level>]` | sends spec, plan, tasks, design documents, the constitution and the standing rules (`docs/ai-workflow/standing-rules.md`) to the three consult seats (Grok, Gemini and a blind Claude), one request each, and records one round in `$GOV_DIR/<spec-dir>/critique.md` when all three answer; when `critique.md` already has rounds, the request also carries their findings and resolutions, which no finding may cite; each seat keeps at most 5 `critical` or `high` findings (the rest go to `rejected.json`) and lists points below the four-test triage rule as notes, written under `### Notes` in the round; models default to `grok-4.7`, `gemini-4-argon` and `claude-opus-5-5`, effort to `high` for all three, and `--effort` must be a level all three take (`low`, `medium` or `high`); at most 3 rounds per change |
| `critique-verify <spec-dir> [--update-status]` | checks the record is complete (every finding `changed`, `kept`, or `backlog` with an issue number, each with a reason), each `kept` reason in the latest round starts with `Note (rule N): ` or `Contention (<record file>, <finding id>): ` (the triage rule in [`docs/ai-workflow/owner-communication.md`](../../docs/ai-workflow/owner-communication.md), ADR 0066; earlier rounds are not checked), and its hashes match the files; `--update-status` writes `complete` or `open` |
| `critique-skip <spec-dir> --reason <text>` | owner only: records a skip bound to the current files |
| `consult-run <consult-dir> [--max-rounds <2\|3>] [--seats <grok,gemini,claude>]` | puts the question in `<consult-dir>`, a folder under `$GOV_DIR` (`brief.md`, `consult.json`), to Grok, Gemini and a blind Claude for 2 rounds (a third only with `--max-rounds 3` and an open disagreement); writes `round-<n>.json` and `synthesis.md` there; see [How a consult works](#how-a-consult-works). `--seats` is a calibration: only the named seats answer round 1 alone (the exact request a full run sends), recorded in `dist/reports/tools/review/consult/<consult>/<time>/`, never in the consult folder |
| `pr-check <pr>` | checks Greptile's latest summary covers the head commit and every item is answered (a 5/5 summary counts as answered; each inline comment still needs an answer); prints `verified <sha>` |
| `pr-findings <pr> --from <file>` | writes the answers into the PR body's `## Review findings` section |
| `pr-skip <pr> --reason <text>` | owner only: records a skip bound to the head commit |

---

## How the skills call it

- `/review-critique <spec-dir>` (`.agents/skills/review-critique/SKILL.md`): `critique-run`, then
  resolutions, then `critique-verify --update-status`.
- `milestone` (`.agents/skills/milestone/SKILL.md`): `critique-verify` in `start` and `finish`;
  `pr-check` and `pr-findings` in `review`; `pr-check` in `merge`, whose SHA goes to
  `gh pr merge --match-head-commit`.
- `/consult` (`.agents/skills/consult/SKILL.md`): `new` drafts the consult folder, `run` runs `consult-run`,
  `read` reports the synthesis.
- `.claude/settings.json` denies agents both skip commands; the owner runs them with `!`.

---

## How the critique calls the reviewers

`critique-run` asks the same three seats as a consult (`seatsWith()` in `src/consult/functions/seats-with.ts`; ADR
0047, ADR 0053), at once, with the settings in the consult's [Seats](#how-a-consult-works) table. Each API seat is
one `ApiReviewAdapter` (`src/vendors/types.ts`) in its vendor's folder (`src/vendors/x-ai/responses-adapter.ts`,
`src/vendors/google/interactions-adapter.ts`), registered in `src/vendors/registry.ts`, with its default model
from [`@jrb-capstone/ai-models`](../../packages/ai-models/README.md) (ADR 0110); `src/vendors/functions/ask-reviewer.ts`
sends every adapter's requests the same way. The Claude seat is not yet one of those adapters:
`src/consult/functions/seats-with.ts` and `src/consult/types.ts` import the Anthropic option by name, and their 4
`capstone/no-option-branching` findings are recorded in this project's `eslint-suppressions.json` until Claude becomes a
registered reviewer option like the others (#60). A round counts only when all three answer:

[View in Mermaid Chart](https://mermaid.ai/d/727eda87-cf08-40d5-a6ab-6fe7d0b6df92)

```mermaid
flowchart LR
  A["uncommitted check"] --> B["round-cap check"] --> C["preflight: every seat (keys from Bitwarden, claude --version)"]
  C --> D["lock and run folder: critique-runs/TIME/"]
  D --> E["Grok, Gemini and Claude in parallel (consult/functions/seats-with.ts: vendors/functions/ask-reviewer.ts per registered adapter, vendors/anthropic/functions/ask-claude.ts)"]
  E --> F{"all three answered?"}
  F -- no --> X["exit 1, no round; every attempt kept in raw/"]
  F -- yes --> G["HEAD and files unchanged?"] --> H["location check: file sent, lines exist"]
  H --> I["rejected.json for the others"]
  H --> J["one round in critique.md"]
```

| Seat | Endpoint | Key | Default model and effort |
|---|---|---|---|
| Grok | `https://api.x.ai/v1/responses` (Responses API; the schema in `text.format`) | `XAI_API_KEY` from the Bitwarden tooling project, in `Authorization` | `grok-4.7`, `high`, temperature 0.7, top_p 0.95, a `prompt_cache_key` per seat and run (output cap 128,000 visible tokens; #134) |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/interactions` (Interactions API; the schema in `response_format`) | `GEMINI_API_KEY` from the Bitwarden tooling project, in `x-goog-api-key` | `gemini-4-argon`, thinking level `high`, seed 42 (output cap 65,536 tokens, thinking included) |
| Claude | `claude -p`, blind, on the owner's subscription ([The blind Claude seat](#how-a-consult-works)) | none | `claude-opus-5-5`, `high` |

- **Why the Responses API for Grok**: Grok's chat completions send nothing while it reasons (about 15
  minutes on spec 011), and a network hop drops the quiet connection; xAI still finishes and bills the
  answer. The Responses API streams reasoning summaries at most 5 seconds apart. Gemini's OpenAI-compatible chat
  endpoint sent nothing for 32 minutes at high effort (#116), so the critique's Gemini is on the Interactions API
  too.
- **Timeouts**: there is no wall-clock round deadline; a request with no data for 15 minutes fails (Google's and xAI's documented read timeouts; #134), and every socket has TCP keep-alive (30 s). A run stopped with Ctrl-C, SIGTERM or SIGHUP records `outcome: "interrupted"` in `run.json` and removes the lock.
- **Uncommitted check**, first: every artifact and design document committed, and the constitution and standing
  rules too, since every round sends them as citable context without hashing them into the record (`commit the
  artifacts first: <name>`, every one printed at once; `uncommitted()` in `src/critique/functions/open-record.ts`,
  which `critique-skip` runs without the two, as it sends nothing); then `critique.md` itself committed in the
  governance repository (`commit the critique record first: ...`).
- **Preflight**, before the lock, the run folder or any call, every problem printed at once: both keys readable
  from the Bitwarden tooling project, and `claude --version` starting with the Claude seat's own environment (its
  output goes in `run.json` as `claude_version`). A key that cannot be read prints `<Seat>: API key not readable: <why>`, where the reason names
  a setting that is not set (`CAPSTONE_TOOLING_BWS_TOKEN`, `CAPSTONE_TOOLING_BWS_PROJECT_ID`), what `bws` said
  (its first stderr line, the token masked), or a key that is missing, held twice or empty; never a value.
- **Keys** come from the developer's Bitwarden tooling project, read with `bws` inside this process by
  [`tools-secrets`](../secrets/README.md) (`readApiKey` in `src/vendors/functions/read-api-key.ts`, ADR 0089): the token reaches `bws`
  only as `BWS_ACCESS_TOKEN` in its own environment, and no key is read from a file or from this process's
  environment. A key is sent only in its request header, never printed or saved. Setup:
  [Developer credentials (Bitwarden)](../../docs/walkthrough/developer-setup.md#3-developer-credentials-bitwarden).
- **Prompt**: the review instructions as the system message (Gemini's `system_instruction`, Claude's
  `--system-prompt`); every file in full as the user message (Claude's stdin), each under a line
  `=== <path> (<n> lines) ===`, every line numbered `n→text`, so findings cite real lines. The models have no
  tools, so they cannot skip a file or read anything else. A spec 011 round is about 65k input tokens. The
  instructions give the four-test triage rule for `critical` and `high`, at most 5 of those per seat, and notes for
  points below it. When `critique.md` already has rounds, the user message ends with their findings and resolutions
  under `=== Prior critique rounds (read-only context, not a file to cite) ===`.
- **Answer**: a strict JSON schema (`OUTPUT_SCHEMA` in `src/critique/constants.ts`, with a verdict, a summary, findings and
  notes, without `$schema` or `minLength`, which the Interactions API may refuse); the answer is checked again
  here, and an API seat's answering model must not be a Claude model. `--effort` sets `reasoning.effort` for
  Grok, `thinking_level` for Gemini and `--effort` for Claude, and must be a level each one's documentation lists
  (Grok: `low`, `medium`, `high`, `xhigh`; Gemini: `low`, `medium`, `high`; Claude: `low`, `medium`, `high`,
  `xhigh`, `max`; each model's `efforts` in `@jrb-capstone/ai-models` and `CLAUDE_EFFORTS` in
  `src/vendors/anthropic/constants.ts`, with the pages). Any other exits 2
  before a request, naming each seat that does not take it.
- **Attempts**: each seat gets up to 5 (4 retries), each with the same request.
  Each retry waits 1, 2, 4 or 8 seconds plus up to a second of random jitter, as Google's SDK and xAI's
  rate-limit page do. How often an attempt is tried again depends on how it ended (its outcome, in
  `meta.json`), as each provider documents it (each adapter's `errorDecision` and `parseReply`):
  - up to 4 times: a network error, a stream that ends before its last event, a 429, 408 or 5xx reply;
    Grok's `error` or `response.failed` event; Gemini's error codes `rate_limit_exceeded`,
    `resource_exhausted`, `aborted`, `request_timeout` and the server errors (`unavailable`,
    `service_unavailable`, `internal_server_error`, `bad_gateway`, `api_error`); a `claude -p` that exits
    without a `result` event;
  - once: Gemini's `deadline_exceeded` or `gateway_timeout` (504), a `not_found` in the stream, and an
    interaction that ends `failed`;
  - never: a quota or billing error (`quota_exceeded`, `payment_required`, 402), a refusal, an answer cut
    at the output limit, blocked or incomplete, a cancelled interaction, a refused key (401, 403) or another
    4xx, `unimplemented` (501), an answer that is empty, does not parse or does not match the schema, a
    Claude model from an API seat, a `claude -p` run that reached its `result` event or was stopped by a signal.
  Each failed attempt prints
  `<Seat> attempt <n> of 5 failed: <reason>; data in <attempt folder>`. Every attempt, used or not, is
  kept in `$GOV_DIR/<spec-dir>/critique-runs/<time>/`, committed with `critique.md` in the governance repository
  ([Run data](#run-data)).
- **Stats**: every attempt prints `<Seat> attempt <n>: <s> s, tokens <in> in / <out> out /
  <reasoning> reasoning` (`?` for a count the API leaves out).
- **Locations**: a finding is kept only when its file was sent and its lines exist in it
  (`1 <= line_start <= line_end <=` the file's line count). Any other prints
  `<Seat> finding "<title>" rejected: <reason>` and goes to `$GOV_DIR/<spec-dir>/critique-runs/<time>/rejected.json`
  (each with the seat, the title, the reason and the finding as written).
- **Round**: one round holds the three answers. The Reviewer field lists the three seats, the Model field each
  seat's model, effort and attempts, and the findings table has a Reviewer column. The verdict is
  `needs-attention` when any seat says so.
  `round <n> (review round <k> of 3): <count> findings from Grok, Gemini and Claude` is printed, then the findings
  as untrusted text.
- **Failures** that record no round: `the critique run failed: <seats> gave no valid answer`; `<name> changed
  during the run` when HEAD or a covered file changed before the answers came back; a fourth round with these
  reviewers (`has had 3 review rounds`). Rounds from before ADR 0047 do not count toward the cap; rounds by the
  chat-endpoint Gemini (`Gemini (Google API)`) do.
- **After round 3**, a finding still valid is resolved `backlog`, with a reason that names its Backlog
  issue, for example `#120 (high), Grok and Gemini`.
- `$GOV_DIR/<spec-dir>/critique.md.lock` keeps two runs apart and names the process that holds it; it is removed on
  every exit, Ctrl-C, SIGTERM and SIGHUP included. A run killed outright (SIGKILL, a power cut) leaves it:
  the next run says whether that process is still running, and the owner deletes a stale lock by hand.
- `tasks.md` is hashed with its checkboxes cleared, so ticking finished tasks does not make a
  critique stale.
- Why not the `grok` CLI: it cut prompts over about 100 KB and often answered from the file names
  without reading them, which needed a `bwrap` jail, a read check on its session files, and retries.
  The measurements are in [`docs/critique-speed.md`](docs/critique-speed.md).

---

## How a consult works

A consult is a decision aid, not a gate (ADR 0051). Its folder, `$GOV_DIR/<spec-dir>/consults/<name>/`, is
committed in the governance repository with the work it informs; its scope files are files of this repository.

[View in Mermaid Chart](https://mermaid.ai/d/6b08f4f6-c1df-4c5d-ad83-deebdf4a0d74)

```mermaid
flowchart TD
  subgraph IN["Consult folder, committed in the governance repository: GOV_DIR/specs/SPEC/consults/NAME/"]
    BR["brief.md: the question, in prose"]
    CJ["consult.json: question ids + scope paths"]
  end
  RUN["tools-review: review.js consult-run DIR, --max-rounds 2 or 3"]
  IN --> RUN
  RUN --> BUN["Bundle (tools/review/src/consult/functions/consult-prompt.ts): manifest, brief, scope files with numbered lines, closed-world rules"]
  BUN --> ROUND
  subgraph ROUND["One round: three seats in parallel"]
    GK["Grok: xAI Responses API, high, streamed, store false"]
    GM["Gemini: Interactions API, high, streamed, store false"]
    CL["Claude: claude -p, Opus 5.5 high, no tools, safe mode, empty cwd"]
  end
  ROUND --> QC{"Quote check (tools/review/src/consult/functions/check-answer.ts): file in manifest, lines in range, quote on a cited line or within 2 lines"}
  QC -- pass --> VER["Verified items, ids like A3 or A:Q2"]
  QC -- fail --> REJ["Rejected items, with reason"]
  VER --> REC["round-N.json in the consult folder"]
  REJ --> REC
  REC --> MORE{"Another round? Round 2 always; round 3 only with --max-rounds 3 and an open disagreement"}
  MORE -- yes --> NEXT["Next round prompt: bundle + verified items as Reviewer A, B, C; agree, disagree, tradeoff, retract by id"]
  NEXT --> ROUND
  MORE -- no --> SYN["Synthesis by code (tools/review/src/consult/functions/render-synthesis.ts): consensus, single-model catch, open disagreement, tradeoff, retracted, rejected, missing context, experiments"]
  SYN --> OUT["synthesis.md in the consult folder; the owner decides"]
  ROUND -. every attempt .-> RAW["raw/round-N/SEAT/attempt-K/ in the consult folder: request, reply, events, meta"]
```

- **`consult.json`**: `{ "title": "…", "questions": [{ "id": "Q1", "text": "…" }], "scope": ["<repo path>", …] }`.
  The run refuses a missing `brief.md` or `consult.json`, a scope path outside the repository or not a file, a
  scope path listed twice or a symlink to a file outside the repository, a bundle file that is binary (a NUL
  byte) or not valid UTF-8, a question id given twice, and a folder that already has `round-1.json`, or
  `run.json` from a run stopped in round 1: a run that was stopped or failed part-way keeps its data, and the
  question goes in a new folder (there is no resume).
- **Side reviews**: any review or second opinion outside `/review-critique` and `/milestone review` is a consult
  folder run with `consult-run`, in full or one seat with `--seats`, never through the Grok or Gemini chat apps
  (ADR 0053, constitution Principle V).
- **Preflight**, before the lock, the run folder or any call, every problem printed at once: `consult.json` and
  `brief.md` committed in the governance repository and every scope file in this one (`commit the bundle first:
  <path>`), so the commits hold exactly what was sent; each asked API seat's key readable from the Bitwarden tooling project; and, when the Claude seat is asked,
  `claude --version` starting with the seat's own environment (its output goes in `run.json` as
  `claude_version`). A calibration checks only the seats it asks.
- **Seats** (`CONSULT_SEATS` in `src/consult/constants.ts`), each with up to 5 attempts, retried as in
  critique-run's Attempts above:

  | Seat | How | Model and effort |
  |---|---|---|
  | Grok | `https://api.x.ai/v1/responses`, key in `Authorization` | `grok-4.7`, effort `high`, temperature 0.7, top_p 0.95, one `prompt_cache_key` per seat and run, output cap 128,000 visible tokens, `store: false` (#134) |
  | Gemini | `https://generativelanguage.googleapis.com/v1beta/interactions`, key in `x-goog-api-key`, streamed, `store: false` | `gemini-4-argon`, thinking level `high`, seed 42, output cap 65,536 tokens, thinking included (the documented cap of one streamed call; #134) |
  | Claude | `claude -p` on the owner's subscription (`src/vendors/anthropic/functions/ask-claude.ts`) | `claude-opus-5-5`, effort `high` |

- **Why the Interactions API for Gemini**: at high effort it streams a thought summary every few seconds,
  where the chat endpoint sent nothing for 32 minutes. `store: false` opts out of Interactions storage and
  Google AI Studio logs (and, on Grok, xAI's response storage); Google's Paid Services still retain prompts and
  outputs 55 days solely for abuse monitoring, and xAI retains API requests and responses 30 days for audit and
  abuse prevention.
- **The blind Claude seat**: `--safe-mode` (no CLAUDE.md, skills, hooks or installed plugins),
  `--restricted`, `--strict-mcp-config` (no MCP servers), `--tools ""`, `--no-session-persistence`, an empty
  working folder outside the repository (no project CLAUDE.md, AGENTS.md or memory), and in its environment
  only `HOME`, `PATH`, `CLAUDE_CODE_STARTUP_FAILURE_RESULTS=1` (a startup failure ends in a `result` event
  that names it) and `CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK=1` (a refusal is not answered by another model);
  an `ANTHROPIC_API_KEY` can never move it to paid API billing. The bundle goes in on stdin.
  Every run checks the first stream event: no tool but `StructuredOutput`, no MCP server, and API key source
  `none`; otherwise the answer is refused and not tried again. A run that ends in a `result` event is never
  tried again, whatever its exit code: a startup failure, a refusal, a rejected rate limit or billing error,
  or any other error (`claude` has already retried the API itself). Neither is a `claude` stopped by a signal nor
  one that could not start. Only a run that exits without a `result` event is tried again,
  up to 4 times.
- **Answer**: a strict schema (`CONSULT_SCHEMA` in `src/consult/constants.ts`), checked again here because
  Gemini ignores some keywords. Every quote is then checked against its cited lines
  (`src/consult/functions/check-answer.ts`):
  one unbroken excerpt from one line, without the `n→` prefix or ellipses, on a cited line or within 2 lines of
  the cited range (the Grok calibration, 2026-11-08, cited 9 verbatim quotes 1 or 2 lines off). The citation is
  never rewritten: a quote found only in that margin is kept and noted. The check proves a quote is
  on its lines, not that it supports the claim: the smoke run (2026-11-05) passed a disagreement whose
  citation was the brief's "The question is whether that rule is right."
- **Tokens** are printed as each API reports them: Grok's output count includes its reasoning; Gemini counts
  its thought tokens apart from its output.
- **Rounds**: round 1 is the same text for all three seats. From round 2 each seat sees the checked items so
  far under anonymous labels, with its own label, and responds by id; it may retract its own finding only
  with a citation that passes the check. A seat with no valid answer sits the round out; with fewer than two
  answers the run writes what it has and exits 1.
- **Record**: `round-<n>.json` holds the mode (`consult` or `calibration`), the commit, each bundle file's
  SHA-256, the label-to-seat map, each seat's requested and answering model, effort, every attempt (its folder,
  time and problem), time and tokens or its problem, the checked items, the rejected ones (each with its
  reason, the item as written, the citation that failed and the text of the lines it cites), and notes: a
  question a seat gave no position on, a `changed_by` id that names no item, and a quote kept within 2 lines of
  its citation (with `cited`, the cited lines' text, and `found_on`, where the quote is). A rejected citation
  records `found_on` too whenever the quote is elsewhere in the file. A second position on one question
  is rejected; the first is kept. Every attempt's data is in `raw/` beside it ([Run data](#run-data)).
- **Synthesis** (`src/consult/functions/render-synthesis.ts`): each question's positions by round, with what changed them and the
  stances on them; findings grouped as open disagreement, tradeoff, consensus, single-model catch, or
  retracted, ordered by agreeing seats and then severity; then the rejected items, missing context, and
  experiments needed. No model writes it.
- `<consult-dir>/consult.lock` keeps two runs apart and names the process that holds it; it is removed on
  every exit, as critique-run's lock is.

---

## Run data

Every critique-run and consult-run writes everything it sends and receives as it happens, so a failed, cut or
killed run can be diagnosed from its folder (#134, `specs/011-agent-chat-app/reviews/consult-seats-failure-seams.md`,
private `capstone-governance-logs` archive).

| Run | Folder |
|---|---|
| critique-run | `$GOV_DIR/<spec-dir>/critique-runs/<time>/`, committed with `critique.md` in the governance repository |
| consult-run | the consult folder under `$GOV_DIR`, committed there |
| consult-run `--seats` (a calibration) | `dist/reports/tools/review/consult/<consult>/<time>/` |

- `run.json`: the command, mode, arguments, seats, commit, process id, Node version and platform, the names
  (never the values) of the environment variables, and each bundle file's characters, bytes, lines and CRLF
  endings; at the end, the outcome: finished with its exit code, failed with its stack, or interrupted with
  its signal.
- `run.log`: every line the run printed, with its time.
- `rejected.json` (critique-run only, when a finding was left out): each finding whose file or lines do not hold, or
  that is past its seat's 5 `critical` or `high` findings.
- `raw/round-<n>/<seat>/attempt-<k>/` (critique-run: `raw/<reviewer>/attempt-<k>/`):
  - `request.json`: the body as sent (the Claude seat: its arguments, the names of the variables passed, and
    stdin);
  - `reply.sse` (the Claude seat: `stdout.jsonl` and `stderr.txt`): every byte as it arrived, appended as it
    came;
  - `events.jsonl`: the request (headers with the key redacted, its SHA-256), the response status and headers,
    each chunk's size, and the end or the error (code, errno, syscall, address, port, and whether it came before
    the response, after the headers, or after n bytes);
  - `meta.json`, written when the attempt ends: status, time, bytes, error, problem, its `outcome` and the
    provider's error `code`, whether it was `billed` (`yes`, `no`, or `maybe` for a stream that ended without
    its usage), whether its outcome allows a `retry` and the `wait_ms` before the next attempt, the usage as
    the provider sent it (Grok's `cost_in_usd_ticks` too), the response id, the model that answered, a Grok
    `refusal` and Gemini's `interaction_errors`. The Claude seat adds its whole `modelUsage`, `total_cost_usd`,
    and, when present, `api_error_status`, `terminal_reason`, `api_retries`, `rate_limit_events` and
    `refusal_events`.
- Each event and log line has the real wall-clock time and a monotonic time; a monotonic gap smaller than the
  wall-clock one shows the machine slept.

---

## Tests

```bash
pnpm nx run tools-review:unit --skip-nx-cache
```

- **Fakes:** unit tests use a fake process runner, a fake HTTP request, and a fake `bws` that lists a Bitwarden
  project's keys (`src/tests/mocks/fake-vault.mock.ts`), so no test reads a real key.
- **Real calls:** `src/functions/tests/post-request.unit.ts` runs the real request against a local server, and
  `src/functions/tests/run-process.unit.ts` the real `git hash-object --stdin` to check that input reaches a process
  on stdin.
- **Greptile's format:** the PR tests run on PR #36's real Greptile comments (`tests/unit/fixtures/pr-36-*.json`), so
  the parser follows Greptile's actual format.

---

## Terms

- **Resolution (`changed`, `kept`, `backlog`):** the recorded disposition for each critique finding, verified by
  `critique-verify` before phase work starts.
- **Greptile 5/5 summary:** a pull-request summary comment with maximum confidence score, which `milestone review`
  treats as needing no separate reply.

Shared workflow and repository terms (critique, consult, seat, note, contention, lock, governance root) are defined in
[AI-assisted workflow](../../docs/ai-workflow/README.md#terms) and the [glossary](../../docs/glossary.md).
