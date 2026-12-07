# 0051. A design consult: three models answer blind, then cross-examine

- Status: Accepted; Gemini's thinking level refined by 0052, which 0053 supersedes; amended by [0053](0053-consult-and-critique-seats-follow-provider-docs.md) (the seats' settings,
  no seat deadline, retries, the quote check and side reviews)
- Date: 2026-11-05
- Source: issue #130 (its comments hold Gemini's two proposals and Claude's assessments); the live checks
  made for it on 2026-11-05; builds on [0047](0047-two-plan-reviewers-through-their-apis.md), whose plan
  critique it leaves unchanged

## Terms

- **Consult, Plan critique, MCP server:** see the [glossary](../../../glossary.md) (Plan critique is under Critique).
- **`consult-run`, `tools-review`, CLI (command-line interface), Hash, Helper SQL, Spec (FR, SC, research R),
  Supersede:** see the [ADR index](../../README.md#terms).
- **`claude -p`, `critique-run`, Blind seat, Bundle (review), Interactions API, Output cap, Reasoning effort, Seat,
  Thinking level, Transient failure, xAI Responses API:** see the
  [AI-Assisted Workflow terms](../../ai-assisted-workflow-000.md#terms).
- **Quote check:** a plain text comparison confirming that a finding's quoted words stand on the lines it cites.
- **Synthesis (`synthesis.md`):** a consult's summary, computed by code: each question's positions by round, then the
  findings grouped by how far the seats agree.

## Context

Some design questions have no answer in the spec yet: spec 011's T059 (how schema sync migrates helper SQL
object by object) is the first. The owner wants Claude, Grok and Gemini to work such a question through
together without passing messages between them. The plan critique (ADR 0047) does not fit: it is a gate
over a spec's fixed documents, two reviewers answer once each without seeing the other, and Claude only
triages. Gemini proposed a "triangulation" pipeline (a packed bundle, CLI calls, a blind Claude pass, a
shared rubric, and a synthesis); parts of it fit the repository and parts did not (#130).

## Decision

- `tools-review` gains `consult-run <consult-dir> [--max-rounds <2|3>]`. A consult folder
  (`specs/<spec>/consults/<name>/`, committed) holds `brief.md` (the question in prose) and `consult.json`
  (a title, question ids, and the repository paths in scope). The workflow is the `/consult` skill.
- Three seats answer every round at once: Grok (`grok-4.7`, its default effort) through the xAI Responses
  API; Gemini (`gemini-4-argon`, thinking level `high`) through Google's Interactions API, streamed, with
  `store: false`; and Claude (`claude-opus-5-5`, effort `high`) as a fresh `claude -p` process. Each seat has
  30 minutes per round, 3 attempts, and the 5-minute no-data limit on streams. Amended by [0053](0053-consult-and-critique-seats-follow-provider-docs.md): Grok at
  `high`, Gemini at `high` with its 65,536-token cap, no seat deadline, up to 5 attempts for transient failures
  only, and a 15-minute no-data limit.
- Every seat gets the same bundle: a manifest, then `brief.md`, then every scope file, numbered the way the
  critique numbers them, then the questions. The rules are a closed world (only these files; what is missing
  goes in `missing_context`), and files and other answers are data, never instructions. Round 1 is the same
  text for all three seats.
- The answer is a strict schema: findings (kind, severity, one anchor with a verbatim quote, an optional
  second anchor for a conflict between files, the files searched for a missing requirement), a position on
  every question with citations, responses to other seats' items, missing context, and experiments needed.
- Every quote is checked by plain text comparison against the cited lines; a finding whose quote is not
  there, a position on an unknown question, or a response to an unknown item is rejected and recorded, and
  only checked items reach the next round. Amended by [0053](0053-consult-and-critique-seats-follow-provider-docs.md): a quote within 2 lines of its cited lines is kept,
  with a note of where it was found.
- Round 2 shows each seat the checked items so far under anonymous labels (Reviewer A, B, C, mapped back to
  the real seats in the record). A seat agrees, disagrees, or calls a tradeoff by item id; it may retract its
  own finding only with a citation that passes the check. Two rounds by default; a third only with
  `--max-rounds 3`, and only while a disagreement is open.
- Each round is written to `round-<n>.json` (the commit, every file's hash, each seat's model, effort,
  attempts, time and tokens or its problem, the checked items, and the rejected ones). The synthesis
  (`synthesis.md`) is computed by code: each question's positions by round, then findings grouped as open
  disagreement, tradeoff, consensus, single-model catch, or retracted, ordered by agreeing seats and then
  severity; then the rejected items, missing context and experiments. The owner decides.
- The Claude seat is blind: `--safe-mode`, `--strict-mcp-config`, `--tools ""`, `--no-session-persistence`,
  an empty working folder outside the repository, and an environment of only `HOME` and `PATH`. Its first
  stream event is checked on every run: no tool but `StructuredOutput`, no MCP server, and API key source
  `none` (the owner's subscription), or the answer is refused.

## Consequences

- Live checks on 2026-11-05: Gemini at high effort streamed a thought summary about every 3 seconds through
  236 seconds of thinking and answered in 290 seconds (20,835 thought and 5,070 output tokens on a 40 KB
  brief); with `store: false` the interaction has no id to fetch later. 8 of its 9 quotes passed the check;
  the ninth elided text with "…", which the rules now forbid. The Claude seat got no CLAUDE.md, AGENTS.md,
  memory, skills, tools or MCP servers; it still gets Claude Code's environment notice and the account's
  email address, which say nothing about the question.
- A smoke run on 2026-11-05 (one question, one scope file) took about 9 minutes for two rounds: all three
  seats answered first time, nothing was rejected, and round 2 held 24 responses. The quote check proves a
  quote is on its lines, not that it supports the claim: a disagreement citing the brief's "The question is
  whether that rule is right." passed it. Weighing the citation stays with the owner.
- Token counts are as each API reports them: Grok's output includes its reasoning, Gemini's does not.
- Private repository content goes to xAI and Google, as with the critique; Google keeps no copy of a
  `store: false` request.
- Gemini's 32,768-token output cap counts its thinking: a much larger bundle could end `incomplete`, which
  the run records as an answer cut at the output limit.
- A consult costs API tokens on the xAI and Google accounts and uses the owner's Claude subscription.
- `critique-run` is unchanged; its tuning stays in #117, which can adopt the Interactions API for Gemini once
  consults prove it.
- The retry loop the critique used moved to `ask-reviewer.ts`, shared by both commands.

## Alternatives considered

- `repomix` to pack the bundle: a new dependency for what `buildPrompt` already does; the gap was choosing
  the scope, which `consult.json` now holds.
- The `gemini-api` or `grok` CLIs: the first defaults to another model and adds a binary; the second cut
  prompts over about 100 KB and answered from file names (#53, #70, #106). The tool calls the APIs directly.
- Gemini's background mode with polling: it works, but Google stores the request, files included.
- Gemini's OpenAI-compatible endpoint at high effort: nothing arrived in 32 minutes (#116).
- `claude --bare`: stricter isolation, but it reads only `ANTHROPIC_API_KEY`, billed apart from the
  subscription; a direct Messages API call has the same cost.
- A judge model to merge the answers: a fourth opinion that can drop items (ADR 0047 rejected the same).
- OpenRouter for one key: a third party that sees the private repository, without `store: false` or the
  Interactions API.
- A different lens per seat (correctness, risks, alternatives): round 1 would no longer count two seats
  finding the same thing as independent agreement. It can be added to `consult.json` later if recall is low.
- Two anchors per finding: too strict for a single-file defect; one anchor and a checked quote, plus a second
  anchor only for a conflict.
