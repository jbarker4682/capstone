# 0047. Grok and Gemini review each plan, through their APIs

- Status: Accepted; amended by [0053](0053-consult-and-critique-seats-follow-provider-docs.md) (three seats, Gemini on the Interactions API, all three must answer, no
  round deadline) and [0104](0104-critique-rubric-notes-prior-resolutions-and-cap.md) (the triage rule in the prompt,
  notes, earlier resolutions, at most 5 critical or high findings per seat)
- Date: 2026-11-03
- Source: issues #116 and #110; the #116 benchmark (`tools/review/docs/critique-speed.md`);
  constitution Principle V (2.5.0); amends [0022](0022-cross-family-ai-review.md)

## Terms

- **Plan critique, Strict JSON schema:** see the [glossary](../../../glossary.md) (Plan critique is under Critique;
  Strict JSON schema is under JSON Schema).
- **`critique-verify`, CLI (command-line interface), Constitution, Spec (FR, SC, research R):** see the
  [ADR index](../../README.md#terms).
- **`bwrap` jail, `critique-run`, Grok Build, Interactions API, Output cap, Reasoning effort, Resolution (`changed`,
  `kept`, `backlog`), Review cycle, Seat, xAI Responses API:** see the
  [AI-Assisted Workflow terms](../../ai-assisted-workflow-000.md#terms).
- **OpenAI-compatible chat completions:** a request format for sending chat messages to a model, first defined by
  OpenAI and also accepted by Google and xAI.
- **429 and 5xx:** HTTP status codes: 429 means too many requests, and 5xx means an error on the server's side.

## Context

The plan critique ran the `grok` CLI, a coding agent, on copies of the spec's files. Because the CLI
cut prompts over about 100 KB (#53), the model had to read the files with `read_file`, so the tool
needed a `bwrap` jail, a read check on the CLI's session files, and retries. In the #116 benchmark on
spec 011 the model answered from the file names without reading any file in 5 of 6 attempts (every
attempt at low effort), and the one good round at default effort took 15 minutes 40 seconds. A
second reviewer from another family (#110) also catches what one reviewer misses: every round so far
has found problems the others did not.

## Decision

- `critique-run` asks two reviewers, each from a family other than Claude's: Grok (`grok-4.7`, effort
  `medium`) through the xAI Responses API and Gemini (`gemini-4-argon`, its default effort) through
  Google's OpenAI-compatible chat completions. Each request holds every covered file inline, every line
  numbered, and a strict JSON schema for the answer. The models have no tools, so they cannot skip a
  file or read anything else.
- Both answers stream. Grok's chat completions send nothing while it reasons (about 15 minutes), and a
  network hop dropped that quiet connection while xAI still finished and billed the answer; the
  Responses API streams reasoning summaries at most 5 seconds apart. A request with no data for 5
  minutes fails, and every socket has TCP keep-alive.
- A round ends 10 minutes after it starts, about as long as Greptile's review: a reviewer with no valid
  answer by then sits the round out, and no retry starts with less than a minute left.
- Keys come from files (ADR 0043): `XAI_API_KEY_FILE` and `GEMINI_API_KEY_FILE`, defaulting to
  `~/.config/capstone/xai-api-key` and `~/.config/capstone/gemini-api-key`. A key is sent only as a
  request header, never printed or saved.
- Both run at once. Each gets up to 3 attempts at a valid answer inside the round limit: network errors,
  dropped streams, 429 and 5xx replies, and answers that do not parse, match the schema, or were cut at
  the output limit are tried again; a refused key, another client error, or a Claude model is not. A
  valid answer is never thrown away.
- One run records one round with every valid answer. Each finding names its reviewer, and the round
  names each reviewer's model and attempts, or why it gave no valid answer. A run with no valid answer
  records nothing and exits 1.
- A change gets at most 3 rounds with these reviewers (a review cycle): a round continues the cycle
  when the round before it left findings `changed` or open, and a round after one whose findings are all
  `kept` or `backlog` reviews a later approved change and starts again at 1. Findings from both are triaged together: the same
  issue raised twice gets one decision, at the higher of the two severities unless the reason says why
  not. After the third round, a finding that is still valid is resolved `backlog`, with the Backlog
  issue that holds it and its severity; `critique-verify` accepts `backlog` only with an issue number.

## Consequences

- No jail, CLI session parsing, sign-in check, or no-read retries; the read check is replaced by
  sending the files.
- Each round costs API tokens on the owner's two accounts (about $0.35 for Grok on spec 011 at
  medium effort, reading xAI's `cost_in_usd_ticks` as 10^-10 USD, an unofficial unit).
- Medium effort found fewer of round 8's high findings than default effort did in one run each; the
  second reviewer and later rounds make up part of that. Tuning is #117.
- Rounds that predate this decision have no Reviewer column and do not count toward the cap.
- A reviewer that is down for a whole run leaves that round with one reviewer; the round says so.

## Alternatives considered

- Keep the `grok` CLI, reading in one step and answering in a resumed second step: it stopped the
  skipped reads, but took 21 minutes at default effort and still needed the jail and the read check.
- Grok's chat completions with deferred polling (`deferred: true`): it delivers the answer, but gives no
  sign of progress and needs a poll loop; the Responses API streams instead.
- Default effort for Grok: 12.9 minutes, over the round limit. High effort for Gemini: no answer in 32
  minutes.
- Lower reasoning effort: in one CLI call at low effort the model never read the files; with low effort
  only on the resumed answer step, a round took 5.5 minutes but found 2 of round 8's 6 high findings,
  against 5 of 6 at default effort. Effort stays a `critique-run` option, not the default.
- Discard the run when one reviewer fails: wastes the other reviewer's valid answer.
- One model call to merge the two answers: a third opinion that can drop findings; merging is done at
  triage, where duplicates get one decision.
- Gemini CLI or Antigravity CLI: the same tool and read problems as the `grok` CLI.
