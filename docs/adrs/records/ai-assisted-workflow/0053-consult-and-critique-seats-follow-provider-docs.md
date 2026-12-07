# 0053. Consult and critique seats follow provider documentation

- Status: Accepted; amended by [0104](0104-critique-rubric-notes-prior-resolutions-and-cap.md) (a notes list in the
  critique schema; findings past a seat's cap go to rejected.json)
- Date: 2026-11-07
- Source: issue #134; `specs/011-agent-chat-app/reviews/consult-seats-fix-plan.md`,
  `consult-seats-failure-seams.md` and `consult-seats-contentions-{grok,gemini,claude}.md`; the Gemini
  calibration (`3ed1bfe`) and the Grok calibration (2026-11-08T00-31-19-918Z, recorded at `3c6fc61`);
  supersedes [0052](0052-gemini-consult-thinking-level.md); amends [0022](0022-cross-family-ai-review.md),
  [0047](0047-two-plan-reviewers-through-their-apis.md) and [0051](0051-multi-model-design-consult.md);
  constitution Principle V (2.6.0)

## Terms

- **Consult, Critique, Server-sent events (SSE):** see the [glossary](../../../glossary.md) (Server-sent events (SSE)
  is under SSE (server-sent events)).
- **`consult-run`, `critique-verify`, Backoff and jitter, Constitution, Spec (FR, SC, research R), Supersede:** see
  the [ADR index](../../README.md#terms).
- **`claude -p`, `critique-run`, `rejected.json`, Bundle (review), Interactions API, Output cap, Reasoning effort,
  Seat, Transient failure:** see the [AI-Assisted Workflow terms](../../ai-assisted-workflow-000.md#terms).
- **Preflight:** the check each asked seat passes before any model call: a readable API key file, or `claude
  --version`.
- **Calibration:** a `consult-run --seats` run: round 1 only, for the named seats, recorded under `dist/reports/` and
  never in the consult folder.
- **Side review:** a second opinion from the reviewing models outside `/review-critique` and `/milestone review`.

## Context

The first spec 011 consult (T059, #132) cut every Gemini attempt at `high` at the output cap. ADR 0052 read that
as `high` thinking too much for the cap, and moved Gemini to `medium` with a step-down. An audit of the xAI,
Google Interactions API and Claude Code documentation against `tools/review` (#134) found the cause and more
places where the tool did not do what the providers document:

1. **Gemini's cap.** The tool sent `max_output_tokens: 32768`, the cap of a non-streamed call. One streamed
   Interactions call is capped at 65,536 tokens, thinking included ("`background: false`, `max_output_tokens` not
   set | 65,536 tokens", `long-decode.md` L133). In run 1 every high attempt thought 31,348 to 32,765 tokens and was
   cut; the calibration at high with 65,536 finished first time (455 s, 37,665 thought and 6,924 answer tokens).
2. **Grok's settings and the deadlines.** critique-run sent Grok at `medium` and the consult at its default; no
   request named `temperature`, `top_p`, `max_output_tokens` or a `prompt_cache_key`, which xAI says to set. The
   critique had a 10-minute round deadline (ADR 0047) and the consult 30 minutes per seat per round (ADR 0051),
   with a 5-minute no-data limit on streams, below the 15 to 20 minutes both providers document.
3. **The Claude seat.** `claude -p` ran without `--restricted`, `CLAUDE_CODE_STARTUP_FAILURE_RESULTS=1` or
   `CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK=1`, and a run that had already ended in a `result` event, after Claude
   Code's own retries, was retried again on the owner's subscription.
4. **Retries and streams.** Retries started at once and covered model failures (answers that did not parse or
   match the schema) as well as transient ones. Server-sent events were split on `\n` alone, so a multi-line
   `data:` event read as "not JSON".
5. **Lost data.** Successful replies, partial bodies, response headers, error codes and phases, the raw usage
   (xAI's `cached_tokens` and `cost_in_usd_ticks`) and the text of rejected quotes and their cited lines were
   never written.
6. **Grok's quotes.** The Grok calibration rejected 9 items. Every quote was a verbatim substring of one line of
   the brief, cited 1 or 2 lines off: 6 on a later line of the same hard-wrapped bullet or sentence, 2 on the next
   bullet, 1 on the one before.
7. **Two pipelines.** critique-run asked only Grok and Gemini, Gemini through the OpenAI-compatible chat
   endpoint that sent nothing for 32 minutes at high effort (#116), kept a round when one of them answered, and did
   not check a finding's file or lines against the files sent.

## Decision

1. **Each seat sends what its provider documents** (`reviewers.ts`, `ask-claude.ts`, `consult-seats.ts`):
   - Grok (`grok-4.7`, `https://api.x.ai/v1/responses`): `reasoning: { effort: "high" }`, `temperature: 0.7`,
     `top_p: 0.95`, `max_output_tokens: 128000` (visible answer only), one SHA-256 `prompt_cache_key` per seat
     and run, `stream: true`, `store: false`. xAI retains API requests and responses 30 days for audit and abuse
     prevention.
   - Gemini (`gemini-4-argon`, `https://generativelanguage.googleapis.com/v1beta/interactions`):
     `generation_config: { thinking_level: "high", thinking_summaries: "auto", max_output_tokens: 65536, seed: 42 }`,
     `stream: true`, `store: false`. Google's Paid Services retain prompts and outputs 55 days for abuse
     monitoring. This supersedes ADR 0052: no `medium` start and no step-down.
   - Claude (`claude-opus-5-5`, `claude -p`): `--safe-mode --restricted --strict-mcp-config --tools ""
     --no-session-persistence --output-format stream-json --verbose --effort high`, in an empty folder outside the
     repository, with only `HOME`, `PATH`, `CLAUDE_CODE_STARTUP_FAILURE_RESULTS=1` and
     `CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK=1` in its environment. `--effort` takes `low`, `medium`, `high`,
     `xhigh` or `max` for this model (`model-config.md` L607-612).
   - Server-sent events are read per WHATWG HTML §9.2.5: CRLF, LF or CR line ends, comment lines skipped, the
     `data:` lines of one event joined with LF.
2. **No deadline; transient-only retries with backoff** (`reviewers.ts`, `ask-reviewer.ts`, `ask-claude.ts`):
   - No round or seat deadline. The only timeout is `IDLE_MS`, 15 minutes without data on a stream (Google: "Set
     HTTP read timeouts to 15 to 20 minutes per stream"; xAI: at least 900 seconds).
   - A seat is tried up to 5 times (4 retries), waiting 1, 2, 4 and 8 seconds plus up to 1 second of jitter, and
     only for what the providers call transient: a network error, a dropped stream, 429, 408, 5xx, Gemini's
     documented transient codes, once for an interaction that ends `failed` or a `deadline_exceeded`, and a
     `claude -p` that exits without a `result` event (unless a signal stopped it). An answer cut at the cap,
     blocked, refused, a quota or billing error, an answer that does not parse or match the schema, and any
     `claude -p` run that reached its `result` event are never retried.
3. **Every run and attempt is kept on disk** (`with-run-folder.ts`, `consult-run.ts`, `critique.ts`):
   - Before the lock, the run folder or any call, `consult-run` checks that every bundle file is committed, valid
     UTF-8 and not binary (no NUL byte) and that no symlink leaves the repository; `critique-run` checks that every
     spec artifact and design document is committed. Both then run every asked seat's preflight: a readable API key
     file, and `claude --version`.
   - Every run writes `run.json` (arguments, seats, commit, process id, environment variable names, bundle sizes,
     and the outcome), `run.log`, and per attempt `request.json`, the reply as it arrived (`reply.sse`, or
     `stdout.jsonl` and `stderr.txt`), `events.jsonl` and `meta.json` (outcome, error code, whether it was billed,
     the retry decision, and the usage as the provider sent it).
   - `consult-run --seats <grok,gemini,claude>` is a calibration: round 1 only for those seats, recorded under
     `dist/reports/tools/review/consult/<consult>/<time>/`, never in the consult folder.
4. **Citations within 2 lines are kept and flagged; critique locations are checked** (`quote-check.ts`,
   `critique.ts`):
   - A verbatim quote is accepted when it is on one of the cited lines or within 2 lines of them. The cited
     `line_start` and `line_end` are never rewritten: a quote found only in that margin adds a note to `notes[]`
     with the anchor, the cited lines' text (`cited`) and the lines where the quote is (`found_on`). A rejected
     citation records `cited` when its lines exist and `found_on` whenever the quote is elsewhere in the file.
   - critique-run keeps a finding only when its file was sent and `1 <= line_start <= line_end <=` the file's
     line count. The others are printed and written to `<spec-dir>/critique-runs/<time>/rejected.json`.
5. **One pipeline for the critique, the consult and side reviews** (amends ADR 0022, ADR 0047, ADR 0051 and
   constitution Principle V):
   - critique-run asks the same three seats as the consult (`seatsWith()` in `consult-seats.ts`) and records a
     round only when all three answer. The chat endpoint, its parser and `REVIEWERS` are gone. `OUTPUT_SCHEMA`
     leaves out `$schema` and `minLength`, as `CONSULT_SCHEMA` does. `--effort` must be a level all three seats
     take (`low`, `medium` or `high`), and `--claude-model` picks the Claude seat's model.
   - Every side review or second opinion outside `/review-critique` and `/milestone review` is a consult folder run
     with `consult-run`, in full or with `--seats`, never through the Grok or Gemini chat apps.

## Consequences

- critique-run and consult-run share one set of seats, one preflight, one retry rule and one capture layout.
- A critique round now costs three answers and fails when any seat cannot answer; the run's data stays in its
  folder, and the owner can still skip with `critique-skip`.
- Gemini thinks at `high` with its full streamed cap; Grok runs at `high` with prompt caching; the Claude seat
  ignores the owner's settings files.
- Every shifted citation and every rejected quote or location records both the cited lines and where the quote
  really is (`round-<n>.json`, `rejected.json`), so a later change to the check can be planned from data.
- The constitution moved to 2.6.0, so `critique-verify` asks spec 011 for a new critique round before its next
  phase or finish (its record names 2.5.0).

## Alternatives considered

- Keeping ADR 0052's `medium` start and step-down: its cause was the halved cap, not the level.
- Joining the cited lines and collapsing whitespace (the fix plan's first step 5): every rejected Grok quote was
  on one line, so joining lines would not have kept one.
- Rewriting a shifted citation to the line where the quote is: the record would no longer show what the seat
  wrote.
- Keeping a critique round when one or two seats answered (ADR 0047): a round's findings would depend on which
  provider was up.
- A client deadline per round or seat: it cut runs the providers would have finished; the no-data limit catches a
  stream that hangs.
- Side reviews in the chat apps: no fixed settings, no record, and Grok's PDF exports carry no text.
