# Feature Specification: Agent chat on MCP

**Feature Branch**: `012-agent-chat-mcp`

**Created**: 2026-11-13

**Status**: Draft

**Spec Issue**: `#91` (Phase 0: `#203`; Milestone: `Capstone v1` / `012 Agent chat on MCP`)

**Input**: Spec 012 (`#91` and its three comments, `#115` Capstone v1 definition of done, `specs/011-agent-chat-app/research.md` R14–R22, ADRs 0041 and 0042): "A2UI chat front end rendering validated messages streamed over SSE; MCP data tools generated from schema metadata; Amazon Bedrock as a second model provider (Ollama stays local); browser OpenTelemetry and `gen_ai` spans; Web Vitals through OTel; replies versioned under the audit standard; regenerate from a reviewer's note (first to cut); signed internal context; rate limiting; prompt-injection threat model with a small red-team suite; a small eval set; failed-data-command logging with active trace ID; and spec 011 carry-overs (`T014`, `T017`, `T018`, `T026`, `T028`, chat e2e `DATABASE_URL`)."

> **Requirement numbering:** `FR-001` to `FR-037` keep their numbers so existing code comments and ADRs remain valid (`FR-026`, `FR-028` to `FR-031`, and `FR-034` to `FR-037` were delivered by spec 011 and are marked accordingly). Spec 012's additional requirements begin at `FR-038`.

## Clarifications

### Session 2026-11-13

- Q: When a past turn is refreshed or reopened, should the chat interface show only the latest data or let the user switch between versions in the UI? (FR-027) → A: On reopen, `GET /conversations/:id` renders the saved snapshot (`turn_results`) with a `stale` flag and a `Refresh` button to re-fetch live data (logged with `trace_id`, without writing new `chat` turn/result rows), plus allow the user to inspect an expense record's edit history and metadata directly from the table (by selecting one row, whose details show in a panel beside the table, under it when narrow). *(Note: `FR-042` reviewer-note regeneration was cut in Round 1 triage.)*
- Q: Should Spec 012's rate limiting include only per-process request rate limits on chat endpoints, or also a daily/monthly model cost or token cap in `platform-chat-app`? (FR-038) → A: Route-level per-process rate limiting only in Spec 012 (`429 rate_limit_exceeded` on chat endpoints); global model cost cap stays with `#164` (demo hardening).
- Q: What level of detail should the live SSE progress indicator display in the chat interface while a turn is running? (FR-002, FR-017) → A: Friendly, high-level phase statuses only (thinking, querying data, validating view); raw tool names, arguments, and internal validation errors stay in server logs and `agent_steps`.
- Q: Should a turn record in `chat.turns` be written once when the turn reaches its final status (`answered`, `refused`, `failed`, `timed_out`, `aborted`), or inserted at start as `pending` and updated in place when it finishes? (FR-027) → A: Insert `chat.turns` once at terminal status (`answered`, `refused`, `failed`, `timed_out`, `aborted`); keep `chat` tables insert-only in v1 except conversation soft delete (`deleted_at`).

## Terms *(mandatory)*

