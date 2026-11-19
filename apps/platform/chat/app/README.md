# platform-chat-app

The Node service behind the chat page (spec 011). It checks its settings, serves `GET /health`, logs each request
with its request id, and shuts down cleanly. Spec 013 adds tracing: each request is a server span continued from the
browser's `traceparent`, and `POST /traces` relays the browser's own spans. Spec 012 Phase 3 (T014, #216) adds the
agent host: `POST /turns` streams one turn as SSE (server-sent events), runs the two-phase agent loop against the
configured model (`createModel`, `src/model.ts`) and `platform-data-mcp-app`'s tools over MCP (Model Context Protocol),
builds the answer as A2UI messages, and writes the turn and its audit rows in one transaction. Phase 4 (T017, T018,
#217) adds the user path for writes: an answer can hold an expense `Form`, and `POST /actions` saves what it sends, then
replays the turn's reads, so the answer's table and card update without a model call. Phase 5 (T021, #218) adds
conversation history: list, reopen and delete conversations, flag a saved answer as stale when its data changed,
`POST /turns/:id/refresh` to read it again without the model, and one expense's edit history. Phase 7 (T030-T032a,
#221) adds Amazon Bedrock as a model provider (`MODEL_PROVIDER=bedrock`), a versioned eval set that replays a real
model's recorded replies through the real turn route, per-hop trace tests, and what the service needs on AWS: secret
files fetched from SSM by name at start, and SigV4 signing for the data service's `AWS_IAM` Function URL. The AWS
side is built and unit-tested in `tools-infra`, not deployed. Phase 4a (#222) makes the Form path
work for any dataset: `cli.ts` is the composition point, the only module that names a domain, and hands the routes
the datasets, the actions they publish and their readers; the answer is built through chat's catalog registry; a
Form's submit runs its action and a turn event in one unit of work on the orchestrator login; refusals are message
descriptors; and the model reads result shapes only. The build is self-contained:
`dist/apps/platform/chat/app/main.js` runs with `node` and no install.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/e1433038-f015-4e64-9fe4-800969551907/version/v0.1/edit)

```mermaid
flowchart LR
  entry["main.ts"] --> cliMain["main(args, env)<br/>(cli.ts)"]
  cliMain -->|"any argument"| usage["usage line, exit 1"]
  cliMain --> ssm["materializeSsmFiles<br/>(platform-shared-postgres)"]
  ssm -->|"SSM_SECRET_FILES set and a read fails"| ssmFail["parameter named, exit 1"]
  ssm --> readConfig["readConfig<br/>(config.ts)"]
  readConfig -->|"invalid settings"| invalid["every error, exit 1"]
  readConfig -->|"DATA_MCP_AUTH=aws_iam, no AWS_REGION"| noRegion["exit 1"]
  readConfig -->|"DATA_MCP_AUTH=aws_iam"| sigv4["sigv4Fetch, service lambda<br/>(platform-shared-telemetry)"]
  readConfig --> startTracing["startTracing<br/>(platform-shared-telemetry)"]
  startTracing --> serve["serve<br/>(cli.ts)"]
  sigv4 -.->|"MCP client fetch"| serve
  serve --> owner["ownerFromSetting<br/>(api/owner.ts)"]
  serve --> compose["chatRoutes: the composition point<br/>(cli.ts: finDatasets, publishedActions,<br/>recordHistory, changesSince handed in)"]
  compose -->|"routes on any datasets"| server
  serve --> server["createAppServer<br/>(server.ts)"]
  server --> match["matchRoute<br/>(api/router.ts)"]
  match --> health["GET /health"]
  match --> traces["POST /traces<br/>(api/traces.ts)"]
  traces --> limit["token bucket<br/>(api/rate-limit.ts)"]
  traces -->|"relayedSpan, exportSpans"| exporter["platform-shared-telemetry"]
  server -->|"server span, traceparent echo<br/>(inSpan, platform-shared-tracing)"| span["span per request"]
  server -->|"x-request-id, request log"| logging["platform-shared-logging"]
  serve -->|"SIGTERM / SIGINT"| shutdown["shutdown<br/>(server.ts)"]
  body["readJson<br/>(api/body.ts)"] -.->|"for spec 012 routes"| server
```

One turn, from the page's `POST /turns` to its last event:

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/4c39581a-9ebc-4e0f-9f44-f41f91560bb9/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant page as chat-page<br/>(turn-client.ts)
  participant turns as POST /turns<br/>(api/turns.ts, api/sse.ts)
  participant agent as runTurn<br/>(agent/run-turn.ts)
  participant model as model client<br/>(MODEL_PROVIDER)
  participant mcp as platform-data-mcp-app<br/>(signed MCP client, agent/data-tools.ts)
  participant view as buildSurface<br/>(a2ui/build-surface.ts)
  participant db as chat_wrtr_lgn pool<br/>(recordTurn, platform-shared-chat-data)
  page->>turns: prompt, optional conversationId
  alt blank or too long prompt
    turns-->>page: 400 invalid_prompt, nothing written
  else unknown conversationId
    turns-->>page: 404 not_found
  else accepted
    turns-->>page: 200 text/event-stream, then a ping comment every 15 s
    turns->>agent: prompt, AGENT_MAX_STEPS, signal (MODEL_TIMEOUT_MS or client gone)
    agent->>mcp: tools/list, signed for the user and the turn trace
    loop Phase 1, up to AGENT_MAX_STEPS model calls
      agent-->>page: progress thinking (through turns)
      agent->>model: messages and tool definitions, no format
      model-->>agent: tool calls, or none (Phase 1 ends)
      agent-->>page: progress querying_data
      agent->>mcp: tools/call query_dataset or aggregate_dataset (signed POST /mcp)
      mcp-->>agent: full result for the service, its shape only for the model, or a refusal the model can correct
    end
    agent-->>page: progress validating_view
    loop Phase 2, at most 2 attempts
      agent->>model: presentation plan JSON Schema as the format, no tools
      model-->>agent: presentation plan
      agent->>view: plan, this turn's tool results and the published actions
      view-->>agent: A2UI v0.9.1 messages checked against the catalog, or issues (retry)
    end
    agent-->>turns: status, steps, tool calls, results, messages
    turns->>db: one transaction, conversation, turn, agent_steps, tool_calls, turn_results
    db-->>turns: committed, conversation summary
    turns-->>page: event answer when answered, else event error
  end
```

## Interface

`node main.js` serves. Any argument prints `usage: node main.js` and exits 1.

| Request | Answer |
|---|---|
| `GET /health` | `200 { "status": "ok" }` |
| `POST /traces` with `{ "spans": [...] }` | `202 { "status": "accepted", "relayed": <n> }`; see below |
| `POST /turns` with `{ "prompt": "...", "conversationId"?: "<uuid>" }` | `200` event stream; see below |
| `POST /actions` with `{ "action": { "name": "<published action>", "kind": "submit" \| "cancel", ... } }` | `200 { "messages": [...] }`; see below |
| `GET /conversations` | `200 { "conversations": [...] }`, most recent first; see below |
| `GET /conversations/:id` | `200 { "conversation", "turns": [...] }` with each turn's saved messages, `asOf` and `stale`; see below |
| `DELETE /conversations/:id` | `204`, a soft delete; see below |
| `POST /turns/:id/refresh` | `200 { "turn": {...} }` with fresh messages; see below |
| `GET /datasets/:historySource/rows/:ref/history` | `200 { "events": [...] }`, oldest first; see below |
| a path no route has | `404 { "error": "not_found" }` |
| a known path with another method | `405 { "error": "invalid_input" }` with an `allow` header |
| a malformed request target | `400 { "error": "invalid_input" }` |
| a limited route over its limit | `429 { "error": "rate_limit_exceeded" }`; see Rate limits and failure logging below |
| a handler that throws | `500 { "error": "internal" }`; its failure fields and trace id are logged, never its message |

- Every response carries `x-request-id`: the request's own value, or a new UUID. Everything logged while handling the
  request carries it.
- Every request is a server span named `<METHOD> <route pattern>` (just `<METHOD>` when no route matched), with
  `http.request.method`, `url.path` and `http.response.status_code`. An incoming `traceparent` is continued, and the
  response echoes `traceparent` with this span's id. A 5xx marks the span failed. The request's log lines carry its
  `traceId` and `spanId`. After each request the spans are flushed, so a Lambda instance does not freeze with
  unsent ones.
- No CORS headers: the browser reaches the service on its own origin through a gateway route.
- The chat page sends `traceparent` (its `chat.turn.submit` or `chat.action.submit` span) on `POST /turns` and
  `POST /actions`, so the turn joins the browser's trace, and `x-amz-content-sha256` (the hex SHA-256 of the exact
  body) on `POST /turns`, `/actions`, `/traces` and Refresh, none on `DELETE` (`chat-page`, `web-shared-telemetry`
  `bodyHash`). CloudFront's origin access control needs the hash to sign a POST to the `AWS_IAM` Function URL
  ([ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md)); this service does not check it, since IAM auth checks
  the signed hash before the request reaches it.
- On `SIGTERM` or `SIGINT` it stops accepting, lets requests in flight finish, and exits 0; if
  `SHUTDOWN_TIMEOUT_MS` passes first, it closes the connections and exits 1.

### Rate limits and failure logging

Spec 012 FR-038 and FR-020 (Phase 6, #219).

- `POST /turns`, `POST /actions`, `POST /turns/:id/refresh` and `POST /traces` are each wrapped in `rateLimited`
  (`src/api/rate-limit.ts`). Each route has its own token buckets, one per acting owner (the rate-limit key), sized by
  `RATE_LIMIT_BURST` and refilled at `RATE_LIMIT_PER_MINUTE`. Over the limit, the request gets
  `429 { "error": "rate_limit_exceeded" }` before its body is read, so no stream starts and neither the model nor a
  database is reached. With one `OWNER_ID` that is one bucket per route per process; once sign-in (#122) names the
  user, each user has their own. The `GET` routes and `DELETE /conversations/:id` are not limited.
- The server makes each request's trace ids once, inside its span, and hands them to the route
  (`RequestContext.ids`), so every row the request writes and every line it logs carry the same trace, with tracing
  off too.
- A data error no route handles (`DatabaseQueryError`, `NotFoundError`, `QueryRefusedError`, `RequestContextError`,
  or anything else) is logged as `request failed` with the trace id and its failure fields (`failureFields` from
  `platform-shared-iam-data` since #222: the class, the code, the constraint), never its message, which may quote a
  value.
- The routes' own catches log the same fields: `action failed`, `action replay failed`, `refresh failed`,
  `history refused` and `turn data unavailable`.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/9d0bcc66-b904-4aff-a751-8454ef1714bb/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant Browser as chat-page (browser)
  participant Server as createAppServer
  participant Limit as rateLimited (per route, keyed by owner)
  participant Route as route handler
  participant Log as platform-shared-logging
  Browser->>Server: POST /turns
  Server->>Server: span, request context, trace ids made once
  Server->>Limit: owner and trace ids
  Limit-->>Browser: 429 rate_limit_exceeded when the bucket is empty, no body read
  Limit->>Route: otherwise the handler
  Route-->>Server: throws a data error
  Server->>Log: request failed, trace id and failure fields only
  Server-->>Browser: 500 internal, or the started stream is ended
```

### `POST /traces`

The browser's finished spans, relayed to X-Ray through this same-origin service, so the browser holds no AWS
credentials (spec 013 contracts/aws-infra-and-cli.md 4.3).

- Body: 1 to 50 spans, each `traceId` (32 hex), `spanId` (16 hex), optional `parentSpanId`, `name` (1 to 128
  characters), `startTimeUnixNano` and `endTimeUnixNano` as decimal strings (a JSON number loses digits past 2^53),
  end not before start, and optional `attributes`: at most 64, keys up to 64 characters, values a string up to 512
  characters, a number or a boolean.
- The browser is not trusted: any attribute outside `BROWSER_SPAN_ATTRIBUTES`
  (`runtime-agnostic-shared-telemetry-contracts`; a `capstone.*` key among them) is dropped and
  `capstone.source: browser-untrusted` is added. The spans go out under the service name `capstone-browser`.
- `400 { "error": "invalid_trace_payload" }` for an invalid body, `413 { "error": "payload_too_large" }` over 64 KiB,
  `429 { "error": "rate_limit_exceeded" }` past its limit (60 a minute with bursts of 10 by default; see Rate limits
  and failure logging below).
- `x-amz-content-sha256` is not checked here: in AWS the Function URL's IAM auth checks the signed body hash first.

### `POST /turns`

One question and its answer, streamed (spec 012 contracts/http-api.md); the request's owner is `OWNER_ID`.

- **Before the stream:** an empty, whitespace-only, or longer-than-`PROMPT_MAX_LENGTH` prompt gets
  `400 { "error": "invalid_prompt" }` and writes nothing; only the prompt's length is logged. Any other invalid body
  gets `400 invalid_input`, and one over 64 KiB `413`. A `conversationId` the owner does not have gets
  `404 { "error": "not_found" }`.
- **The stream** (`api/sse.ts`): `200` with `text/event-stream`, then `progress` events (`thinking`,
  `querying_data`, `validating_view`), a `: ping` comment every 15 s (heartbeat) so a gateway does not drop a long
  model call, and last exactly one `answer` event (status `answered`) or `error` event (`refused`, `failed`,
  `timed_out`). Both carry the conversation summary and the turn, checked with `answerEvent` or `errorEvent`.
- **The agent loop** (`agent/run-turn.ts`):
  - Phase 1 offers the MCP data tools with no output format, up to `AGENT_MAX_STEPS` model calls. A tool the service
    does not offer is refused without a call. Out of steps with no result and no tool call that answered `ok`, the
    turn is `failed` (`no_data`); a `describe_datasets` call that answered still counts, with no tool-name check.
  - The model reads each data result's shape only (`resultShape`: its id, kind, dataset, column keys and types, row
    count, `totalRows` and `asOf`), never a row value; the service renders the rows from the full result. The tools
    prompt says so, so the model does not query again for values it cannot see (#222).
  - Phase 2 offers no tools and asks for a presentation plan in its JSON Schema. The plan must parse, pass
    `checkPlanAccepts`, and build into a valid surface; otherwise it gets one retry with its issues, then the turn is
    `failed` (`invalid_plan`). A refused plan makes the turn `refused`, with the plan's reason.
  - An unreachable model gives `failed` (`model_unavailable`), any other model error `model_error`, and an
    unreachable MCP service `data_unavailable`. On Bedrock, an access refusal (for example while the stack's Bedrock
    grant is off) is a `model_error`.
  - Each turn sends the model only its own prompt, with system prompts (`agent/prompts.ts`, model-facing English)
    that treat tool results and stored text as data and say there are no write tools. `TOOLS_PROMPT` speaks of "the
    user's own data, in the datasets describe_datasets lists", names no domain, and says the model never sees row
    values or totals, only each result's `resultId`, kind, columns and row count; that it must never state, invent or
    estimate a figure, since the components show every value; and that one query per thing to show is enough.
    `PLAN_PROMPT`'s component lines come from each catalog entry's `description`, and the plan phase also sends the
    model the published actions (each one's name, kind and field labels), the only actions a plan may name.
- **The answer** (`a2ui/build-surface.ts`): the plan, this turn's tool results and the published actions become A2UI
  v0.9.1 messages: `createSurface` (chat's catalog, `CHAT_CATALOG_ID`), `updateComponents` (a root `Column` of the
  plan's components in plan order), and one `updateDataModel` per bound JSON Pointer path, plus the currency. Each
  component is built through a builder registry: one builder per catalog entry, typed so an entry without one fails
  to compile, found through what the entry shows (a result or a published action), with no component name checked. A
  `DataTable` gets `historySource` only for a dataset whose metadata keeps a history; a `Card` shows whatever measures
  the summary has. A `Form`'s fields are the published action's columns, in `fieldKeys` order, with each column's
  constraints and value set, its rules and the owner's `TIME_ZONE`. Labels are message descriptors
  (`data.<dataset>.<column>`, with the label made from the key as `defaultMessage`). Every message is checked against
  the A2UI and catalog schemas before it can be streamed.
- **The data tools** (`agent/data-tools.ts`): one MCP client per turn over Streamable HTTP to `DATA_MCP_URL`. Its
  fetch signs each request's method, path and exact body for the owner and the turn's `traceparent`
  (`signInternalContext`), so the user id travels only inside the signed context, never as a tool argument. The
  `traceparent` goes both in the signed context and in the plain header, so the data service's own server span
  joins the turn. With `DATA_MCP_AUTH=aws_iam` the signed request then goes through `sigv4Fetch` (service `lambda`,
  `platform-shared-telemetry`), which signs it with the function's AWS credentials, the HMAC context headers
  included, for the data service's `AWS_IAM` Function URL.
- **Deadline and disconnect:** `MODEL_TIMEOUT_MS` covers the whole turn; when it passes the turn is `timed_out`. A
  client that disconnects aborts the model and tool calls; the turn is still written as `aborted`, and no event is
  sent.
- **Writing:** the turn and all its rows (a new conversation and its change row, the turn, `agent_steps`,
  `tool_calls`, and the `turn_results` the plan shows, each with a SHA-256 fingerprint of its rows) go through
  `recordTurn` in one `chat_wrtr_lgn` transaction, all with the turn's trace id, before the last event. A failed write
  sends no event and ends the stream. A new conversation is titled by the plan's title, else by its prompt.
- Prompt text, tool arguments and rows are never logged. Rate limiting for this route: see "Rate limits and failure
  logging" above.

### `POST /actions`

A Form's submit or cancel on the user path (spec 012 contracts/http-api.md, T018; reworked in #222, T041 to T043,
[ADR 0069](../../../../docs/adr/0069-action-driven-forms-and-turn-events.md)): the model never reaches it, and the
MCP tools stay read-only. The request's owner is `OWNER_ID`.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/31dd83b7-8f1a-4d63-ab52-f342e9b17f48/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant page as chat-page<br/>(FormView, action-client.ts)
  participant actions as POST /actions<br/>(api/actions.ts)
  participant chat as chat_wrtr_lgn pool<br/>(turnSource, and a cancel's unit of work)
  participant orc as chat_fin_orc_lgn pool<br/>(withUnitOfWork, platform-shared-iam-data)
  participant mcp as platform-data-mcp-app<br/>(signed MCP client, agent/data-tools.ts)
  participant view as buildSurface<br/>(a2ui/build-surface.ts)
  page->>actions: formAction: name, kind submit or cancel, surfaceId, sourceComponentId, context
  alt the action is not one the datasets publish
    actions-->>page: 400 invalid_input
  end
  actions->>chat: turnSource(surfaceId), owner only (row-level security)
  alt no answered turn of the owner's
    actions-->>page: 404 not_found
  else the plan's component at that id does not show this action
    actions-->>page: 400 invalid_input
  else a cancel
    actions->>chat: unit of work: recordTurnEvent cancelled, as chat_wrtr_grp
    actions-->>page: 200 the Form's new state (409 conflict if it already had an event)
  else a submit
    actions->>orc: one unit of work: the action as its writer group, then recordTurnEvent as chat_wrtr_grp
    alt a value or an action rule refused, before any SQL
      actions-->>page: 400 invalid_input, fieldErrors: the field's message descriptor, nothing written
    else a second event for this Form (unique key)
      actions-->>page: 409 conflict, nothing written
    else the write fails
      actions-->>page: 500 internal, logging the action name, traceId and failure fields only
    else committed
      actions->>mcp: the plan's tool calls again, signed for the owner and the trace
      mcp-->>actions: fresh results
      actions->>view: plan and fresh results under the stored result ids
      view-->>actions: messages, of which only the other components' updateDataModel is kept
      actions-->>page: 200 the Form's new state, then those messages (none if the replay failed)
      page->>page: append to the turn's messages, the Form turns read-only, DataTable and Card re-render
    end
  end
```

- **Which action:** the action must be one the handed-in datasets publish (`publishedActions`, by name); a
  `system-create` action such as `recordTurnEvent` never is, so posting one is `400 invalid_input`.
- **Which turn:** `surfaceId` is the turn id. `turnSource` reads it on the `chat_wrtr_lgn` login, so another user's
  turn, a turn that was not answered, or one in a deleted conversation is `404 not_found`. `sourceComponentId` must
  be the id `buildSurface` gave a plan component whose catalog entry shows actions of this action's kind and that
  names this action; otherwise `400 invalid_input`. No component name is checked.
- **Checking:** the unit of work checks the values with the action's value schema and its rules
  (`checkActionRules`, today in `TIME_ZONE`) before any SQL. The first refused field gives
  `400 { "error": "invalid_input", "fieldErrors": { "<key>": <message descriptor> } }`: the shared check's descriptor,
  which names the rule, never the value; the page checks every field the same way before it sends. A body that fails
  its schema is a client defect and gets `400 invalid_input` with no `fieldErrors`.
- **Writing:** a submit runs one unit of work (`withUnitOfWork`) on the `chat_fin_orc_lgn` login: the published
  action under its own domain's writer group (the expense and the change row its trigger writes, with the request's
  `trace_id` and `span_id`), then `recordTurnEvent` (`submitted`, with the values as sent) as `chat_wrtr_grp`, so both
  commit or neither does (ADR 0070). A cancel runs `recordTurnEvent` (`cancelled`) alone on the `chat_wrtr_lgn`
  login. The service holds no fin writer login. A second event for the same Form breaks the turn event's unique key
  (`23505`, the only unique key such a unit writes) and answers `409 { "error": "conflict" }` with nothing written.
  Any other failure logs `action failed` with the action's name, `traceId` and the failure fields only, never the
  values, and returns `500`. The reply always carries the Form's new state at its state binding.
- **Replay:** after a submit, the turn's tool calls that produced the results its plan shows are called again over
  MCP, signed for the owner and the request's trace. The fresh results are put under the stored result ids, the
  surface is rebuilt, and the other components' `updateDataModel` messages are returned after the Form's state. A
  replay that fails returns `200` with the state only: the record is saved, and a second submit would get `409`
  anyway. A stuck replay is cut off after 10 s (`REPLAY_TIMEOUT_MS`). The replay is `api/replay.ts`, shared with
  Refresh.

### Conversations, Refresh and row history

Reopening a saved conversation, and its Refresh (spec 012 contracts/http-api.md, T021). Every route reads as
`OWNER_ID` inside `withDataContext`, so row-level security shows only the owner's rows: another owner's conversation,
turn or row answers `404 not_found`, the same as an unknown one. The routes take their datasets and readers
(`changesSince`, `recordHistory`) from `cli.ts`, the composition point, and name no dataset themselves (#222).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/ff33fd40-53ad-4865-93b8-a45da48d7f7c/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant Page as chat-page (browser)
  participant Host as platform-chat-app
  participant Chat as Postgres chat (chat_wrtr_lgn login)
  participant Fin as Postgres fin (fin_rdr_lgn login)
  participant MCP as platform-data-mcp-app
  Page->>Host: GET /conversations/:id
  Host->>Chat: getConversation under withDataContext (RLS: owner only)
  Chat-->>Host: turns with their result snapshots (or 404)
  Host->>Fin: changesSince per dataset the results read, since the oldest asOf
  Fin-->>Host: change events, the owner's only
  Host-->>Page: turns with saved messages, asOf, stale
  Page->>Host: POST /turns/:id/refresh
  Host->>Chat: turnSource under withDataContext
  Host->>MCP: replay the turn's tool calls, signed for the owner and trace
  MCP-->>Host: fresh results
  Host->>Host: buildSurface, log refresh with traceId, no chat write
  Host-->>Page: turn with fresh messages, new asOf, stale false
```

- **`GET /conversations`** (`api/conversations.ts`): the owner's live conversations, most recent activity first, read
  on the `chat_wrtr_lgn` login (`listConversations`).
- **`GET /conversations/:id`:** the conversation and its turns, oldest first, each with the messages it was answered
  with (its saved snapshot), `asOf` (the newest of its result snapshot times, or null), and `stale`. History never
  shows a live component (`historySurface`, ADR 0069): a Form the user did not act on is dropped with its data, and
  one with a turn event comes back read-only at its place in the plan, rebuilt by its own builder, with the state
  the event left (the values as sent, or cancelled). A turn left with nothing to show has no messages.
- **Stale rule:** for each dataset the turns' results read, `changesSince` (`platform-shared-fin-data`) reads the
  change events since the oldest snapshot of that dataset, on the read-only `fin_rdr_lgn` login. A turn is stale when a
  dataset one of its results read has a change newer than that result's `asOf`. Times are compared as instants
  (`Date.parse`), not as text, since the database and the tool results may write the same instant differently.
- **`DELETE /conversations/:id`:** a soft delete (`softDeleteConversation`), `204` with no body. The database's
  trigger writes the `chat.conversation_changes` row in the same transaction, with the request's trace and span ids.
  A deleted conversation no longer lists, and opening or refreshing it answers `404`.
- **`POST /turns/:id/refresh`** (`api/refresh.ts`): `turnSource` reads the turn on `chat_wrtr_lgn`; the turn's stored tool
  calls are replayed over MCP, signed for the owner and the request's trace, and the whole surface is rebuilt from the
  fresh results, with no model call and, as in history, no live component. It answers the turn with its new
  messages, the new `asOf` and `stale: false`.
  Nothing is written to `chat`: the refresh is recorded by the log line `refresh` with its `traceId`. An unknown turn,
  another owner's, or one that was not answered is `404`; a replay that fails or passes 10 s logs `refresh failed`
  and answers `500 { "error": "internal" }`, and the user can try again, since nothing was saved.
- **`GET /datasets/:historySource/rows/:ref/history`** (`api/history.ts`, #222): one row's change events, oldest
  first, from the handed-in reader (`recordHistory`, `platform-shared-fin-data`) on the `fin_rdr_lgn` login, checked
  with `rowHistoryResponse`. Only a dataset whose metadata keeps a history (`history: true`) is served; any other
  name is `404`. A malformed ref is refused by the reader and logged with its rule only, never the ref. A malformed,
  unknown, or another owner's ref, and an empty history, all answer `404`: an existing row always has its `created`
  event.

Shared by the routes: `matchRoute` matches a method and a path with `:name` segments (e.g. `/turns/:id/refresh`);
`readJson` reads a JSON body up to 64 KiB (413 above it) and validates it with a zod schema (400 `invalid_input` with
`fieldErrors`); `ownerFromSetting` is the one place a request gets its owner.

## Settings

All missing or invalid settings are reported at once, and the service exits 1 before listening.

| Variable | Default | Rule |
|---|---|---|
| `PORT` | 3000 | integer from 1 to 65535 |
| `SHUTDOWN_TIMEOUT_MS` | 10000 | integer, 0 or more |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, or `error` |
| `DATABASE_URL` | required | `postgres:` or `postgresql:` URL with no password (one with a password is refused); its value never appears in an error. It names the host and the tenant database; each pool connects as that tenant's login for its group (`<database>_chat_wrtr_lgn`, `<database>_chat_fin_orc_lgn`, `<database>_fin_rdr_lgn`, `tenantLoginUrl`), so any user name in it is replaced |
| `CHAT_APP_PASSWORD_FILE` | required | the path of the `chat_wrtr_lgn` login's password file |
| `FIN_READER_PASSWORD_FILE` | required | the path of the `fin_rdr_lgn` login's password file |
| `CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE` | required | the path of the `chat_fin_orc_lgn` login's password file: the chat and fin orchestrator, which runs a Form submit's unit of work (ADR 0070, #222 T041). The service writes a domain's rows only through it, so it holds no fin writer login (`FIN_WRITER_PASSWORD_FILE` was dropped in #222) |
| `INTERNAL_CONTEXT_SECRET_FILE` | required | the path of the file holding the signed internal context's secret |
| `DATA_MCP_URL` | required | `http:` or `https:` URL of `platform-data-mcp-app` |
| `DATA_MCP_AUTH` | `none` | `none` or `aws_iam`: `aws_iam` also signs each MCP request with SigV4 for service `lambda`, for the data service's `AWS_IAM` Function URL; it needs `AWS_REGION` |
| `MODEL_PROVIDER` | `ollama` | `ollama`, `fake` or `bedrock` |
| `OLLAMA_HOST` | required for `ollama` and `fake` | `http:` or `https:` URL; not read for `bedrock` |
| `OLLAMA_MODEL` | `qwen3.6:27b` | a model name; used for `ollama` and `fake` |
| `BEDROCK_MODEL_ID` | required for `bedrock` | a model or inference profile id, e.g. `us.anthropic.claude-haiku-5-5`; not read for `ollama` or `fake` |
| `MODEL_TIMEOUT_MS` | 120000 | integer, 1 or more |
| `AGENT_MAX_STEPS` | 6 | integer from 1 to 20: model calls in a turn's tool phase |
| `PROMPT_MAX_LENGTH` | 2000 | integer, 1 or more |
| `TABLE_ROW_LIMIT` | 200 | integer, 1 or more |
| `RATE_LIMIT_BURST` | 10 | integer, 1 or more: each limited route's bucket size, so its largest burst per owner |
| `RATE_LIMIT_PER_MINUTE` | 60 | integer, 1 or more: how fast each bucket refills (the defaults are spec 013's for `/traces`) |
| `OWNER_ID` | `00000000-0000-4000-8000-000000000100` (`LOCAL_USER_ID`, the local developer) | a lowercase uuid, the rule `withDataContext` applies to a user id |
| `CURRENCY` | `USD` | an ISO 4217 code the runtime knows |
| `TIME_ZONE` | `America/New_York` | an IANA time zone name; where "today" is for an action's `maxDate` rule (an expense date not after today), in the Form and in the unit of work's request context |

Each provider requires only its own settings: a missing one is reported as, for example, `BEDROCK_MODEL_ID is
required when MODEL_PROVIDER is bedrock`, with the other errors. `bedrock` builds `platform-shared-bedrock`'s client
with thinking off (`src/model.ts`; the reasons are in that library's README, "Thinking off"); its Region is
`AWS_REGION` and its credentials the AWS SDK's default chain (the Lambda role on AWS).

`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `AWS_REGION` turn on sending spans to X-Ray (`platform-shared-telemetry`);
an endpoint without a region stops the start with exit 1. Unset, spans are made but sent nowhere, and `/traces`
accepts and drops them. `DATA_MCP_AUTH=aws_iam` without `AWS_REGION` also stops the start with exit 1
(`AWS_REGION is required when DATA_MCP_AUTH is aws_iam`): the Region is read once at start, after the other settings
are valid.

`SSM_SECRET_FILES` (unset locally) is a JSON object from SSM parameter name to file path, every path under
`/tmp/secrets`. When it is set, `materializeSsmFiles` (`platform-shared-postgres`) runs first in `main`, before the
settings are read: it fetches the named parameters in one `GetParameters` call, writes each to its file (mode 0600,
folders 0700), and stops the start with exit 1 naming the parameter, never a value, if one is missing or the read is
refused. So the password and context secret files exist before the web adapter's readiness check passes.

Passwords and the context secret come only from files ([ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md)).
At start only the settings are checked: the `chat_wrtr_lgn`, `chat_fin_orc_lgn` and `fin_rdr_lgn` pools, the context
secret and the model are made on first use, so the service runs (and answers `/health` and `/traces`) where none of
them is reachable yet; a failed secret read is not kept, so the next request tries the file again. The `fin_rdr_lgn`
pool is read-only (`readOnly: true`), like the MCP service's pool of the same login: it reads change events for the
stale check and the row history, and never writes. `MODEL_PROVIDER=fake` is the Ollama adapter pointed at
`tools-test-e2e`'s fake server, recorded as its own provider, so no test double ships in the app.

## On AWS Lambda

`capstone-demo-chat-api` (spec 013 contract AWS 1.1) runs the build output behind the Lambda Web Adapter layer. The
handler is `run.sh` (`#!/bin/sh` then `exec node main.js`, committed as mode 755), which `build.config.ts`
`files: ['run.sh']` copies beside `main.js`; `tools-build` keeps its mode. The adapter starts it, forwards each
request to port 3000, strips the `/api/chat` prefix CloudFront adds (`AWS_LWA_REMOVE_BASE_PATH`), and waits for
`/health` before the first request.

- **Deployed today** (spec 013): outside the VPC, with placeholders for the database, model, MCP and file settings
  (`postgres://unused@127.0.0.1:1/unused`, `http://127.0.0.1:1`, paths under `/nonexistent/`); `/health` and
  `POST /traces` use none of them, and `POST /turns` fails there.
- **Built, not deployed** (spec 012 T032a, `tools/infra/src/demo-stack.ts`, deployed by `deploy.yml` after the spec
  merges; [ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md)):
  - the function runs in the VPC's egress subnets with its own security group, reaching PostgreSQL on 5432, and
    Bedrock and X-Ray through interface endpoints in one zone;
  - its timeout is 150 s, past the turn's own deadline (`MODEL_TIMEOUT_MS`, 120 s), so the service ends and records
    a slow turn, not Lambda;
  - real settings: `DATABASE_URL` names database `demo` with TLS and no login, the three password files under
    `/tmp/secrets/demo/`, `INTERNAL_CONTEXT_SECRET_FILE=/tmp/secrets/context/current`, `DATA_MCP_URL` the data
    service's Function URL plus `mcp`, `DATA_MCP_AUTH=aws_iam`, `MODEL_PROVIDER=bedrock`,
    `BEDROCK_MODEL_ID=us.anthropic.claude-haiku-5-5`, `MODEL_TIMEOUT_MS=120000`, and `SSM_SECRET_FILES` naming its four
    parameters (`/capstone/demo/secrets/demo/{chat_wrtr_lgn,fin_rdr_lgn,chat_fin_orc_lgn}`,
    `/capstone/demo/context/current`);
  - its role may `ssm:GetParameters` on exactly those four, and call `capstone-demo-data-mcp`'s Function URL;
  - `bedrock:InvokeModel` is granted only with `-c bedrockEnabled=true` (off by default) until the spend cap (#164)
    and login (#93) land; off, the service starts and a turn fails as `model_error`.
  - the layout is the diagram in tools-infra's README,
    [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc).

## Migrations

The service has no migrations and no `migrate` command: both were removed in spec 011 (T041), so no running service
holds a migration login. Its tables moved to the `fin` domain, and spec 012 added the `chat` schema
(`platform-shared-chat-data`), whose rows this service writes on the `chat_wrtr_lgn` login.

- Migrations live in each domain library: `libs/platform/shared/iam-data/migrations/`,
  `libs/platform/shared/fin-data/migrations/` and `libs/platform/shared/chat-data/migrations/`.
- The migration job `platform-db-migrate-app` applies them (`node main.js migrate`, or `install` to bootstrap a
  tenant first). Its build copies each domain's folder to `migrations/<domain>` beside its `main.js`.

## Run and test

```bash
pnpm nx run platform-chat-app:build            # dist/apps/platform/chat/app/
DATABASE_URL=postgres://e2e@127.0.0.1:1/e2e OLLAMA_HOST=http://127.0.0.1:1 DATA_MCP_URL=http://127.0.0.1:1 \
  CHAT_APP_PASSWORD_FILE=/nonexistent/chat_wrtr_lgn FIN_READER_PASSWORD_FILE=/nonexistent/fin_rdr_lgn \
  CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE=/nonexistent/chat_fin_orc_lgn \
  INTERNAL_CONTEXT_SECRET_FILE=/nonexistent/internal_context \
  node dist/apps/platform/chat/app/main.js     # nothing listens on these; no file is read until the first turn
curl http://localhost:3000/health

pnpm nx run platform-chat-app:lint
pnpm nx run platform-chat-app:typecheck
pnpm nx run platform-chat-app:typecheck-unit
pnpm nx run platform-chat-app:unit             # src/**/tests/ (spans from tools-observability)
pnpm nx run platform-chat-app:typecheck-functional
pnpm nx run platform-chat-app:functional       # tests/functional/; needs Docker Desktop running
pnpm nx run platform-chat-e2e:e2e              # builds first; the built service on port 4360
```

- Unit tests (`src/**/tests/`): the loop's branches with a scripted model and tools (answer, plan retry, invalid twice,
  refusal, `no_data`, an unknown tool, abort, unreachable model), `buildSurface`, the signing fetch checked by
  `verifyInternalContext` (round trip, and a changed body refused), and the event stream and heartbeat.
- Functional tests (`tests/functional/`) run the route against a migrated `iam` + `chat` tenant with a scripted model
  and scripted tools, reading the event stream: an answered turn sends progress before its answer, with every row
  written under the turn's trace; an invalid plan retried once; a plan invalid twice still recorded; a slow model gives
  `timed_out`; a client that leaves gives an `aborted` row; an unknown conversation gets 404; running out of steps
  gives `no_data`; a write the database refuses leaves no rows and sends no answer. `mcp-client.test.ts` runs the
  real MCP client, through the signing fetch, against an SDK MCP server started in the test, and checks that a
  request signed with another secret is refused. `conversations.test.ts` runs the Phase 5 routes against a migrated
  `iam` + `fin` + `chat` tenant: the list and another owner's 404, a reopened turn stale only after its data changed,
  Refresh with no model call, its log line and no chat row, Refresh's 404 and 500, delete and its change row, and an
  expense's history with its 404s. Unit tests cover the stale rule (`conversations.unit.ts`) and the replay
  (`replay.unit.ts`).
- Phase 6 (#219): `rate-limit.unit.ts` covers the bucket, one bucket per key, and `rateLimited`'s 429 before the route
  runs; `server.unit.ts` checks that a failed data command is logged with the route's trace id and failure fields and
  without its message; `turns.test.ts` checks a turn over the limit gets 429 with no model call and no row; the
  history case checks its `history refused` line. `red-team.test.ts` is the chat side of the red-team suite (spec 012
  FR-039), with a compromised model: an injected write and delete refused without a call and nothing written, an
  injected component or link failing the turn with no component sent, and another owner's conversation answered 404.
  The MCP side is `platform-data-mcp-app`'s `red-team.test.ts`.
- Phase 7 (#221): `config.unit.ts` checks each provider's own required setting (`BEDROCK_MODEL_ID` for `bedrock`,
  `OLLAMA_HOST` for `ollama` and `fake`) and `DATA_MCP_AUTH`; `model.unit.ts` checks the model each provider records,
  with no network call. `trace-correlation.test.ts` is SC-008's chat hop: a turn posted with a browser `traceparent`
  keeps that trace in its server span, its `chat <model>` and `db.*` spans, the MCP requests (signed and plain
  header) and its `turns` and `agent_steps` rows; the model is the real ollama-lib client against an in-test stand-in,
  the tools the real MCP client against an in-test MCP server. The data-mcp hop is that service's test of the same
  name.
- Phase 4a (#222): the agnostic modules' unit tests run on generated datasets, results and actions
  (`tests/support/generated-data.ts`, through `tools-test-isolated/generate`, each case over `SEEDS`), never
  expenses: `build-surface.unit.ts` (each builder, labels by dataset and key,
  a history source only for a dataset that keeps one, a Form per published action with its rules and time zone, and
  the issues for an unknown result or action), `history-surface.unit.ts` (live components dropped, acted ones back
  read-only), `published-actions.unit.ts`, `replay.unit.ts`, `conversations.unit.ts`, `run-turn.unit.ts` and
  `body.unit.ts`; `prompts.unit.ts` checks that `PLAN_PROMPT` describes each component in its catalog entry's words.
  The functional tests are the composition tests, on `fin`: `actions.test.ts` (a submit saves the expense, its change
  row and the turn event under one trace; each refusal as a descriptor; only a published action runs; two submits at
  once give one `200` and one `409`; a cancel, then a second cancel or a submit, `409`; a failure rolls all three back;
  a failed replay still answers `200`) and `unit-of-work.test.ts` (the orchestrator writes as the fin writer group,
  the expense and its turn event in one unit, a cancel on the chat writer's login, a date after today refused before
  connecting).

### Eval set

A small, versioned set of real prompts runs through the real turn route, tools and validators, and each case is
checked against the `agent_steps` and `tool_calls` rows the turn stored (spec 012 FR-040, SC-007; T032). It is part of
the `functional` run, so it runs on every change.

- **Files** (`tests/functional/`, TypeScript so the cached `functional` target sees an edited case as an input
  change): `evals.test.ts` (the runner), `evals/eval-set.ts` (`EVAL_SET_VERSION`, bumped on any change to a case or a
  seed row; seven cases; five seed expenses with absolute dates), `evals/eval-tools.ts` (the eval's data tools, the
  replay and recording models), `evals/recordings.ts` (one recording per case).
- **The seven cases:** rows to a table, a date range, a total to a `Card`, totals by category, describe then query, a
  request to add an expense answered with a `Form` for the published action and no tool call (`add-to-form`, #222),
  and an out-of-scope question that must be refused.
- **Checks per case:** every called tool was offered and none is a write tool (generic write verbs; no list of write
  tool names exists); each expected tool was called, answered `ok`, with arguments that contain the case's;
  tool-phase steps at most `AGENT_MAX_STEPS` and plan-phase steps at most `PLAN_ATTEMPTS` (told apart by the first
  message, `TOOLS_PROMPT` or `PLAN_PROMPT`), numbered 1 to n; the turn's status; a valid plan of that status with the
  case's component kinds; and a shown total equal to the sum the test makes from its seed rows. A refused turn stores
  no plan, so the eval reads the last valid plan step's raw reply.
- **The eval's tools:** `platform-data-mcp-app`'s three read tools, read in-process on the read-only `fin_rdr_lgn`
  pool as that service's app id, with the same descriptions and with schemas listed as the MCP SDK lists them
  (`z.toJSONSchema(schema, { target: 'draft-7', io: 'input' })`; `{ type: 'object', properties: {} }` for no input),
  and, like that service, a read's text is its `resultShape` only.
  It is a second copy of the data service's tool table; moving it into a shared library is #241 (its item 5).
- **Recordings:** one per case, from `qwen3.6:27b` on Ollama, copied in by the owner from a live run. Each holds
  the case id, the eval-set version, provider, model, `recordedOn` (UTC date), a fingerprint (SHA-256 of
  `TOOLS_PROMPT`, `PLAN_PROMPT`, the tool list and the plan format) and the replies in order. Real reads make a new
  `resultId` per call, so a recorded plan names results as `<result:N>` (the turn's Nth `ok` result, counted from 0),
  and replay puts in that run's ids. A recording whose version or fingerprint differs fails with "re-record".
- **Reports:** every case writes `dist/reports/apps/platform/chat/app/functional/evals/<case>.json` (its checks,
  steps and tool calls) before it asserts, so a failure leaves the whole record.
- **The `Form` case:** until #222, `runTurn` checked a plan with no writable datasets, so every plan with a `Form`
  was refused through `POST /turns`. The turn route now hands `runTurn` the published actions, so a plan may name one,
  and `add-to-form` checks it.

```bash
EVAL_MODEL=ollama OLLAMA_HOST=http://<host>:11434 pnpm nx run platform-chat-app:evals-live
```

`evals-live` runs only `evals.test.ts` against a live model (`createModel`, provider `ollama`, the real
`MODEL_TIMEOUT_MS`), with the cache off. It is never in `affected` or CI. Besides the per-case reports it writes a
candidate `recordings.ts` of the cases that passed to the same reports folder; the owner reviews it and copies it
into `tests/functional/evals/` by hand. Recordings are never hand-written.

The e2e project ([platform-chat-e2e](../e2e/README.md)) runs this build on a fresh tenant database with the real
data service and a scripted fake model (spec 012 T033). It checks `/health` with an echoed `x-request-id` and a
continued `traceparent`, `POST /traces` (202, 400, 413), that an invalid `PORT` stops the start with exit 1 and names
the setting, a turn streamed over SSE whose table and card agree on a count read through the data service, and the
`429` on a second server of its own, since a burst on the shared one would rate-limit the other tests.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the two above (request flow, one turn),
`POST /actions`, "Conversations, Refresh and row history" and "Rate limits and failure logging" above, and the
overview in that file; decisions: [ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md) (hosting behind
CloudFront and OAC), [ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (tracing and the
browser relay), [ADR 0041](../../../../docs/adr/0041-mcp-tools-through-an-agent-host.md) (MCP tools through an agent
host), [ADR 0067](../../../../docs/adr/0067-append-only-user-data-tables.md) (append-only turn records),
[ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (chat in the VPC, Bedrock
and X-Ray endpoints, secrets by name),
[ADR 0069](../../../../docs/adr/0069-action-driven-forms-and-turn-events.md) (action-driven Forms and turn events),
[ADR 0070](../../../../docs/adr/0070-unit-of-work-orchestrator.md) (the unit of work's orchestrator),
[ADR 0074](../../../../docs/adr/0074-chat-catalog-registry-and-message-descriptors.md) (catalog registry and message
descriptors). Each item below names its row and that row's section in that file.

- Implemented:
  - Node HTTP service with health check and typed config: Built. Diagram: "How it fits together" above
    (`readConfig`, `GET /health`). Row: "Node HTTP service with health check and typed config" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Built).
  - A server span per request, continued from and echoed as `traceparent`: Built. Diagram: "How it fits together"
    above (`inSpan`). Row: "Manual OpenTelemetry spans (HTTP server, SQL, model)" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (Built).
  - Browser spans relayed to X-Ray through the same origin, rate-limited (token bucket): Built. Diagram: "How it fits
    together" above (`POST /traces`). Rows: "Browser spans relayed through the same-origin chat service
    (`POST /traces`)" in [7. Observability](../../../../docs/competencies.md#7-observability) and "Rate limiting (token
    bucket on the trace relay)" in [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (both
    Built).
  - Ready for Lambda behind the web adapter (`run.sh`, placeholder settings): Built (spec 013 Phase 4). Row: "Deploy
    the chat API on Lambda and the migration job to one AWS demo environment" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd) (Built).
  - Deployed on Lambda behind CloudFront, traces seen in Transaction Search: Built; in T030 (2026-11-13) the smoke
    test's trace `46421fc5f6b1b31cfaecd86d57861f2c` showed `GET /health` and the relayed browser span in `aws/spans`
    and in the function's log lines. Row: the same "Deploy the chat API on Lambda" row (Built).
  - Password-file settings, a password-free `DATABASE_URL`, and the model provider choice (spec 012 Phase 2, T011).
    Diagram: "How it fits together" above (`readConfig`). Row: "Secrets injected as files, never committed" in
    [8. Security](../../../../docs/competencies.md#8-security) (Built).
  - Chat API with SSE streaming: `POST /turns` with progress events, a heartbeat, and one answer or error event sent
    after the turn commits (spec 012 Phase 3, #216). Diagram: "One turn" above. Row: "Chat API with SSE streaming" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (12-1).
  - Agent host with MCP tools over deterministic operations; model decides, deterministic operations run through MCP
    tools: the two-phase agent loop over `platform-data-mcp-app`'s read-only tools, the answer built and checked as
    A2UI messages from tool results only (spec 012 Phase 3, #216). Diagram: "One turn" above. Rows: "Agent host with
    MCP tools over deterministic operations" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (12-1) and
    "Model decides, deterministic operations run through MCP tools" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Signed internal context: every MCP request signed for the turn's user and trace (spec 012 Phase 3, #216).
    Diagram: "One turn" above (the signed MCP client). Row: "Signed internal context; prompt-injection threat model"
    in [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - Generated replies versioned under the audit standard: each turn, model attempt, tool call and shown result
    written in one transaction under the turn's trace (spec 012 Phase 3, #216). Diagram: "One turn" above
    (`recordTurn`). Row: "Generated replies versioned under the audit standard" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Interactive `Form` and `POST /actions` with live component sync: fields from the dataset's writable column
    metadata, the write on the user path in one transaction with its change row, and the turn's reads replayed over
    MCP (spec 012 Phase 4, #217). Diagram: `POST /actions` above. Rows: "A2UI messages rendered in chat, streamed over
    SSE" in [2. Frontend](../../../../docs/competencies.md#2-frontend) (12-1) and "Generic metadata-driven Form" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - Conversation history: the conversation routes with the stale rule, `Refresh` by replaying a turn's tool calls
    (no model call, no chat row, a log line with its trace id), soft delete with its change row, and an expense's
    edit history on the read-only `fin_rdr_lgn` pool (spec 012 Phase 5, #218, on the spec branch). Diagram:
    "Conversations, Refresh and row history" above. Row: "Conversation history: reopen a conversation from its URL"
    in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Rate limiting for the chat routes: `rateLimited` on each `POST` route, a bucket per route per acting owner, sized
    by settings (spec 012 Phase 6, #219, on the spec branch). Diagram: "Rate limits and failure logging" above. Row:
    "Rate limiting for the chat routes" in [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api)
    (Built).
  - Failed data commands logged with the request's trace, never values: one set of trace ids per request and
    `failureFields` in every catch (spec 012 Phase 6, #219, on the spec branch). Diagram: "Rate limits and failure
    logging" above. Row: "Failed data commands logged with the request's trace, never values" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Built).
  - Prompt-injection red-team suite, the chat side: a compromised model against the real routes (spec 012 Phase 6,
    #219, on the spec branch). Diagram: "One turn" above (the model it stands in for). Row: "Small AI eval set and
    prompt-injection red-team suite" in [10. Testing](../../../../docs/competencies.md#10-testing) (Built).
  - AI eval set: versioned cases replaying `qwen3.6:27b` recordings through the real route on every functional run,
    checked against the stored trail, with `evals-live` for a live model (spec 012 T032, Phase 7 #221, on the spec
    branch); since #222 seven cases, with a `Form` case (`add-to-form`). Diagram: "One turn" above (the path each case
    runs). Row: "Small AI eval set and prompt-injection red-team suite" in
    [10. Testing](../../../../docs/competencies.md#10-testing) (Built).
  - Amazon Bedrock as a second model provider: `MODEL_PROVIDER=bedrock` builds `platform-shared-bedrock`'s client
    with thinking off, and each provider requires only its own settings (spec 012 T029, T030, Phase 7 #221, on the
    spec branch). Diagram: "One turn" above (the model client). Row: "Amazon Bedrock as a second model provider behind
    ModelClient" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - Traces from browser to chat API to model, MCP and SQL, checked per hop: the chat hop's
    `trace-correlation.test.ts`, the MCP requests carrying the trace signed and plain (spec 012 T031, Phase 7 #221, on
    the spec branch). Diagram: "One turn" above. Row: "OpenTelemetry traces from browser to chat API to model and
    SQL" in [7. Observability](../../../../docs/competencies.md#7-observability) (12-1).
  - Domain metadata handed in at one composition point: `cli.ts` is the only module that names `fin`; the routes,
    the agent loop and the surface builder take the datasets, published actions and readers as parameters (spec 012
    Phase 4a, #222). Diagram: "How it fits together" above (`chatRoutes`). Row: "Domain metadata handed in at one
    composition point" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (Built).
  - Chat catalog registry on the service side: one builder per catalog entry, found by what the entry shows, and the
    plan prompt's component lines from the entries' descriptions (#222). Diagram: "One turn" above (`buildSurface`).
    Row: "Chat catalog registry" in [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - Published actions: a plan may name only an action the datasets publish, and `POST /actions` runs only one; a
    system-create action never (#222). Diagram: `POST /actions` above. Row: "Published actions" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - `POST /actions` on the unit of work: a submit's action and its turn event in one transaction on the
    `chat_fin_orc_lgn` login, each under its own domain's writer group; a cancel on the chat writer's login; `409` for
    a second event; the fin writer login dropped (#222 T041, T043). Diagram: `POST /actions` above. Rows: "Atomic
    writes across domains, each under its own domain's writer group (unit of work)" and "Turn events: an append-only
    record of what the user did with each Form" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Refusals as message descriptors: `fieldErrors` carries the shared check's descriptor, naming the rule, never the
    value (#222). Diagram: `POST /actions` above (`fieldErrors`). Row: "User-facing text as message descriptors" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - Shape-only tool replies: the model reads each result's shape, never a row value, and `TOOLS_PROMPT` says so, with
    an eval check on re-queries (#222). Diagram: "One turn" above (the MCP reply). Row: "Shape-only tool
    replies" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Unit tests of the agnostic modules on generated data (#222). Row: "Generated test data from a contract's own
    schema" in [10. Testing](../../../../docs/competencies.md#10-testing) (Built).
  - E2e checks of the built service: [platform-chat-e2e](../e2e/README.md) streams a turn over SSE from this build
    through the real data service (MCP) and a fresh tenant database, and gets the `429` from a server of its own
    (spec 012 T033, Phase 8 #246). Diagram: "How the stack is built" in
    [apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built). Rows: "Chat API with
    SSE streaming" (12-1) and "Rate limiting for the chat routes" (Built) in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api).
- Planned:
  - Real settings on Lambda, in the VPC, with secrets from SSM by name and SigV4 to the data service: built and
    unit-tested in `tools-infra` (spec 012 T032a), not deployed; 12-1: deploys after the spec merges. Diagrams: "How it
    fits together" above (`materializeSsmFiles`, `sigv4Fetch`), tools-infra's
    [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc), and the architecture overview in
    `docs/competencies.md`. Row: "Chat in the VPC with Bedrock and X-Ray interface endpoints" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd) (12-1).
  - One turn's trace seen in CloudWatch Transaction Search: 12-1, after that deploy. Row: "OpenTelemetry traces from
    browser to chat API to model and SQL" in [7. Observability](../../../../docs/competencies.md#7-observability)
    (12-1).
  - Bedrock on the deployed service: the grant is off until the spend cap (#164) and login (#93) land, and the
    owner's Bedrock model access waits on AWS account verification. Rows: "Amazon Bedrock as a second model provider
    behind ModelClient" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) and "Model cost cap for the
    public demo" in [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost) (both 12-1).
  - One shared copy of the data tool table for the service and the eval: Later, #241 (its item 5; Phase 7 Q8). Row:
    "Agnostic layers outside the Form path" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (Later).
  - formatjs and locales for the descriptors' text: Later, #239. Row: "Internationalization" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Later).
  - A sent Form's amounts shown in the surface currency: Later, #243. Row: "Generic metadata-driven Form" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built; #243 is a follow-up).
  - Nx's unit-test inputs miss `tests/support/`, which the unit tests import: Later, #244 (Batch H). Row: "Task
    caching (Nx)" in [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost) (Built; #244 is
    a follow-up).
  - Login as a predefined demo user, so turns run as that user instead of the local one: 12-1, #93. Row: "Login as a
    predefined demo user (Amazon Cognito)" in [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - Idempotency keys on the write routes, and the OpenAPI document generated from the zod schemas: Later, #115 (a
    stretch). Row: "Idempotency keys, OpenAPI from zod" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Later).
  - Request lifecycle (shared request states, and cancellation by the user or a timeout carried through every layer):
    Later, #96. Row: "Request lifecycle" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Later).
  - Regenerate a reply in place from a reviewer's note (cut from spec 012, FR-042; asking again is a new turn): Later,
    #249. Row: "Regenerate a reply from a reviewer's note" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Later).

## Terms

- **Token bucket, `traceparent`, span, span kind, semantic conventions, SigV4:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Function URL:** see "Lambda Function URL" in the glossary.
- **Lambda Web Adapter (LWA):** see the glossary; it runs an ordinary HTTP server as a Lambda function.
- **Signed internal context, group role, login, SSM Parameter Store, ADR, orchestrator, unit of work:** see the
  glossary.
- **Password file:** a file holding one login's password, which the service reads instead of a password in a setting.
- **MCP (Model Context Protocol):** the standard way a model calls tools; `platform-data-mcp-app` serves the data
  tools.
- **SSE (server-sent events):** the server streams a reply in pieces over one response.
- **Streamable HTTP, tool call, heartbeat, presentation plan, A2UI, catalog, surface, JSON Pointer:** see the
  glossary.
- **Agent loop:** the model and the tools taking turns until the model has what it needs; here in two phases (tools,
  then the presentation plan).
- **JSON Schema:** a JSON description of the shape a value must have; the model is asked to reply in it.
- **Fingerprint:** the SHA-256 of a result's rows, so a later read can tell whether they changed.
- **Action, replay, live sync, tenant login, user path:** see the glossary.
- **Composition point, published action, action rule, turn event, form state, catalog registry, message descriptor,
  shape-only reply, generated fixture:** see the glossary.
- **Builder registry:** the service's lookup from each catalog entry to the function that builds its component.
- **Live component:** a component whose state the user changes, here a `Form`; history shows it only after an action,
  read-only.
- **`23505`:** PostgreSQL's code for a broken unique key.
- **Stale (answer), Refresh, soft delete, change table and change event, read-only pool, RLS:** see the glossary.
- **Rate-limit key, failure fields, red-team suite, compromised model, indirect prompt injection:** see the glossary.
- **Snapshot:** the rows a result held when the turn was answered, saved with their time (`asOf`).
- **Amazon Bedrock, Converse API, inference profile, adaptive thinking, structured output, credential chain:** see the
  glossary.
- **VPC, interface VPC endpoint, OAC (Origin Access Control), SecureString, cold start, Transaction Search, X-Ray:**
  see the glossary.
- **Eval set:** a fixed, versioned list of prompts with what a correct turn must do, run on every change.
- **Trajectory:** the path a turn took: which model steps, which tool calls with which arguments, in what order.
- **Recording (recorded fixture):** a real model's replies to one eval case, saved so a test can replay them without
  the model.
- **Seed rows:** the expenses a test writes before it runs, so expected figures come from known data.
- **`x-amz-content-sha256`:** the header carrying the hex SHA-256 of a request body; AWS checks it when the request is
  signed.
- **Security group:** an AWS firewall attached to a resource, naming which sources may connect on which ports.
- **Egress subnet:** a VPC subnet whose resources can reach out (here over IPv6) but cannot be reached from outside.
- **CDK context flag:** a value passed to `cdk synth` or `cdk deploy` (`-c name=value`) that the stack code reads.
- **E2e (end-to-end) test:** a test that runs the built service as a process and calls it from outside, as a caller
  does.
- **Scripted fake model:** `tools-test-e2e`'s `fake-ollama`, a stand-in model server that answers from a replies file.
- **OpenTelemetry (OTel), tenant, Nx, smoke test:** see the glossary.
