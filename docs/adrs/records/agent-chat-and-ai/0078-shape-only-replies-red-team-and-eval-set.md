# 0078. Shape-only tool replies, bounded steps, a red-team suite per service, and a recorded eval set

- Status: Accepted (2026-11-19: built in spec 012, Phases 6 and 7, and #222)
- Date: 2026-11-13
- Source: spec 012 research R6 (`specs/012-agent-chat-mcp/research.md` 78-85) and R2 42 (the shape-only reply);
  FR-039, FR-040; `contracts/threat-model.md`; `contracts/mcp-server.md` 21-22; built in Phase 6 (`4fbf737` and
  `4523129`, the red-team suites), Phase 7 (`91869f7` and `ce245fd`, the eval set and its recordings) and #222
  (`f42a795`, shape-only replies, tasks T038 and T043)

## Terms

- **Shape-only reply, indirect prompt injection, compromised model, red-team suite, eval set, recorded fixture (eval
  recording), presentation plan, catalog (A2UI), published action, MCP:** see the [glossary](../../../glossary.md).
- **`content` and `structuredContent`:** the two parts of an MCP tool reply: text a model reads, and data for the
  client program.
- **Step:** one model call in a turn, stored as an `agent_steps` row; each tool call it asks for is a `tool_calls` row.
- **Canary:** a marked value planted in data, so a test can show where it does and does not appear.
- **Vitest, Testcontainers:** the test runner, and the library that starts a real PostgreSQL in a container for
  functional tests ([ADR 0033](../testing-and-quality/0033-test-database-testcontainers.md)).
- **Seed rows:** the expenses a test writes before it runs.

## Context

The prompt and text stored in rows, such as an expense description a tool returns, are untrusted (research R6 82). A
model that obeys an instruction hidden in a row could try to write, delete, or read another user's rows. FR-039 asks
for a threat model and an automated red-team suite, FR-040 for a versioned eval set that checks tool choice,
arguments, step count and plan validity. Until #222 the data tools sent the model the whole result, rows included
(`apps/platform/data-mcp/app/src/data-tools.ts` 25-28 at `4523129`).

## Decision

1. **The model never reads a row value.** `query_dataset` and `aggregate_dataset` put the full result in
   `structuredContent`, for the chat service to render, and only `resultShape(result)` in `content`: the result's id,
   kind, dataset, column keys and types, row count, `totalRows` and `asOf`
   (`libs/runtime-agnostic/shared/data-contracts/src/result.ts` 68-84; the data service's `data-tools.ts` 26-29,
   50). The chat service hands the model `content` only (`apps/platform/chat/app/src/agent/data-tools.ts` 67-72), and
   the plan phase gets a list of results with no rows (`run-turn.ts` 80-91).
2. **Bounded steps per phase** (`apps/platform/chat/app/src/agent/run-turn.ts`):
   - the tool phase makes at most `AGENT_MAX_STEPS` model calls (182); out of steps with nothing found, the turn fails
     as `no_data` (225); a call to a tool that was not offered is refused without running (199);
   - the plan phase has `PLAN_ATTEMPTS` = 2, one retry after an invalid plan, then `invalid_plan` (78, 236-256).
3. **The other controls** of research R6 83, each in its own record: no write tools, a read-only login, and tools
   and an output format never in one request ([ADR 0041](0041-mcp-tools-through-an-agent-host.md)); the user only in
   the signed context
   ([ADR 0077](../security-and-auth/0077-signed-internal-context-between-services.md)); every plan checked against the catalog
   ([ADR 0074](0074-chat-catalog-registry-and-message-descriptors.md)); phase names only on the event stream
   ([ADR 0075](0075-chat-turns-stream-as-server-sent-events.md)).
4. **One red-team suite per service**, Vitest functional tests on a migrated PostgreSQL:
   - `apps/platform/chat/app/tests/functional/red-team.test.ts` drives the real routes with a compromised model: C1
     injected write and delete calls refused, nothing written; C2 a plan with a script, a link or an unpublished
     action fails the turn with no component sent; C3 another owner's conversation gets `404`; C4 a canary in a row
     reaches the user's table and no message sent to the model;
   - `apps/platform/data-mcp/app/tests/functional/red-team.test.ts` calls the real service: D1 a write tool is an
     error and stored text never reaches `content`; D2 owner arguments are refused; D3 SQL-injection strings are bound
     or refused; D4 forged contexts are refused before any database use.
5. **A recorded, versioned eval set.** `EVAL_CASES` holds seven cases at `EVAL_SET_VERSION` 3
   (`apps/platform/chat/app/tests/functional/evals/eval-set.ts` 9, 44-105). `evals.test.ts` runs each through the real
   turn route, tools and validators, then checks the stored steps and tool calls: only offered tools, no write tool,
   the expected tools and arguments, at most one answered data call per thing shown, the step bounds of item 2, the
   turn's status, a valid plan, its component kinds, and for two cases the figure against sums of the seed rows
   (`evals.test.ts` 175-222). The functional run replays committed recordings of `qwen3.6:27b` on Ollama
   (`evals/recordings.ts`); a recording for another version, prompt, tool or plan schema fails as "re-record"
   (`evals.test.ts` 104-108). `platform-chat-app:evals-live` with `EVAL_MODEL=ollama` asks a local model and writes
   candidates for the owner to review, never in CI (`evals.test.ts` 20-23, 79-89).

## Consequences

- Text in a row cannot instruct the model, and a model that obeys one still cannot write or read another owner's
  rows (C1, C4, D1, D2).
- The model cannot reason about row values; the tools compute every figure and the components show it. The tool
  descriptions say the reply is the shape only (the data service's `data-tools.ts` 74, 84), so the model does not
  query again for values it never sees, and an eval check fails extra data calls.
- Any change to a case, a prompt, a tool or the plan schema needs a new recording from a real model, which the owner
  reviews.
- Every recording is from Ollama; no Bedrock run has been recorded, since live Bedrock calls wait on AWS verifying
  the account.

## Alternatives considered

None recorded in research R6.
