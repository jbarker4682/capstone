# The bounded chat agent and its MCP tools

Why the chat agent reads data only through fixed tools, answers with checked UI components, never writes, and stops
at a daily cap. For architects and senior engineers; what is built so far is in the
[competency register](../competencies.md#11-ai-systems).

---

## Problem

- **The model should choose; tested code should do the work.** The first design had the model name one of four
  hard-coded operations. The aim became: the model decides which operation to call, deterministic tested code runs
  it, and the layer between them is a standard one, MCP (ADR 0041).
- **Model output is untrusted.** So are the prompt and text stored in rows, such as an expense description. A model
  that obeys an instruction hidden in a row could try to write, delete, or read another user's rows (ADR 0078).
- **Only validated A2UI may reach the browser.** The user must see that a turn is working, without seeing tool
  names, arguments or validation errors (ADR 0075).
- **Every question costs model calls** on the account's Claude API key, and anyone who signs in to the live demo
  can ask. The per-caller rate limits live in each running copy's memory: they stop bursts, not a day's total
  (ADR 0093).

---

## Chosen architecture

The request flow and its diagram are in [Agent chat architecture](../architecture/agent-chat.md).

- **Read-only tools over MCP.** `platform-chat-app` is the agent host. `platform-data-mcp-app` is an MCP server with
  three fixed read-only tools (`describe_datasets`, `query_dataset`, `aggregate_dataset`). It checks each query
  against the schema metadata, reads on a read-only login and has no write code. The model never writes SQL
  (ADR 0041).
- **The model reads shapes, not values.** A data tool gives the model only a result's id, kind, columns and row
  count. The chat service renders the rows from the full result, so text in a row cannot instruct it (ADR 0078).
- **A two-phase, bounded loop.** First the model calls tools, with no output format, for at most `AGENT_MAX_STEPS`
  model calls (6 by default). Then one call with no tools returns the presentation plan, retried once if the plan is
  invalid. Offered both at once, the model skipped the tools and invented result ids. A call to a tool that was not
  offered is refused without running (ADRs 0041, 0078).
- **Answers are validated A2UI.** The plan only names catalog components (`DataTable`, `Card`, `Form`) and the tool
  result or published action each one shows. The service checks it against the catalog, this turn's results and the
  published actions, builds the A2UI messages from the tool results, and sends them in the SSE stream's one final
  event. The page checks every event with the same schemas (ADRs 0074, 0075).
- **Writes are user actions.** The model can only name a published action in its plan, which the answer shows as a
  `Form`. The user's submit goes to `POST /actions`, which runs only published actions: the row it writes and a turn
  event, in one unit of work on the orchestrator login. The model has no route to a write (ADRs 0041, 0069, 0074).
- **A daily model-call cap.** Before a turn starts, `POST /turns` counts the signed-in user's stored model calls
  since midnight in the service's time zone, whatever their outcome. At `MODEL_CALLS_PER_DAY` (200 by default, a
  live setting) it answers `429 daily_limit_reached` and writes no turn. A turn begun under the cap may pass it by
  at most its own calls, 8 by default (ADR 0093).

---

## Rejected alternatives

- **Fixed operations chosen by an answer plan** (the first design): every new question type needs code
  ([ADR 0041](../adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md)).
- **Model-written SQL:** no safe way to bound it
  ([ADR 0041](../adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md)).
- **Write tools offered to the model, with confirmation:** puts a write path beside the model's tools
  ([ADR 0041](../adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md)).
- **A2UI's own form pattern** (the basic catalog's inputs and a button): the contract does not support the basic
  catalog, and one component per published action is what chat's catalog maps
  ([ADR 0074](../adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md)).
- **The in-memory rate limits with a daily refill:** one count per running copy, reset when a new copy starts
  ([ADR 0093](../adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)).
- **A cap on tokens or cost:** the closest to the bill, but the model client reports no token counts, so the model
  contract, three provider adapters and a migration would change first
  ([ADR 0093](../adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)).
- **A cap on turns instead of calls:** simpler to explain, but a turn's cost varies eightfold
  ([ADR 0093](../adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)).

---

## Evidence and ADRs

- Topic entry, with each thread's current rule: [Agent chat and AI decisions](../adrs/agent-chat-and-ai-000.md).
- [ADR 0041](../adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md): read-only MCP tools.
- [ADR 0069](../adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md): Forms and turn events.
- [ADR 0074](../adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md): the catalog.
- [ADR 0075](../adrs/records/agent-chat-and-ai/0075-chat-turns-stream-as-server-sent-events.md): the SSE stream.
- [ADR 0078](../adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md): shape-only
  replies, bounded steps, a red-team suite per service and a recorded eval set.
- [ADR 0093](../adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md): the daily model-call cap.
- Architecture: [Agent chat architecture](../architecture/agent-chat.md).
- Projects: [platform-chat-app](../../apps/platform/chat/app/README.md),
  [platform-data-mcp-app](../../apps/platform/data-mcp/app/README.md),
  [runtime-agnostic-chat-contracts](../../libs/runtime-agnostic/chat/contracts/README.md),
  [chat-page](../../libs/web/pages/chat/README.md).
- Register: [11. AI systems](../competencies.md#11-ai-systems), [2. Frontend](../competencies.md#2-frontend),
  [9. Performance and cost](../competencies.md#9-performance-and-cost), [10. Testing](../competencies.md#10-testing).

---

Shared repository concepts are defined in the [glossary](../glossary.md) and chat-specific terms in
[Agent chat architecture](../architecture/agent-chat.md#terms).
