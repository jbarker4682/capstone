# 0093. A daily model-call cap per user, counted from the stored model calls

- Status: Accepted
- Date: 2026-11-26
- Amended: 2026-11-29, Greptile's review of the Batch 0 pull request (#341): a turn whose rows are refused still
  counts, and a prompt the database cannot store is refused first
- Source: issue "Demo hardening: model spend cap and demo data reset for the 12-1 live demo" (#164), its
  [plan](../../.agents/plans/issue-262-batch-0-demo-blockers/164-demo-hardening.md), in Batch 0 (#262); the owner's
  decisions of 2026-11-26 (count model calls, 200 a day, changeable without a deploy, reset on demand)

## Terms

- **Model call:** one request to the model; a turn makes 1 to `AGENT_MAX_STEPS` + 2 of them, each a `chat.agent_steps`
  row.
- **Daily model-call cap, local day, live setting, parameter source, token bucket, RLS, turn, soft delete:** see the
  [glossary](../glossary.md).
- **NUL, lone surrogate, storable text:** see the [glossary](../glossary.md); in short, the two characters PostgreSQL
  cannot store (its docs, [8.3](https://www.postgresql.org/docs/18/datatype-character.html) and
  [8.14](https://www.postgresql.org/docs/18/datatype-json.html)), and text without them.

## Context

The 12-1 demo is public: anyone who signs in as a persona can ask questions, and each question costs model calls on
the account's Claude API key. The chat routes already have per-caller token buckets (spec 012 FR-038), but those live
in each Lambda copy's memory: they stop bursts, not a day's total, and every new copy starts full. The model client
reports no token counts (`ChatResponse` is the reply's text and tool calls), so a token or cost limit would need the
contract, all three provider adapters and a migration changed. Every model call is already stored, owned by the user
whose turn made it, with an indexed `created_at`, and RLS shows the chat writer only the acting user's rows. The
visitors also change the demo's data, which spec 013's migration job can already put back (`reset`).

## Decision

- **What is counted:** model calls, one per `chat.agent_steps` row, whatever its outcome (a timed-out or failed call
  counts too). Not tokens or cost: Later.
- **Whose and when:** the signed-in user's, since midnight in the service's `TIME_ZONE`
  (`modelCallsToday`, `platform-shared-chat-data`); RLS keeps the count to that user.
- **How many:** `MODEL_CALLS_PER_DAY`, 200 by default, a live setting read on each turn through the parameter source
  ([ADR 0094](0094-live-settings-through-a-parameter-source.md)), so the owner changes it without a code change or a
  deploy.
- **Where it is checked:** in `POST /turns`, after the prompt checks and before the conversation lookup, the stream,
  the data tools or the model. Once the count has reached the cap, the reply is `429 { "error": "daily_limit_reached" }`
  and no turn is written; the outcome is the `turn refused` log line with `reason`, `userId`, `modelCalls`, `limit` and
  the trace id.
- **The overrun bound:** checked once before a turn, so a turn begun under the cap may pass it by at most its own
  calls (`AGENT_MAX_STEPS` + 2, 8 by default). No check between a turn's calls.
- **Every call is stored:** a turn is written in one transaction after its calls, so a refused row would roll its
  `agent_steps` back with it. Two rules close that:
  - A prompt with a NUL or a lone surrogate gets `400 invalid_prompt` before any model call (`postTurnRequest`), so
    the prompt is stored as sent.
  - A turn whose own rows are refused (text the model wrote that the database cannot store, a value a check rejects)
    is written again as `failed`, reason `not_stored`, with every model call, their text made storable
    (`storableText`, `storableValue`, `runtime-agnostic-chat-contracts`), and without its plan, tool calls or
    results. The route logs `turn not stored`.
- **The page's words:** the code is the key; the chat page's failure messages say the day's limit is reached.
- **The demo data reset:** on demand only, by the owner, with the migration job's existing `reset`
  (`pnpm nx run tools-infra:invoke-migrate -- --command reset --tenant demo`), which soft-deletes the personas' expenses
  and adds their sample sets again. It leaves the chat rows, so it does not reset anyone's cap. No schedule: Later.

## Consequences

- Every Lambda copy agrees on a user's count, and a cold start does not reset it.
- One indexed count per turn, before any model call.
- A user can make at most `MODEL_CALLS_PER_DAY` + 7 model calls a day with the defaults; the owner bounds the day's
  spend by the cap times the number of personas.
- A refused turn is not a `chat.turns` row; it is found in the logs by its trace id, as a rate-limited one is.
- A turn whose rows were refused keeps its prompt and model calls but loses its plan, tool calls and results; its
  model calls' text may show U+FFFD where the model wrote a NUL or a lone surrogate. A second refusal (the database
  itself down) fails the turn as before, and the next turn's cap check cannot run either, so no turn goes uncounted.
- A token or cost cap later needs token counts in `ChatResponse` from each provider adapter and a column on
  `chat.agent_steps`; a scheduled reset needs a schedule that invokes the migration Lambda with `reset`.

## Alternatives considered

- **The in-memory token buckets with a daily refill:** one count per Lambda copy, reset by every cold start.
- **Tokens or cost:** the closest to the bill, but the model contract, three adapters and a migration before 12-1.
- **Turns instead of calls:** simpler to explain, but a turn's cost varies eightfold.
- **A scheduled reset (EventBridge Scheduler invoking the migration Lambda):** more infrastructure and IAM for a demo
  the owner watches; on demand is enough for 12-1.
