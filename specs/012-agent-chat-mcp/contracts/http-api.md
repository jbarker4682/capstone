# Contract: `platform-chat-app` HTTP & SSE API

JSON and Server-Sent Events (`text/event-stream`) over HTTP; request, response, and SSE event payloads are defined as Zod schemas in `runtime-agnostic-chat-contracts` and validated on both sides. Every response echoes `x-request-id` and `traceparent`. Every POST the page sends carries `x-amz-content-sha256` (the body's SHA-256, which CloudFront's origin access control needs to sign a POST to the Function URL) and, when a browser span is open, its `traceparent`. The browser reaches these paths on the host's same origin under `/api/chat` with no CORS (`FR-021`). All data is scoped to the acting owner (`T028`).

## Terms

- **SSE, A2UI, MCP, surface (A2UI), change table, unit of work, orchestrator, replay, RLS (row-level security), SigV4, token bucket, rate-limit key, attribute allowlist (browser spans), OAC (origin access control), tenant login:** see [docs/glossary.md](../../../docs/glossary.md).
- **`x-amz-content-sha256`:** the header holding a request body's SHA-256 hash, which a SigV4 signature covers.
- **Unique violation:** an insert that breaks a unique key (PostgreSQL error code `23505`).
- **CORS (cross-origin resource sharing):** the browser rules for calls to another origin; same-origin calls need none.
- **Zod:** the schema library the bodies are defined in.
- **Message descriptor:** user-facing text as data: a message key (`id`) and optional `values` the page formats in the user's language (`#239`, `ADR 0074`).
- **`historySource`:** a `DataTable`'s opaque id for a dataset whose rows keep a change history ([a2ui-catalog.md](./a2ui-catalog.md)); the page hands it back unread.
- **Composition point:** `apps/platform/chat/app/src/cli.ts`, the one chat-service module that names a domain; it hands the routes the datasets, their published actions and the domain's readers.

## Endpoints

