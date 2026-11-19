# Research: Agent chat on MCP (Spec 012)

**Branch**: `012-agent-chat-mcp` | **Date**: 2026-11-13 | **Spec**: [spec.md](./spec.md)

This document consolidates Spec 011's carry-over research (`R14`–`R22` in [specs/011-agent-chat-app/research.md](../011-agent-chat-app/research.md)) with Spec 012's new decisions, dependency synopses, and security/observability design.

## Terms

- **Converse API**: Amazon Bedrock's unified runtime API (`ConverseCommand`) supporting tool calling (`toolConfig`), system prompts, and structured JSON/tool-constrained outputs across Bedrock models.
- **HMAC-SHA256**: Hash-based Message Authentication Code using SHA-256, used to sign internal context headers between `platform-chat-app` and `platform-data-mcp-app`.
- **Token bucket**: A rate-limiting algorithm that refills tokens at a fixed rate up to a burst capacity and rejects requests (`429`) when empty.
- **Web Vitals**: Core browser UX metrics (LCP, INP, CLS, FCP, TTFB) captured in the browser and exported via OpenTelemetry.
- **Key rotation**: replacing a key without downtime, while the old one is still accepted for a while (`ADR 0068`).
- **Registry fixture**: an e2e project's own `fixtures/registry.json`, the registry its test run releases to the test CDN.
- **Thinking (Claude), attribute allowlist (browser spans), failure fields**: see "Adaptive thinking", "Attribute allowlist (browser spans)", and "Failure fields" in [docs/glossary.md](../../docs/glossary.md).
- More terms: [docs/glossary.md](../../docs/glossary.md).

---

## R1. ModelClient interface, `ollama-lib` extension, and Amazon Bedrock adapter (Dependency Synopsis)

- **Decision**: Extract the existing provider-neutral `ModelClient`, `ChatMessage`, `ChatRequest`, and four `Model*Error` classes from `libs/ollama/src/{client,errors}.ts` into a new `scope:shared type:contracts runtime:agnostic` library at `libs/runtime-agnostic/shared/model-contracts` (`runtime-agnostic-shared-model-contracts`, matching `runtime-agnostic-shared-data-contracts` precedent), extended with `tools`, `toolCalls`, and `role: 'tool'`. Both `ollama-lib` and `platform-shared-bedrock` (`scope:shared`) and `platform-chat-app` (`scope:chat`) import it without violating Nx boundaries or pulling A2UI into adapters (Constitution Principle V).
  - *Rejected alternatives*: (1) Re-tagging `runtime-agnostic-chat-contracts` to `scope:shared` (would violate `AGENTS.md` §1 path-to-scope rule and expose A2UI/HTTP schemas to adapters); (2) keeping `ModelClient` in `ollama-lib` and importing from `bedrock` (couples Bedrock to Ollama SDK); (3) placing the port inside `scope:chat` (forces provider-specific mapping in `platform-chat-app`).
- **What & Why**:
  - `ollama-lib` (`0.6.4`) already implements `ModelClient.chat()` with `gen_ai` client spans (`platform-shared-tracing`). It grows to implement the extended `ModelClient` from `runtime-agnostic-shared-model-contracts` (`tools?: ToolDefinition[]`, `toolCalls?: ToolCall[]`, `role: 'tool'`).
  - A new adapter library `libs/platform/shared/bedrock` (`platform-shared-bedrock`, `scope:shared type:adapters runtime:node`) implements the same `ModelClient` interface using `@aws-sdk/client-bedrock-runtime` (`ConverseCommand`) and `BEDROCK_MODEL_ID`.
  - Phase 1 of the agent loop sends `tools` with no `format`; Phase 2 builds a fresh plain-text message list (`PLAN_PROMPT`, user prompt, `resultList` metadata, and the list of published actions (`actionList`)—no `toolUse`/`toolResult` history) and sends `format` (`outputConfig.textFormat`, verified in `T001` on `@aws-sdk/client-bedrock-runtime` `3.1166.0`) with no `tools` (`ADR 0041`). On Bedrock, `platform-chat-app` turns Claude's thinking off (`disableThinking`), since a replayed tool turn cannot carry a thinking block.
  - Both adapters emit `chat <model>` client spans via `platform-shared-tracing` with `gen_ai.operation.name: chat`, `gen_ai.provider.name` (`ollama` | `aws.bedrock`), and `gen_ai.request.model`, and **never** record prompt or reply text on spans. The Bedrock adapter also records, when the reply carries them, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, and `gen_ai.response.finish_reasons`.