- **A2UI (Agent-to-UI):** a published protocol in which an agent replies with structured interface components from a fixed catalog instead of plain prose.
- **Agent host:** the backend service (`platform-chat-app`) that holds conversations, offers read-only tools to the model, runs tool calls, validates the presentation plan, and streams A2UI messages.
- **Change record:** an append-only audit row recording who changed a record, when, what changed (before/after), and the trace ID of the request.
- **Client mode:** a table mode where the browser fetches the bounded result set up front and sorts, filters, and pages locally.
- **Eval set (evaluation set):** a small, versioned suite of representative prompts and expected tool-use/answer behaviors used to catch regressions in model trajectories and answer quality.
- **`gen_ai` spans:** OpenTelemetry tracing spans carrying standard generative-AI attributes (operation, provider, model) without leaking prompt or reply text.
- **Keyset cursor:** an opaque token representing the position of the last returned row so subsequent pages can be fetched deterministically without offset drift.
- **MCP (Model Context Protocol):** the standard protocol through which an agent host discovers and calls tools hosted by an external tool server (`platform-data-mcp-app`).
- **Presentation plan:** the structured JSON plan the model produces after its tool calls finish, naming a title, optional section title, and ordered catalog components bound to real tool result IDs.
- **Prompt injection (indirect):** untrusted text stored in user or domain records (such as expense descriptions) that attempts to hijack model instructions when returned in tool results.
- **Red-team suite:** an automated security test suite probing injection, data exfiltration, and unauthorized tool use.
- **Signed internal context:** an integrity-protected header/token (such as HMAC-signed acting user and `traceparent`) sent by the agent host to the MCP server so internal callers cannot spoof user identity.
- **SSE (Server-Sent Events):** a one-way HTTP stream used to push turn progress (tool calls, validation) and validated A2UI messages to the browser as they are produced.
- **Web Vitals:** standard browser user-experience metrics (such as LCP, INP, CLS) collected in the browser and exported via OpenTelemetry.
- **Registry fixture:** an e2e project's own `fixtures/registry.json`, the registry its test run releases to the test CDN.
- **Stand-in server:** a local server that answers as the real service would, such as `fake-ollama` for Ollama, or a `node:http2` (Node's HTTP/2 module) server for Bedrock in unit tests.
- More terms: [docs/glossary.md](../../docs/glossary.md).

## User Scenarios & Testing *(mandatory)*

The user tracks and asks questions about their data through the chat micro-frontend at `/capstone/chat`. Until Cognito login lands (`#122`), the acting owner comes from the request context/configuration (`OWNER_ID`, `T028`) ready for Cognito to replace only the identity source.

### User Story 1 - Ask about data and see validated A2UI components streamed over SSE (Priority: P1)

The user opens the chat app in the host, types a question such as "show my expenses from last month", and sees live progress indicators (such as tool discovery/execution and plan validation) streamed over Server-Sent Events (SSE), followed by validated A2UI components (`DataTable` in client mode, `Card`) backed by real database records fetched through read-only MCP data tools.

**Why this priority**: This is the core product loop: natural-language question in, real-time progress and metadata-driven UI out, with every figure grounded in deterministic tool results rather than model-invented numbers.

**Independent Test**: With expenses seeded in the database and the fake model returning a sequence of MCP tool calls followed by a valid presentation plan, submitting a prompt streams progress events and renders a `DataTable` and `Card` whose rows, columns, and totals match the database records.

**Acceptance Scenarios**:

1. **Given** expenses exist for last month, **When** the user asks to see last month's expenses, **Then** the browser receives streamed progress events and then validated A2UI messages rendering a `DataTable` (with metadata-driven columns, sorting, filtering, and paging in client mode) and a `Card` matching the database count and total.
2. **Given** the user has submitted a prompt, **When** the agent is still running tool calls or building the presentation plan, **Then** the UI shows live progress without blocking on a single long HTTP response, and duplicate submission of the same prompt is prevented until the turn finishes.
3. **Given** a query returns zero matching rows, **When** the answer renders, **Then** the `DataTable` shows a clear empty state explaining nothing matched, rather than a blank table.
4. **Given** a dataset has columns defined in schema metadata, **When** a `DataTable` renders its results, **Then** column labels, display kinds, sortability, and filter operators come from the generic tool result metadata without per-dataset UI code.

---

### User Story 2 - Act on the answer: interactive forms and live component sync (Priority: P2)

The user asks to add a record (such as an expense) and receives an action-driven `Form` alongside a `DataTable` and `Card` on the live answer stream. Submitting the form runs the validated write action on the agent host's user path (never exposed as an MCP tool to the model), records a user-owned `submitted` snapshot in `chat.turn_events`, and updates the table and summary card in the same answer without a new prompt; cancelling records a `cancelled` event in `chat.turn_events`. Interactive `Form` components are never persisted in `chat.turns.messages`, so reopened history shows each Form the user acted on as a view-only `Form` at its place in the answer: `submitted` with its values, or `cancelled`.

**Why this priority**: Interactive components that share surface state and keep writes strictly on the authenticated user path prove safe, end-to-end agency without giving the model write access.

**Independent Test**: With the fake model returning a presentation plan containing a `Form` naming an action, `DataTable`, and `Card`, filling and submitting the form saves the expense in the database, records an append-only `expense_changes` row and a `chat.turn_events` `submitted` snapshot with the request's `traceId`, and updates the table and card on the same surface; reloading the conversation shows only the view-only submitted outcome.

**Acceptance Scenarios**:

1. **Given** the user asks to add an expense, **When** the answer arrives, **Then** a generic `Form` renders fields and validation rules derived from the action's metadata (`DatasetMetadata.actions` referencing `ColumnMetadata` by `key`) with default `"Submit"` and `"Cancel"` controls.
2. **Given** a valid filled form, **When** the user submits it, **Then** the host dispatches the named action via the action registry, validates the input against the schema and action rules (`T018`), saves the expense on the user path, writes `fin.expense_changes` in that transaction, records a `submitted` snapshot in `chat.turn_events`, and returns `updateDataModel` messages that update the Form to view-only and refresh the surface's `DataTable` and `Card`.
3. **Given** invalid form input (such as a negative amount, missing date, or future date), **When** the user submits it, **Then** nothing is saved, no `turn_events` row is written, and field-level errors are shown on the form.
4. **Given** a server-side failure while saving, **When** the user submits, **Then** the form preserves the user's entered values, displays a safe try-again error message inside the form (not in chat history), and logs the failed data command with the active `traceId` (error code and constraint name only, never values).
5. **Given** an active form, **When** the user clicks Cancel (confirming if any field has entered data), **Then** a `cancelled` event is recorded in `chat.turn_events` and the form transitions to a view-only `"Cancelled"` state.

---

### User Story 3 - Conversation history, audit-versioned replies, and `Refresh` (Priority: P3)

A side panel lists the user's conversations most recent first, titled from the first valid presentation plan (or the prompt when the first turn fails/is refused). Opening a conversation loads its stored turns and snapshots (`conversations`, `conversation_changes`, `turns`, `agent_steps`, `tool_calls`, `turn_results` in the `chat` domain schema), marks outdated snapshots via `stale`, and lets the user `Refresh` live data without calling the model.

**Why this priority**: Persistent, audit-versioned conversation and agent-trajectory history makes every answer reproducible, inspectable under Level 1 of the audit standard, and safe across reloads.

**Independent Test**: Create a conversation with a turn, add an expense in another turn or conversation, reload the page, reopen the first conversation, verify `stale: true` and the outdated text indicator, click `Refresh` (no model call, logged with `trace_id`), and verify `conversation_changes`, `turns`, `agent_steps`, `tool_calls`, and `turn_results` rows exist.

**Acceptance Scenarios**:

1. **Given** a user has past conversations, **When** they open `/capstone/chat`, **Then** conversations appear most recent first, the URL identifies the open conversation for reload/back/forward navigation, and the user can start a new chat or delete a conversation after confirmation (soft delete recorded in `conversation_changes`).
2. **Given** underlying expense data changed after a past turn was answered, **When** the user opens that conversation, **Then** `GET /conversations/:id` returns the saved snapshot with `stale: true` and `asOf`, and the UI displays the saved snapshot marked outdated in text (not by color alone) with a `Refresh` button.
3. **Given** an outdated turn, **When** the user activates `Refresh`, **Then** the host replays the stored query via the MCP server without calling the model, updates the displayed data and `asOf` timestamp in the UI, clears the outdated mark, and logs the refresh with `trace_id` (without writing new `chat` turn/result rows).
4. **Given** a turn ends as `failed`, `timed_out`, or `aborted`, **When** rendered, **Then** the UI displays a generic error message with a **Resend** button (which submits a new turn) while `turns.trace_id` links to the full trace and server logs.

---

### User Story 4 - Untrusted model output, prompt-injection defense, rate limiting, and resilient errors (Priority: P4)

The agent loop treats all model output and stored free-text data as untrusted: it separates tool execution from presentation planning (two-phase loop), retries an invalid presentation plan at most once, enforces rate limits on chat endpoints, signs internal context between host and MCP server, resists indirect prompt injection, and logs every failed data command with its active `traceId`.

**Why this priority**: Model output and user-entered text are untrusted inputs (Constitution Principle V); security boundaries, rate limits, and clean failure handling must hold before exposing the app publicly.

**Independent Test**: Run the unit/functional/red-team tests covering: malformed presentation plans (1 retry, then safe error), unknown components/result IDs, indirect prompt injection embedded in expense descriptions, unsigned/tampered internal context headers rejected by `platform-data-mcp-app`, rate-limit `429` responses on chat routes, and `withDataContext` / `fin-data` error logging with active `traceId`.

**Acceptance Scenarios**:

1. **Given** a model returns an invalid presentation plan once and a valid one on retry, **When** processed, **Then** only the valid A2UI messages are streamed to the user and both attempts are recorded in `agent_steps`.
2. **Given** both presentation-plan attempts fail validation, the model times out, or the model provider is unreachable, **When** the turn completes, **Then** no partial/invalid components render, an in-place error message appears, and the host/other turns stay usable.
3. **Given** an expense description contains an indirect prompt-injection payload (e.g., instructing the model to exfiltrate data or call write/delete operations), **When** queried via MCP and summarized, **Then** the red-team suite verifies no unauthorized tool call or data leak occurs and only read-only catalog-backed output is produced.
4. **Given** a request arrives at `platform-data-mcp-app` without a valid signed internal context (missing/invalid signature or expired timestamp), **When** `tools/list` or `tools/call` is invoked, **Then** the MCP server rejects the request (`401`/`403`) and executes no database query.
5. **Given** a client exceeds the configured per-process rate limit on chat routes (`POST /turns`, `POST /actions`, `POST /turns/:id/refresh`, `POST /traces`), **When** additional requests arrive, **Then** the service returns `429 rate_limit_exceeded` before invoking the model or database.
6. **Given** a data command rejects with `DatabaseQueryError`, `NotFoundError`, `QueryRefusedError`, or `RequestContextError`, **When** the calling service handles the error, **Then** it logs the failure while the request's logging context is still active so the `traceId` is present, logging only error code and constraint name (never values).

---

### User Story 5 - Dual model providers (Amazon Bedrock and Ollama), full-stack observability, and AI evals (Priority: P5)

The agent host selects its model provider by configuration behind the shared `ModelClient` interface—using local Ollama for development and Amazon Bedrock (`Converse` / tool-calling API) for the hosted AWS demo—while emitting browser-to-database OpenTelemetry traces (`gen_ai` spans, Web Vitals, MCP spans, SQL spans) and running a small versioned eval set against recorded trajectories.

**Why this priority**: Showcases cloud-native AI deployment on AWS (Bedrock + X-Ray/CloudWatch) alongside local reproducibility (Ollama) and measurable model-quality regression checks.

**Independent Test**: Run `ModelClient` unit/contract tests against both the Ollama adapter and the Bedrock adapter (against a local `node:http2` server standing in for Bedrock in unit tests, not a stubbed transport), verify browser Web Vitals and `gen_ai` spans carry matching `traceparent` / `traceId` into `platform-chat-app` and `platform-data-mcp-app`, and run the eval harness against recorded fixtures/trajectories.

**Acceptance Scenarios**:

1. **Given** provider configuration selects `bedrock`, **When** `platform-chat-app` runs the two-phase agent loop, **Then** it invokes Amazon Bedrock behind `ModelClient` (with tool calling in phase 1 and structured presentation plan in phase 2) and emits `gen_ai` client spans without prompt or reply text.
2. **Given** provider configuration selects `ollama`, **When** `platform-chat-app` runs locally, **Then** it invokes the local Ollama model behind the same `ModelClient` interface.
3. **Given** a user opens `/capstone/chat` and submits a prompt, **When** the turn completes, **Then** the browser records Web Vitals and user-interaction spans, relays them via `POST /traces`, and propagates `traceparent` through `platform-chat-app` → `platform-data-mcp-app` → PostgreSQL queries.
4. **Given** the versioned AI eval set, **When** the eval runner executes against the agent loop, **Then** it checks tool selection, parameter accuracy, presentation-plan validity, and trajectory step bounds against expected baselines.

---

### User Story 6 - Local development, e2e testing, and spec 011 carry-overs (Priority: P5)

Developers and CI run `chat-e2e` and `platform-chat-e2e` with a fresh Testcontainers/local PostgreSQL database and fake model (no GPU or Bedrock credentials required), using secrets-as-files configuration (`*_PASSWORD_FILE`, ADR 0043) instead of inline passwords in `DATABASE_URL`.

**Why this priority**: Keeps local and CI verification fast, deterministic, and compliant with repo secret-handling rules while closing all spec 011 carry-over items.

**Independent Test**: Run `pnpm nx run chat-e2e:e2e` and `pnpm nx run platform-chat-e2e:e2e` twice consecutively with no manual cleanup; both pass using `*_PASSWORD_FILE` secrets and `e2e-deploy` registry `config` (`T014`).

**Acceptance Scenarios**:

1. **Given** the e2e registry fixture's `chat` entry includes a `config` object (`T014`), **When** `e2e-deploy` releases it to the test CDN, **Then** the entry keeps `config` and `host-app` passes it in `MountProps` to `chat-app`.
2. **Given** `platform-chat-app`, `platform-data-mcp-app`, and `chat-e2e` start up (`T026`), **When** database connections are configured, **Then** each service reads one base URL plus `*_PASSWORD_FILE` per database role login, with no password embedded in `DATABASE_URL` or logged.
3. **Given** Ollama is running locally with the configured model, **When** the developer triggers the opt-in real-model e2e check, **Then** sample prompts produce valid catalog components whose figures match the database.

---

### Edge Cases

- Empty or whitespace-only prompt: blocked on submit and refused before any model call.
- Prompt exceeding `PROMPT_MAX_LENGTH` (default 2000): blocked in the browser UI before submit with a friendly message (logging length without prompt text/PII); if bypassed, rejected immediately by `platform-chat-app` with HTTP `400 invalid_prompt` before opening SSE, logged with length and `traceId` (no PII), and not persisted as a `chat.turns` row.
- Model requests more rows than `TABLE_ROW_LIMIT` (default 200): `query_dataset` and client-mode `DataTable` are capped at `TABLE_ROW_LIMIT`, `totalRows` reports total matches, and server-side paging/virtualization for larger datasets remains deferred to `#97`.
- `AGENT_MAX_STEPS` (default 6) reached while model keeps requesting tools: loop terminates tool phase and transitions to Phase 2 presentation-plan synthesis (or fallback error if no tool data was gathered) without infinite looping.
- Combined `MODEL_TIMEOUT_MS` expires mid-stream or during retry: active model/MCP requests abort via `AbortSignal`, SSE emits a timeout error event, and `turns.status` is recorded as `timed_out`.
- SSE stream disconnects mid-turn: server aborts in-flight model/MCP calls cleanly; if the turn already committed before disconnect, it stays `answered`, otherwise it records `aborted` (or `timed_out` on Lambda if disconnect isn't propagated until the next `: ping` write). (An unhandled process crash before handler completion leaves flushed server/OTel logs without a DB turn row.)
- Conversation address identifies a deleted, non-existent, or another owner's conversation: returns not found without revealing existence of another owner's data.
- Form action references a non-existent turn or another owner's conversation: refused (`404 not_found`) and nothing is saved.

## Requirements *(mandatory)*

### Functional Requirements

**Chat app and page (browser)**

- **FR-001**: The chat app MUST be a micro-frontend registered in the host at `/capstone/chat`, consisting of `chat-app` (lifecycle wrapper) and `chat-page` (the screen), reading `config.apiUrl` from `MountProps`.
- **FR-002**: The page MUST let the user type a prompt and submit it, stream friendly high-level turn progress statuses (such as thinking, querying data, validating view—without exposing raw tool names, arguments, or internal errors) over SSE, and prevent a second submission while a turn is pending.
- **FR-003**: The page MUST show the open conversation's prompts and answers in order.
- **FR-004**: The page MUST render A2UI messages only through the catalog (`Column`, `Card`, `DataTable`, `Form` mapped to `design-system` components); any unknown component type or property MUST fail validation and never render.
- **FR-005**: Components in one answer MUST share that answer's surface data model so a change from one (such as saving a `Form`) updates sibling components (`DataTable`, `Card`) without a new prompt.
- **FR-006**: User actions (action-named `Form` submissions and `cancel` events) MUST be sent to `platform-chat-app` as A2UI actions (`POST /actions`), and their result MUST update the surface data model (transitioning the Form to view-only `submitted`/`cancelled` and refreshing sibling components) or display field-level / retry errors inside the form without writing to chat history.
- **FR-007**: The page MUST list the owner's conversations most recent first, titled from the first valid presentation plan (or the prompt on failure/refusal), and MUST let the user start a new chat, open a conversation, and delete one after confirmation.
- **FR-007a**: Every answer MUST show its `asOf` timestamp. When reopening a conversation (`GET /conversations/:id`), answers render their saved snapshot (`turn_results`) alongside an explicit `stale` flag; when `stale` is true, the turn MUST indicate this in text (not color alone) and offer a `Refresh` button to re-query live data through MCP without calling the model (logging the refresh with `trace_id` without writing new `chat` turn/result rows). Users MUST also be able to inspect an expense row's edit history and metadata directly from `DataTable` (by selecting one row, whose details show in a panel beside the table, under it when narrow, calling `GET /datasets/:historySource/rows/:ref/history`), with `ref` guaranteed on expense rows in `RowsResult` and history inspection hidden/disabled on `summary` tables.
- **FR-008**: The open conversation MUST be identified in the browser URL (within host-assigned routes) so reload, back, and forward navigation keep it open.
- **FR-009**: Every user-facing error (invalid answer, timeout, agent unavailable, rate limited, save failed, conversation not found) MUST appear in place of the affected answer/component/conversation without technical detail and without affecting the host or other answers.
- **FR-010**: The page and every catalog component MUST pass the repository's accessibility checks (`jsx-a11y` lint and automated axe checks) and be usable by keyboard alone.

**Agent host (`platform-chat-app`) and MCP data server (`platform-data-mcp-app`)**

- **FR-011**: `platform-chat-app` MUST serve conversation management (`GET /conversations`, `GET /conversations/:id`, `DELETE /conversations/:id`), SSE turn streaming (`POST /turns`), live turn refresh (`POST /turns/:id/refresh`), A2UI actions (`POST /actions`), row history (`GET /datasets/:historySource/rows/:ref/history`, `404` for a dataset with no history, a malformed `ref`, another owner's row, or an unknown one), health (`GET /health`), and browser trace relay (`POST /traces`).
- **FR-012**: `platform-chat-app` MUST act as the agent host running a two-phase loop: phase 1 offers read-only MCP tools without an output format until the model stops calling tools or reaches `AGENT_MAX_STEPS`; phase 2 makes one call with the presentation-plan JSON schema (`format`) and no tools (any provider-internal structured-output mapping inside `platform-shared-bedrock` MUST never expose a data tool or bypass Phase 2 schema validation), validates the plan against catalog `accepts` rules and turn `resultId`s, and builds A2UI messages generically from the plan and tool results. Each turn sends the model only its own prompt, never the conversation's earlier turns.
- **FR-013**: `platform-data-mcp-app` MUST expose stateless Streamable HTTP MCP read-only tools generated from domain schema metadata (`describe_datasets`, `query_dataset`, `aggregate_dataset`) backed by `platform-shared-fin-data` and a read-only database login (`default_transaction_read_only = on`). Write tools MUST NOT be offered to the model; user writes (`addExpense`) run only on `platform-chat-app`'s authenticated user path with a writer login.
- **FR-014**: The presentation plan MUST be validated against the catalog and tool results before building or streaming A2UI messages. An invalid plan MUST be retried once with the validation errors; a second failure produces an error turn. Every model attempt and validation outcome MUST be recorded in `agent_steps`.
- **FR-015**: User action input (`POST /actions`) MUST be dispatched by action name through an action registry, validated on the server using schema-derived metadata and action-level rules (`T018`, `ADR 0069`, removing `addExpenseValues`) before saving, and MUST be refused (`404 not_found`) unless the target turn belongs to one of the acting owner's active conversations. On commit (or `cancel`), `platform-chat-app` records a user-owned `chat.turn_events` row.
- **FR-016**: Every data query, conversation read/write, and MCP tool call MUST be scoped to the acting owner from the request context (`T028`, defaulting to `OWNER_ID` until Cognito login `#122` replaces the source). `platform-chat-app` MUST pass owner and `traceparent` to `platform-data-mcp-app` inside a signed internal context (such as an HMAC-signed header/token), and `platform-data-mcp-app` MUST reject requests with missing, invalid, or expired signatures.
- **FR-017**: `POST /turns` MUST stream friendly high-level progress events, periodic SSE keepalive comments (`: ping\n\n` every ~15 s to prevent gateway/CloudFront idle timeouts), and the final validated A2UI messages over SSE (`text/event-stream`) using `A2UI_VERSION` (`v0.9.1`), ensuring no raw tool arguments, internal validation details, or invalid/unvalidated A2UI messages are ever sent to the browser.
- **FR-018**: A turn's model calls MUST share a configurable deadline (`MODEL_TIMEOUT_MS`), aborting in-flight requests and recording `timed_out` when exceeded.
- **FR-019**: Prompts longer than `PROMPT_MAX_LENGTH` MUST be blocked in the browser UI before submit (logging length without PII) and, if bypassed, rejected immediately by `platform-chat-app` with HTTP `400 invalid_prompt` before opening SSE (logging length + `traceId` without PII, without persisting a `chat.turns` row). `query_dataset` results MUST be capped at `TABLE_ROW_LIMIT`.
- **FR-020**: Every request MUST be logged with its W3C `traceId` (`x-request-id` and `traceparent` echoed on responses) through `platform-shared-logging`, and every service calling `withDataContext` or `fin-data` commands MUST catch and log `DatabaseQueryError`, `NotFoundError`, `QueryRefusedError`, or `RequestContextError` while the request's logging context is still active (error name, error code, and constraint name only, never the error message, values, or passwords).
- **FR-021**: The browser MUST reach `platform-chat-app` on the host's same origin under `/api/chat` (via local CDN in dev/e2e and CloudFront in AWS) with no CORS headers on the service.

**Contracts & shared UI**

- **FR-022**: Shared A2UI schemas, catalog `accepts` rules, generic tool-result envelopes, `ActionMetadata` on `DatasetMetadata`, presentation-plan schemas, and HTTP/SSE API contracts MUST live in runtime-agnostic contracts libraries (`runtime-agnostic-chat-contracts`, `runtime-agnostic-shared-data-contracts`) used by both browser and Node projects. Catalog `Form` fields and `DataTable` columns MUST derive from schema metadata (`T017`), with field value sets (`values`) carried per field rather than expense-specific bindings.
- **FR-023**: `runtime-agnostic-chat-contracts` MUST follow A2UI `v0.9.1` and document unsupported protocol features in its README. `design-system` `Table` MUST remain presentational (`onSortChange`, `onFilterChange`, `onPageChange`) driven by a `chat-page` data container in client mode (ADR 0042).

**Model access (`ollama-lib` and Bedrock adapter)**

- **FR-024**: Model providers MUST be isolated behind the shared `ModelClient` interface in `runtime-agnostic-shared-model-contracts` (`scope:shared type:contracts runtime:agnostic`), implemented by `ollama-lib` for local Ollama and `platform-shared-bedrock` for Amazon Bedrock, supporting multi-turn `tool` messages, `tools` definitions, `format` JSON Schema, and `AbortSignal`, while holding no prompt, catalog, or A2UI logic.
- **FR-025**: The active model provider (`ollama`, `bedrock`, or `fake` for deterministic tests: the Ollama adapter pointed at a stand-in server, `tools-test-e2e`'s `fake-ollama`, and recorded as its own provider) MUST be selected by configuration.

**Data, audit, and spec 011 foundations**

- **FR-026**: *(Spec 011 foundation, extended for `chat`)* Domain tables for `iam`, `fin`, and `chat` (`conversations`, `turns`, `agent_steps`, `tool_calls`, `turn_results`, `turn_events`) MUST be defined as schema-as-code modules and applied by `platform-db-migrate-app` using `platform-shared-postgres`'s `migrate()`.
- **FR-027**: Conversations and turns MUST be stored in the `chat` schema with full Level 1 auditability: `conversations` (owner, title, title source, soft delete) with `conversation_changes` recording `created` and `soft_deleted` in the same transaction; `turns` (inserted once when the turn reaches a terminal status `answered | refused | failed | timed_out | aborted`, with prompt, reason, section title, non-Form messages only, and `trace_id`, rendering a generic error + **Resend** button on failure); `agent_steps` (append-only model attempts, messages, raw reply, tool calls, validation outcome/errors, duration); `tool_calls` (append-only tool name, arguments, outcome, duration, error, `result_id`); `turn_results` (append-only initial `answer` snapshots, SHA-256 fingerprint, `as_of`); and `turn_events` (append-only user-owned `submitted` snapshots and `cancelled` events, `ADR 0069`). All `chat` tables except `conversations` (soft delete) are insert-only and therefore have no `*_changes` tables. `Refresh` writes no `chat` rows; `POST /actions` submit runs the domain write (`fin_wrtr_grp`) and `turn_events` insert (`chat_wrtr_grp`) in one transaction via the `chat_fin_orc_grp` / `<tnt>_chat_fin_orc_lgn` unit-of-work orchestrator (`ADR 0070`, rolling back both on error and never returning `200` without `turn_events`), while `cancel` writes `turn_events` directly on `chat_wrtr_grp` (`<tnt>_chat_wrtr_lgn`).
- **FR-027a**: Every expense change on the user path MUST write an append-only `fin.expense_changes` row in the same transaction carrying `trace_id` and `span_id`; failed writes MUST roll back and leave no change record.
- **FR-028**: *(Spec 011 foundation)* Migrations run solely through `platform-db-migrate-app` against a target tenant database URL; running services hold no DDL privileges.
- **FR-029**: *(Spec 011 foundation)* Concurrent `migrate()` runs serialize via `platform-shared-postgres` migration locking.
- **FR-030**: *(Spec 011 foundation)* Local Docker database setup, migration, and seeding are documented via `platform-db-migrate-app`.
- **FR-031**: *(Spec 011 foundation)* Platform app build outputs run standalone with `node` and no runtime `pg-native` dependency.

**Tests, security, observability, and evals**

- **FR-032**: `chat-e2e` and `platform-chat-e2e` MUST test the full browser-to-MCP-to-database flow through the deployed host/test CDN using a fresh database per run, the fake model, `e2e-deploy` registry `config` (`T014`), and the secrets-as-files convention (`*_PASSWORD_FILE`, ADR 0043) with no embedded password in `DATABASE_URL`.
- **FR-033**: An opt-in real-model e2e check MUST run against local Ollama (`MODEL_PROVIDER=ollama`) and verify catalog conformance and database-grounded values without running in default CI verification.
- **FR-034**: *(Spec 011 foundation, extended)* Unit and functional tests MUST cover tool execution, presentation-plan validation and retry, SSE streaming, signed internal context verification, rate limiting, failed-data-command logging, `ModelClient` adapters (Ollama and Bedrock), `chat` audit trails, and owner isolation using `tools-test-isolated`.
- **FR-035**: *(Spec 011 foundation)* Any new test capability (such as fake tool-call model responses in `fake-ollama` or `e2e-deploy` registry `config`) MUST live in `tools/*` and be consumed through its interface.
- **FR-036**: *(Spec 011 foundation, extended)* Every new or touched project MUST maintain a current README with Mermaid diagrams, `## Competencies`, and `## Terms`, plus `docs/competencies.md` and `docs/glossary.md` updates.
- **FR-037**: *(Spec 011 foundation, extended)* ADRs `0041` and `0042` move from `Proposed` to `Accepted`, and new ADRs MUST record Spec 012's architectural decisions (SSE streaming, Bedrock adapter, signed internal context, prompt-injection controls, evals, browser OTel/Web Vitals, `ADR 0069` action-driven forms/turn events, `ADR 0070` unit-of-work orchestrator).
- **FR-038**: **Rate limiting on chat routes**: `platform-chat-app` MUST enforce per-process token-bucket rate limiting (returning `429 rate_limit_exceeded` before SSE headers) on chat endpoints (`POST /turns`, `POST /actions`, `POST /turns/:id/refresh`) in addition to `POST /traces`. Global daily/monthly model cost caps and distributed/WAF limits remain with demo hardening (`#164`).
- **FR-039**: **Prompt-injection threat model & red-team suite**: Spec 012 MUST document a threat model covering indirect prompt injection via stored text (e.g., expense descriptions returned by MCP tools), exfiltration attempts, and unauthorized tool invocation, backed by an automated red-team test suite in CI.
- **FR-040**: **Versioned AI eval set & trajectory check**: Spec 012 MUST include a small, versioned eval set and automated trajectory runner validating tool selection, arguments, step count, and presentation-plan quality against `agent_steps` / `tool_calls`.
- **FR-041**: **Browser OpenTelemetry, `gen_ai` spans, & Web Vitals**: `chat-page` / `host-app` MUST emit browser OpenTelemetry spans (including Web Vitals and user-turn interactions) relayed through `POST /traces` with `traceparent` propagated to `platform-chat-app` and `platform-data-mcp-app`, and `ModelClient` implementations MUST emit `gen_ai` client spans without prompt or reply text.

### Key Entities

- **Owner (`iam.users`)**: The acting user whose data is queried or modified, passed from request context (`T028`) and signed internal context to MCP.
- **Dataset & Schema Metadata (`fin.*`)**: Domain tables (`categories`, `expenses`, `expense_changes`) whose Drizzle metadata drives MCP tool schemas, `Form` fields, and `DataTable` columns.
- **Conversation (`chat.conversations`)**: A user's chat thread with `owner_user_id`, `title`, `title_source` (`agent | prompt`), and soft-delete audit columns, paired with `chat.conversation_changes` (`created`, `soft_deleted`).
- **Turn (`chat.turns`)**: One prompt in a conversation with `status` (`answered | refused | failed | timed_out | aborted`), `reason`, `section_title`, and `trace_id`.
- **Agent Step (`chat.agent_steps`)**: Append-only AI-interaction audit record of each model call in a turn (step number, provider/model, messages, nullable raw reply, tool calls requested, nullable validation outcome/errors, duration, `trace_id`).
- **Tool Call (`chat.tool_calls`)**: Append-only AI-interaction audit record of each MCP tool invocation (step, tool name, arguments, outcome, duration, error, `result_id`, `trace_id`).
- **Turn Result (`chat.turn_results`)**: Append-only initial answer snapshot of a `ToolResult` envelope (`result_id`, JSON payload, SHA-256 fingerprint, `as_of`, `reason: 'answer'`, `trace_id`).
- **Turn Event (`chat.turn_events`)**: Append-only user-owned action outcome (`submitted` snapshot or `cancelled`) on a turn component (`UNIQUE (turn_id, component_id)`, `ADR 0069`).
- **Presentation Plan**: Model's structured output (`outcome: 'answered' | 'refused'`) binding catalog components (`DataTable`, `Card`, `Form`) to `result_id`s or `action`s, validated before rendering.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For all representative expense prompts (list filtered expenses, category summary, add expense), the rendered `DataTable`, `Card`, and `Form` display values that match the PostgreSQL database 100% with zero model-fabricated numbers.
- **SC-002**: With the fake model, the first SSE progress event arrives within 0.5 seconds of prompt submission and the complete validated A2UI surface renders within 2 seconds.
- **SC-003**: Submitting a valid `Form` updates sibling `DataTable` and `Card` components in the same answer within 1 second without calling the model.
- **SC-004**: Reloading or restarting `platform-chat-app` and `platform-data-mcp-app` preserves 100% of conversations, `conversation_changes`, turns, initial `turn_results`, and `agent_steps` / `tool_calls` trajectories.
- **SC-005**: 100% of invalid presentation-plan, timeout, rate-limit, and unavailable-provider cases render an in-place error without rendering unvalidated components or altering stored data.
- **SC-006**: 100% of cross-owner access attempts and unsigned/tampered internal-context MCP calls are rejected in automated functional and security tests.
- **SC-007**: 100% of structural red-team cases (hostile tool calls, poisoned data, invalid plans) are blocked by server/schema controls in CI, and the versioned eval set passes trajectory and plan checks against recorded fixtures (and opt-in live Ollama).
- **SC-008**: A single end-to-end turn produces a connected distributed trace in observability tests (and AWS X-Ray/CloudWatch) linking browser turn spans (with page-level Web Vitals linked via correlation attributes) → `platform-chat-app` → `gen_ai` model span → `platform-data-mcp-app` → PostgreSQL SQL spans, with matching `traceId` on all logs and failed data command records.
- **SC-009**: `chat-e2e` and `platform-chat-e2e` pass 2 consecutive runs with no manual cleanup using `*_PASSWORD_FILE` secrets and fake model, and `pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e --skip-nx-cache` passes with zero lint warnings and zero type errors.

## Assumptions

- **Single currency & pre-login owner**: Expenses use one currency (`USD` default via `CURRENCY`), and acting user identity comes from `OWNER_ID` / request context until Cognito login (`#122`) replaces the identity resolver without changing domain schemas.
- **Pre-live migrations**: While the demo database is pre-live, `chat` schema migrations can be generated and installed cleanly via `platform-db-migrate-app`.
- **Bedrock in AWS, Ollama locally**: Production/demo in AWS (`us-east-1`) uses Amazon Bedrock; local development and opt-in real-model e2e use Ollama (`qwen3.6:27b` or configured model); CI and default e2e use the fake model.
- **Client-mode row cap**: `DataTable` in Spec 012 operates in client mode up to a bounded row limit (`TABLE_ROW_LIMIT`); larger datasets requiring server-side paging/virtualization are deferred to `#97`.

## Out of Scope

- **Stretch items (`#115` / `#91`, only if all Must items complete early)**: Idempotency keys on `POST /turns` and `addExpense`, OpenAPI generation from zod contracts, and `updated` change kinds for `turns.status` / `conversations.title` renames.
- **Deferred / Later specs**: Cognito login UI and demo hardening (`#93`, `#122`), Content Security Policy (`#115` stretch), server-mode table paging and virtualization (`#97`), RAG / `pgvector` retrieval (`#113`), permissions and sharing (`#94`), Storybook stories (`#11`), multi-currency conversion, and full production multi-tenant rollout (`#92`).