| Method and path | Body | Success | Errors |
|---|---|---|---|
| `GET /health` | | `200 { status: "ok" }` | |
| `POST /traces` | `{ spans: [...] }` (`tracePayload`, Spec 013) | `202 { status: "accepted", relayed }` (drops every attribute outside `BROWSER_SPAN_ATTRIBUTES` and marks each span `capstone.source: browser-untrusted`) | `400 invalid_trace_payload`, `413 payload_too_large`, `429 rate_limit_exceeded` |
| `GET /conversations` | | `200 { conversations: ConversationSummary[] }`, most recent first (excludes soft-deleted rows `deleted_at IS NOT NULL`) | |
| `GET /conversations/{id}` | | `200 { conversation: ConversationSummary, turns: TurnView[] }` (excludes soft-deleted conversations; each `TurnView` includes `stale: boolean`, `asOf` [its newest result's snapshot time, or null when the turn has no results], and view-only `turn_events` outcomes synthesized by `platform-chat-app` without active Forms) | `404 not_found` |
| `DELETE /conversations/{id}` | | `204` (soft delete + `conversation_changes`) | `404 not_found` |
| `POST /turns` | `{ conversationId?: uuid, prompt: string }` | `200 text/event-stream` (`: ping` heartbeat, `progress`, then `answer` or `error` event) | `400 invalid_prompt`, `404 not_found`, `429 rate_limit_exceeded` |
| `POST /turns/{id}/refresh` | | `200 { turn: TurnView }` (replays MCP query, cut off after 10 s, no model call, logged with `trace_id`, no DB turn/result write; returns `stale: false` with live `asOf` and synthesizes view-only `turn_events` without active Forms; `404` on soft-deleted or non-owned parent; a failed replay saves nothing and answers `500`, so the user can try again) | `404 not_found`, `429 rate_limit_exceeded`, `500 internal` |
| `POST /actions` | `{ action: A2uiAction }` (`name`, `kind: 'submit' \| 'cancel'`, `surfaceId`, `sourceComponentId`, `context`) | `200 { messages: A2uiServerMessage[] }` (on `submit`: validates `(sourceComponentId, name)` against `turns.presentation_plan` `c<index>` IDs, runs domain write + `expense_changes` under `SET LOCAL ROLE fin_wrtr_grp` and `chat.turn_events` under `SET LOCAL ROLE chat_wrtr_grp` atomically in one `chat_fin_orc_lgn` `withUnitOfWork` transaction—`409 { error: 'conflict' }` if `UNIQUE (turn_id, component_id)` already exists, `500 { error: 'internal' }` on unexpected DB error, never `200` without `turn_events`—then best-effort replays surface `tool_calls` via MCP, cut off after 10 s; a replay that fails after the commit still answers `200`, with the Form's own state message only, and logs `action replay failed`; on `cancel`: writes `chat.turn_events` on `chat_wrtr_lgn`, `409 { error: 'conflict' }` on duplicate; `404` on soft-deleted or non-owned parent; `FormView` treats `409` as already completed, not retryable) | `400 invalid_input` (with `fieldErrors` for refused values, writes nothing; see Error body), `404 not_found`, `409 conflict`, `429 rate_limit_exceeded`, `500 internal` |
| `GET /datasets/{historySource}/rows/{ref}/history` | | `200 { events: HistoryEvent[] }`, one row's change events, oldest first (row details/expand; read by the reader the composition point hands in, `recordHistory` for fin, on the reader login under row-level security) | `404 not_found` for a dataset not handed in or whose metadata has no `history`, a malformed `ref`, another owner's row, and an unknown one (an existing row always has its `created` event) |

## Error body

`{ "error": "invalid_prompt" | "invalid_input" | "not_found" | "conflict" | "rate_limit_exceeded" | "internal", "fieldErrors"?: Record<string, MessageDescriptor> }` (`errorBody`).

- `POST /traces` answers with its own codes (Spec 013): `400 { "error": "invalid_trace_payload" }` for a body that fails `tracePayload`, and `413 { "error": "payload_too_large" }`.

- `fieldErrors` holds, by field key, the refusal of each value a user entered, as a message descriptor from the shared checks: a column constraint (`contracts.data.fields.*`) or an action rule (`contracts.data.rules.*`). It names the rule, never the value. Only `POST /actions` sends it, and on a server refusal it names the first refused field; the Form checks every field before sending, with the same rules.
- A body that fails its schema (bad JSON, a missing or wrong-typed property) is a client defect, not a user's value: it gets `400 { "error": "invalid_input" }` with no `fieldErrors` (`api/body.ts` `readJson`), and `POST /turns` answers a refused `prompt` as `400 invalid_prompt`. An action that is not published, or not the one the plan component names, gets the same `400` with no `fieldErrors`.
- `409 conflict` is any unique violation in the action's unit of work: today only the turn event's `UNIQUE (turn_id, component_id)`, a second submit or cancel of the same component.

## SSE Stream (`POST /turns`)

- `event: progress` → `{ phase: 'thinking' | 'querying_data' | 'validating_view' }` (friendly statuses only, Q3).
- `event: answer` → `{ conversation: ConversationSummary, turn: TurnView }` (complete validated A2UI messages).
- `event: error` → `{ conversation: ConversationSummary, turn: TurnView }` (`status` is `'failed' | 'timed_out' | 'refused' | 'aborted'`; `conversation` required whenever a terminal turn is persisted).

## Limits & Settings

- `PROMPT_MAX_LENGTH` (default `2000`), `TABLE_ROW_LIMIT` (default `200`), `AGENT_MAX_STEPS` (default `6`), `MODEL_TIMEOUT_MS` (default `120000`), `MODEL_PROVIDER` (`'ollama' | 'bedrock' | 'fake'`, default `ollama`), `BEDROCK_MODEL_ID` (required when the provider is `bedrock`), `OLLAMA_HOST` (required when it is `ollama` or `fake`), `OLLAMA_MODEL` (default `qwen3.6:27b`), `DATA_MCP_URL`, `DATA_MCP_AUTH` (`none | aws_iam`, default `none`; `aws_iam` signs each MCP request with SigV4, and the service exits at start when `AWS_REGION` is unset), `RATE_LIMIT_BURST` (default `10`) and `RATE_LIMIT_PER_MINUTE` (default `60`) for one token bucket per limited route per acting owner, `CURRENCY` (default `USD`), `TIME_ZONE` (configured owner IANA timezone until `#122`).
- Over-long prompts (`> PROMPT_MAX_LENGTH`): blocked in the browser UI (logging length, no PII) and rejected immediately with `400 invalid_prompt` before SSE (logging length + `traceId`, no PII, no `chat.turns` row).
- Request bodies over 64 KiB return `413`.
- Database configuration (`T026`, `ADR 0070`): one `DATABASE_URL` (no password) + `CHAT_APP_PASSWORD_FILE`, `FIN_READER_PASSWORD_FILE`, `CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE` (secret files follow `<tnt>/<base>_lgn`), plus `INTERNAL_CONTEXT_SECRET_FILE`. The tenant is the database `DATABASE_URL` names (`<tnt>`), and each login is `<tnt>_<base>_lgn`, such as `demo_fin_rdr_lgn` (`tenantLoginUrl`).