- **Dependency Synopsis (`@aws-sdk/client-bedrock-runtime`)**:
  - **What**: Official AWS SDK v3 client for Amazon Bedrock Runtime (`ConverseCommand`), pinned to `3.1166.0` in `pnpm-workspace.yaml` catalog to match the existing `@aws-sdk/client-*` packages (`client-ssm`, `client-s3`, `client-lambda`, `client-budgets`, `client-cost-explorer`, `client-cloudfront`).
  - **Why**: Required for IAM-authenticated Bedrock invocation on AWS Lambda without managing raw SigV4 request signing or Bedrock model-family payload differences (Claude, Nova, Llama).
  - **How chosen**: Matches the repo's existing `@aws-sdk/client-*` v3.1166.0 family (shares `@smithy/*` dependencies, zero version split).
  - **Top 3 alternatives**:
    1. *Raw `fetch` + `@smithy/signature-v4`*: Pros: zero new `@aws-sdk/client-*` package. Cons: must hand-maintain Bedrock Converse JSON wire types, error deserialization, and retry/throttling backoff.
    2. *Bedrock `InvokeModelCommand` per model family*: Pros: direct model-specific parameters. Cons: couples app to one vendor's request/response shape (Claude vs Nova).
    3. *Vercel AI SDK (`@ai-sdk/amazon-bedrock`)*: Pros: unified provider wrapper. Cons: adds a third-party abstraction layer between us and AWS SDK/OTel spans (violates `no-added-layers`).
  - **Versus rolling our own**: Re-implementing AWS Bedrock Runtime retry, credential resolution, and Converse wire types duplicates `@aws-sdk/client-bedrock-runtime` for no benefit.

## R2. MCP server (`platform-data-mcp-app`) and signed internal context

- **Decision**: Create `apps/platform/data-mcp/{app,e2e}` (`platform-data-mcp-app`, `platform-data-mcp-e2e`) using `create-platform-app`.
  - Uses `@modelcontextprotocol/sdk` (`1.32.1`, already in `pnpm-workspace.yaml` catalog) with Streamable HTTP transport (`WebStandardStreamableHTTPServerTransport` in stateless mode, no `sessionIdGenerator`, with `enableJsonResponse: true` so each reply is one whole JSON body) over Node `node:http`.
  - Exposes three read-only tools whose Zod input schemas are generated from `finDatasets` (`platform-shared-fin-data`):
    - `describe_datasets`: returns dataset metadata (`columns` with `role`, `type`, `sortable`, `filters`, `unit`, `constraints`, `values`; and `actions` with `ActionMetadata[]` including `fieldKeys` and programmatic `rules`).
    - `query_dataset`: validates `DatasetQuery` against metadata, runs `listDataset` inside `withDataContext` using the **read-only** PostgreSQL pool (`default_transaction_read_only = on`). Model-facing `reply.content` returns shape/counts only (`resultId`, `kind`, `dataset`, `columns`, `rowCount`, `totalRows`, `asOf`—no raw row values or PII), while `structuredContent` carries the full `ToolResult` for `platform-chat-app` to render.
    - `aggregate_dataset`: validates `SummaryQuery` against metadata, runs `summarizeDataset` inside `withDataContext` using the read-only pool (same shape/counts-only `reply.content` and full `structuredContent`).
  - **Signed internal context & MCP client**: `platform-chat-app` uses `@modelcontextprotocol/sdk`'s `StreamableHTTPClientTransport` with a custom `fetch` wrapper that signs `{ userId, traceparent, ts, nonce, method, path, bodyHash }` per HTTP request using HMAC-SHA256 (`INTERNAL_CONTEXT_SECRET_FILE`, ADR 0043) and sends it in `x-capstone-context` + `x-capstone-sig`. `platform-data-mcp-app` verifies the HMAC signature in constant time (`crypto.timingSafeEqual`), verifies `method`/`path`/`bodyHash`, rejects timestamps older than 60 seconds, checks/rejects replayed `nonce`s in a bounded cache (with AWS Function URL also protected by `AWS_IAM` auth in `T032a`, and SigV4 signing and SSM cold-start secret fetch in `T032b`), and returns `405` on `GET`/`DELETE` `/mcp`. The secret has two slots, `current` and `previous`, and data-mcp accepts both; rotation is four steps (`ADR 0068` item 5): put the new key into `previous`, update data-mcp's configuration, swap the slots, then update chat's.
