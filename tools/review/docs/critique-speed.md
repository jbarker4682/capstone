# Critique speed (#116)

How the plan critique went from a 15-minute `grok` CLI run that often read nothing to an 8-minute,
two-reviewer API round (ADR 0047). Every run reviewed spec 011 at commit `6756bea`, the commit round 8
reviewed: 12 files, 2,816 lines, about 227 KB, about 66k prompt tokens. Recall is how many of round 8's
six high findings (R8-C1 to R8-C6) a run found again; each round finds a different mix, so one run per
setting is a rough guide. Tuning continues in #117.

## Runs

| Run | Transport | Effort | Time | Reasoning tokens | Findings | Recall |
|---|---|---|---|---|---|---|
| CLI, today's flags | `grok` CLI, `read_file` | default | 15 min 40 s (2 no-read attempts, then 896 s) | 54,989 | 16 | 5 of 6 |
| CLI, `grok-4.7` | `grok` CLI | low | failed: 3 of 3 attempts read nothing | | | |
| CLI, `grok-4.7-build-fast` | `grok` CLI | default | 651 s | 64,738 | 25 | 3 of 6, 1 partial |
| CLI, read then resume | `grok` CLI, two processes | default | 21 min 5 s | 43,415 | 16 | 2 of 6, 1 partial |
| CLI, read then resume | `grok` CLI, two processes | low on the answer | 5 min 30 s | 18,126 | 11 | 2 of 6 |
| API, chat completions | xAI, not streamed | default | no answer: xAI finished in about 15 min, the connection was dropped | 61,997 | | |
| API, chat completions | xAI, streamed | default | headers at 0.3 s, then no data for 12 min; stopped | | | |
| API, Responses | xAI, streamed | default | 772 s | 52,488 | 20 | 3 of 6, 1 partial |
| API, Responses | xAI, streamed | medium | 493 s | 31,951 | 19 | 2 of 6, 1 partial |
| API, chat completions | Gemini `gemini-4-argon`, streamed | default | 30 s | not reported | short (2,335 output tokens) | not scored |
| API, chat completions | Gemini, streamed | high | no headers after 32 min; stopped | | | |
| **`critique-run`, both reviewers** | Grok Responses (medium) + Gemini chat | | **8 min 6 s** (Grok 485 s, Gemini 31 s) | 29,468 (Grok) | 21 (15 Grok, 6 Gemini) | 1 of 6, 2 partial |

## What the runs showed

- **The CLI's time was the answer turn, not the reads.** When it read, it issued all 12 `read_file` calls
  in one turn; the time went to about 55k reasoning tokens before the answer.
- **The CLI often answered without reading** (5 of 6 attempts, every one at low effort): one turn, about
  3.9k input tokens, schema-valid JSON written from the file names (#70, #106).
- **Grok's chat completions are silent while it reasons**, streamed or not. A connection that sends
  nothing for about 15 minutes was dropped on the way (WSL2 NAT, a router, or an edge), with no reset;
  xAI's usage export shows both answers finished and billed. `fetch` also gives up after 300 s without
  response headers, so the client uses `node:https`.
- **The Responses API streams reasoning summaries** from the first second to the answer, never more than
  5 s apart, so a 5-minute no-data limit is safe and nothing is lost.
- **Effort is the speed lever**: default 12.9 min, medium 8.2 min. Low effort with the CLI cut recall to
  2 of 6.
- **Gemini answers in about 30 s at its default effort**; at high effort it never answered. Its answers
  are short, so its depth is a #117 question.

## Settings chosen

- Grok `grok-4.7`, Responses API, effort `medium`; Gemini `gemini-4-argon`, chat completions, default
  effort; both streamed, run in parallel.
- A round ends 10 minutes after it starts; a request fails after 5 minutes without data; TCP keep-alive
  every 30 s; up to 3 attempts per reviewer inside the round.

## Notes

- [`grok-cli.md`](grok-cli.md): Grok's guide to the `grok` CLI 1.0.70 options, written for #116.
- [`grok-speed-findings.md`](grok-speed-findings.md) and [`grok-speed-followup.md`](grok-speed-followup.md):
  Grok's analysis before and after the first benchmark. Their guesses about serial reads and low effort
  turned out wrong; the runs above are the record.
