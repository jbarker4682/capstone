# 0093. A daily model-call cap per user, counted from the stored model calls

- Status: Accepted
- Date: 2026-11-26
- Amended: 2026-11-29, Greptile's review of the Batch 0 pull request (#341): a turn whose rows are refused still
  counts, and a prompt the database cannot store is refused first
- Amended: 2026-11-30, the daily demo data reset (#351) in Batch 1 (#353): the reset also runs every night at 04:00
  New York time, on a schedule in the demo stack; the owner's decisions of 2026-11-30 (04:00 America/New_York,
  flexible window off, no retry, 30-minute maximum event age)
- Source: issue "Demo hardening: model spend cap and demo data reset for the 12-1 live demo" (#164), its
  plan (`.agents/plans/issue-262-batch-0-demo-blockers/164-demo-hardening.md`, a local plan file that was never in the repository), in Batch 0 (#262); the owner's
  decisions of 2026-11-26 (count model calls, 200 a day, changeable without a deploy, reset on demand)

## Terms

- **Model call:** one request to the model; a turn makes 1 to `AGENT_MAX_STEPS` + 2 of them, each a `chat.agent_steps`
  row.
- **Daily model-call cap, local day, live setting, parameter source, token bucket, RLS, turn, soft delete:** see the
  [glossary](../../../glossary.md).
- **NUL, lone surrogate, storable text:** see the [glossary](../../../glossary.md); in short, the two characters PostgreSQL
  cannot store (its docs, [8.3](https://www.postgresql.org/docs/18/datatype-character.html) and
  [8.14](https://www.postgresql.org/docs/18/datatype-json.html)), and text without them.
- **EventBridge Scheduler:** the AWS service that invokes a target, here a Lambda function, on a schedule that has
  its own time zone.
- **Cron expression:** the fields (minute, hour, day of month, month, day of week, year) that say when a recurring
  schedule runs; `cron(0 4 * * ? *)` is 04:00 every day.
- **Flexible time window:** how long after the scheduled time Scheduler may start the target; off means at that time.
- **Retry policy, maximum event age:** how many more times Scheduler tries when invoking the target fails, and how
  long after the scheduled time it stops trying and drops the run.
- **Asynchronous invocation, Lambda's async settings:** Scheduler hands the event to Lambda's own queue without
  waiting for the function; that queue has retry settings of its own (`AWS::Lambda::EventInvokeConfig`: by default 2
  more runs after a function error or timeout, and up to 6 hours of retries after throttling). A synchronous call
  (`RequestResponse`, as `invoke-migrate` makes) waits for the answer and skips that queue.
- **Daylight-saving change:** the two nights a year New York's clocks skip an hour (02:00 to 03:00 in spring) or
  repeat one (01:00 to 02:00 in autumn).
- **UTC day:** the calendar date in Coordinated Universal Time, which New York runs 4 or 5 hours behind.
- **Migration job, persona, CloudWatch, alarm:** see the [glossary](../../../glossary.md).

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
  ([ADR 0094](../cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)), so the owner changes it without a code change or a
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
- **The demo data reset:** the migration job's existing `reset`, which soft-deletes the personas' expenses and adds
  their sample sets again. It leaves the chat rows, so it does not reset anyone's cap. It runs every night on the
  schedule below, and the owner can still run it on demand
  (`pnpm nx run tools-infra:invoke-migrate -- --command reset --tenant demo`).
- **The nightly schedule** (amended 2026-11-30): an EventBridge Scheduler schedule in the demo stack
  (`DemoResetSchedule`, `tools/infra/src/demo-stack.ts`) invokes the migration Lambda with
  `{"command":"reset","tenant":"demo"}` (the tenant from `DEMO_TENANT`) every day at 04:00 America/New_York, flexible
  time window off, as the role CDK makes for it, which may only invoke that function.
  - **Why 04:00 New York:** the seed dates its rows by the UTC day (`insertSamples`, `platform-db-migrate-app`), and
    the demo's chat service runs in New York time (its `TIME_ZONE` default, which the demo stack keeps). At 04:00 in
    New York it is 08:00 or 09:00 UTC, the same calendar day, so the newest sample rows are dated today in both and
    never a day ahead. The hour is also outside 01:00 to 03:00, where the daylight-saving change skips or repeats an
    hour.
  - **Why one attempt, dropped after 30 minutes** (retry attempts 0, maximum event age 30 minutes): `reset` lists a
    persona's live expenses, soft-deletes them and adds the sample set, in one transaction per persona and with no
    lock. Two resets at the same time could both list before either deletes, and both add the set, so the demo would
    show it twice. Every retry is one more chance of that, and Scheduler's default policy (185 retries within 24
    hours) could also start a late run during the demo day. A lock per persona is a Backlog issue (#356).
  - **Both retry layers:** Scheduler invokes Lambda asynchronously ([Lambda guide: EventBridge
    Scheduler](https://docs.aws.amazon.com/lambda/latest/dg/with-eventbridge-scheduler.html)), and Lambda's own queue
    would otherwise run a failed reset twice more (about 04:01 and 04:03) and keep a throttled one for up to 6 hours
    ([Lambda guide: async error handling](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)).
    So the same one attempt and 30 minutes are set on the migration function's async settings
    (`DEMO_RESET_DELIVERY` in `tools/infra/src/demo-stack.ts` feeds both). Those settings apply only to asynchronous
    calls, so the owner's `invoke-migrate` (synchronous) is unaffected. Lambda's queue can still, rarely, deliver the
    same event twice; only the lock (#356) rules that out.
  - **A missed night:** a failed run trips the migration function's error alarm (`MigrateErrorsAlarm`), and the next
    night's run puts the data back; the owner can also run `reset` by hand.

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
  `chat.agent_steps`.
- Every night the visitors' changes are undone, a persona's own added expenses included (soft-deleted, so each stays
  as a change row), and the sample dates move up to the new day, so a question about "this past week" always finds
  rows.
- Until the lock lands, a reset that overlaps another (the owner's by hand at 04:00) can leave a persona's sample set
  twice; the next reset removes the extra rows.

## Alternatives considered

- **The in-memory token buckets with a daily refill:** one count per Lambda copy, reset by every cold start.
- **Tokens or cost:** the closest to the bill, but the model contract, three adapters and a migration before 12-1.
- **Turns instead of calls:** simpler to explain, but a turn's cost varies eightfold.
- **The reset on demand only** (this ADR's first decision, 2026-11-26): less infrastructure, but the sample dates
  age by a day each day, so "this past week" finds fewer rows and then none, and the visitors' changes stay until the
  owner acts.
- **An evening hour in New York:** it is already the next UTC day, so the seed would date the newest rows a day ahead
  of New York. **01:00 to 03:00:** the daylight-saving change skips or repeats that hour.
- **Scheduler's default retry policy, or a few retries:** more chances of two resets at once, and of a late run
  during the demo day.
- **A per-persona lock now:** the real fix for overlapping resets, but a change to the migration job for a case the
  zero-retry schedule makes rare; Backlog.