- **Alternatives considered**:
  - *Plain `x-owner-id` header*: Rejected (`#91` comment 1) — any caller reaching the MCP port could spoof another user's identity.
  - *Full JWT/JWKS per internal hop*: Unnecessary weight for service-to-service calls inside one deployment unit; HMAC-SHA256 with a two-slot key rotation (`ADR 0068` item 5) is simple, fast, and testable with zero external key server.

## R3. SSE streaming for `POST /turns` and friendly progress events

- **Decision**: `POST /turns` returns `Content-Type: text/event-stream; charset=utf-8` (`Cache-Control: no-cache`, `Connection: keep-alive`).
  - **Events emitted** (defined as Zod schemas in `runtime-agnostic-chat-contracts`):
    - `event: progress` — `{ phase: 'thinking' | 'querying_data' | 'validating_view' }` (friendly high-level statuses only, per Q3 clarification; never raw tool names, SQL, or validation internals).
    - `event: answer` — `{ conversation: ConversationSummary, turn: TurnView }` containing the complete validated `A2uiServerMessage[]` once Phase 2 passes validation.
    - `event: error` — `{ conversation: ConversationSummary, turn: TurnView }` when the turn ends as `failed`, `timed_out`, `refused`, or `aborted` (still recorded in `chat.turns` in PostgreSQL).
  - **Gateway/Lambda compatibility**: Lambda Function URL uses `RESPONSE_STREAM` (`spec 013` `ADR 0062`), local CDN proxies `/api/chat/*` without buffering, and `POST /turns` emits SSE heartbeat comments (`: ping\n\n`) every ~15 s while a turn is running so CloudFront's default 30 s idle timeout does not drop long model calls.
  - **Client disconnect**: Listening to `req.on('close')` aborts the `AbortController` passed to `ModelClient` and MCP calls, recording `turns.status = 'aborted'` if not already committed (if disconnect isn't propagated immediately on Lambda streaming, write failure on the next `: ping` aborts or falls back to `timed_out`).

## R4. Client-mode `DataTable`, `Refresh`, and record edit history UI

- **Decision**:
  - `design-system` `Table` remains presentational (`ADR 0042`), adding optional single-row selection with a details panel beside the table, under it when the two don't fit side by side (`selectedRowId` / `onRowSelect` / `renderRowDetails`), so `chat-page` can display a record's metadata and edit history (`recordHistory` from `platform-shared-fin-data`, surfaced via `GET /datasets/:historySource/rows/:ref/history` on `platform-chat-app`). `RowsResult` guarantees `ref` on expense rows, and row history inspection is disabled/hidden on `summary` tables.
  - `GET /conversations/:id` returns the saved snapshot (`turn_results`) with its `asOf` timestamp and an explicit `stale` boolean, true when a dataset one of the turn's results read changed after that result's `as_of` (per dataset, one owner-scoped read of its change rows since the oldest snapshot, `changesSince`; no replay); when `stale` is true, the UI displays an outdated text indicator and a `Refresh` button (`POST /turns/:id/refresh`) that replays the stored MCP query without calling the model, updates the UI, and logs with `trace_id` (without writing new `chat` turn/result rows).
  - `DataTable` operates in client mode up to `TABLE_ROW_LIMIT` (default `200`, sorting/filtering/paging locally in browser memory); server-mode paging and virtualization remain deferred to `#97`.

## R5. Browser OpenTelemetry & Web Vitals (Dependency Synopsis)

- **Decision**: Capture Core Web Vitals (`CLS`, `INP`, `LCP`, `FCP`, `TTFB`) as page-level telemetry with correlation attributes (rather than child spans of `chat.turn.submit`) and browser user-turn spans (`chat.turn.submit`, `chat.action.submit`) in `chat-page` / `host-app`, attach `traceparent` to outgoing `/api/chat/*` requests, and relay finished spans to Spec 013's `POST /traces`.
- **Dependency Synopsis (`web-vitals`)**:
  - **What**: Google's `web-vitals` (~2 KB gzipped, Apache-2.0) or native `PerformanceObserver`?
  - **Why**: Computing INP (Interaction to Next Paint) and CLS (Cumulative Layout Shift) accurately across browser edge cases (session windows, hidden tabs, bfcache) via raw `PerformanceObserver` is error-prone. `web-vitals` (`6.2.3`) is the standard reference library.
  - **Top 3 alternatives**:
    1. *Hand-rolled `PerformanceObserver`*: Pros: zero dependency. Cons: misses bfcache, visibility-change clipping, and INP interaction-id grouping.
    2. *Full `@opentelemetry/sdk-trace-web` + `@opentelemetry/instrumentation-fetch`*: Pros: auto-instruments fetch. Cons: heavy bundle (~40 KB+) for a micro-frontend when `chat-page` only needs lightweight W3C `traceparent` generation + JSON span export matching `POST /traces`.
    3. *Lighthouse CI only*: Pros: already in `host-e2e`. Cons: lab data only, no field Web Vitals in X-Ray (`docs/competencies.md` row 213).
  - **Versus rolling our own**: Lightweight W3C `traceparent` + span builder (in `web-shared-telemetry`, with the attribute allowlist `BROWSER_SPAN_ATTRIBUTES` in `runtime-agnostic-shared-telemetry-contracts`) is trivial and avoids `@opentelemetry/sdk-trace-web` bundle weight, while `web-vitals` handles the browser metric math accurately.

## R6. Rate limiting, prompt-injection threat model, red-team suite, & AI eval set

- **Rate limiting (`FR-038`)**: Reuse `platform-chat-app`'s existing `api/rate-limit.ts` token bucket for `POST /turns`, `POST /actions`, `POST /turns/:id/refresh`, and `POST /traces` (returning `429 { error: 'rate_limit_exceeded' }`), leaving global model cost caps to `#164` (Q2 clarification).
- **Prompt-injection threat model & red-team suite (`FR-039`)**:
  - Untrusted surfaces: user prompt + stored database text (`expenses.description`) returned in MCP tool results.
  - Controls: (1) `platform-data-mcp-app` has no write tools and uses `default_transaction_read_only = on`; (2) `OWNER_ID` / acting user is never a model tool argument (comes from signed internal context); (3) Phase 1 offers tools without `format`, Phase 2 offers `format` without tools; (4) `catalogComponents` Zod validation rejects any component/property outside the catalog; (5) SSE emits only high-level phase statuses (no raw tool args or internal errors).
  - Red-team suite: automated Vitest functional suite testing injection payloads in prompts and seeded expense descriptions (attempted writes, cross-owner reads, SQL injection strings, arbitrary URLs/scripts in A2UI payloads).
- **Versioned AI eval set (`FR-040`)**: Small versioned JSON/TS dataset of representative prompts + expected tool trajectories (`describe_datasets` / `query_dataset` / `aggregate_dataset`), parameter constraints, max steps, and presentation-plan validity, evaluated against recorded `agent_steps` and `tool_calls` (with fake/replay and opt-in live model modes).

## R7. Spec 011 carry-overs & failed-data-command logging

- **`T014`**: an entry's optional `config` lives in the e2e project's registry fixture (`fixtures/registry.json`, which `e2e.deploy.json` names), and `e2e-deploy` (`tools/test/e2e`) releases it to the test CDN as it is.
- **`T017`**: `Form` fields and `DataTable` columns derive dynamically from `finDatasets` metadata (`runtime-agnostic-shared-data-contracts`).
- **`T018` (`ADR 0069`)**: Remove legacy `addExpenseValues` from `runtime-agnostic-chat-contracts`; `POST /actions` dispatches via an action registry keyed by `action.name`, validating against schema-derived constraints and action-level rules (`notAfterToday` in the owner's `TIME_ZONE`).
- **`T026` & `chat-e2e` `DATABASE_URL`**: `platform-chat-app` and `platform-data-mcp-app` use one base `DATABASE_URL` (no password) + `*_PASSWORD_FILE` per role login (`CHAT_APP_PASSWORD_FILE`, `FIN_READER_PASSWORD_FILE`, `CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE` replacing direct `FIN_WRITER_PASSWORD_FILE` on `platform-chat-app` per `ADR 0070`; secret files follow `<tnt>/<base>_lgn`), matching `ADR 0043` / `ADR 0057`. `chat-e2e` and `platform-chat-e2e` switch from inline password URLs to `*_PASSWORD_FILE`.
- **`T028`**: `ownerFromSetting` / request context extraction ready for Cognito `#122`.
- **Failed-data-command logging (`#91` 2026-11-04 comment)**: `platform-chat-app` and `platform-data-mcp-app` catch `DatabaseQueryError`, `NotFoundError`, `QueryRefusedError`, and `RequestContextError` inside the service's active `withRequestContext` / `inSpan` scope and log `{ errorName, errorCode, constraintName, traceId }` (`failureFields`), never the error message, row values, or passwords.
