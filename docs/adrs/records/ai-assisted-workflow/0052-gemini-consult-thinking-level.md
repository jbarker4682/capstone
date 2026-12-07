# 0052. The Gemini consult seat thinks at medium and steps down when cut

- Status: Superseded by [0053](0053-consult-and-critique-seats-follow-provider-docs.md)
- Date: 2026-11-06
- Source: issue #132; the T059 consult's run on 2026-11-06 and a probe of the Interactions API; refines
  [0051](0051-multi-model-design-consult.md)

## Terms

- **Consult, Token:** see the [glossary](../../../glossary.md).
- **Spec (FR, SC, research R), Supersede:** see the [ADR index](../../README.md#terms).
- **`critique-run`, Interactions API, Output cap, Seat, Thinking level:** see the
  [AI-Assisted Workflow terms](../../ai-assisted-workflow-000.md#terms).
- **`thinking_budget`:** a request setting that would limit thinking tokens apart from the answer; the Interactions
  API refuses it.
- **`effortSteps`:** a reviewer's list of thinking levels, tried one lower each time an answer is cut at the output
  limit.
- **Compact JSON:** JSON written on one line, without indentation.

## Context

ADR 0051 put Gemini (`gemini-4-argon`) in the consult at thinking level `high`, noting that its 32,768-token
output cap counts thinking. The first real consult (spec 011's T059: 23 files, 80,578 input tokens in round 1
and 92,271 in round 2) hit that cap in all six attempts. Thinking used 23,820 to 32,765 tokens, which left 3 to
8,948 for an answer that the other seats wrote in about 5,000 to 6,500. Each retry sent the identical request,
so it failed the same way. A probe on 2026-11-06 showed that the Interactions API has no separate thinking
budget: `thinking_budget` in `generation_config` is refused with 400 "Unknown parameter". Round 2 also sent
the earlier items as indented JSON, and all three of its attempts answered in indented JSON.

## Decision

- The Gemini seat starts at thinking level `medium`.
- An answer cut at the output limit is tried again one level lower (`high`, `medium`, `low`; the lowest
  stays). Other failures (rate limits, server errors, dropped streams) keep the level. A reviewer lists its
  levels in `effortSteps`; only the consult's Gemini lists any.
- Each round starts again at `medium`. The round record names the level of the seat's last attempt.
- Round 2 sends the checked items as compact JSON, and the instructions ask every seat for a compact
  one-line answer.

## Consequences

- Gemini thinks less than ADR 0051 intended. On smaller bundles, where high fitted (20,835 thought tokens on a
  40 KB brief), it may find less; T059's consult, run again, is the first check of medium.
- A cut answer costs one more attempt at a lower level, not two more identical ones.
- Grok, the Claude seat and `critique-run` are unchanged: their reviewers list no levels.
- The instruction change reaches all three seats.

## Alternatives considered

- A thinking budget: the Interactions API refuses `thinking_budget` (400, 2026-11-06).
- Starting at `high` and stepping down: it keeps high where it fits, but on bundles like T059's every round
  first spends about 113,000 tokens and 6 minutes on a cut attempt.
- Resuming a cut answer with the `continuation_token` an incomplete interaction returns: untested; Gemini's
  reading of the API reference is that it resumes a dropped stream, not a generation stopped at the cap.
- A cap on findings, or an instruction against re-checking: both change all three seats, and the other seats'
  6 to 8 findings would not have reached the suggested cap of 12.
