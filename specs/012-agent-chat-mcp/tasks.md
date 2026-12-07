---

description: "Task list for Spec 012: Agent chat on MCP"
---

# Tasks: Agent chat on MCP

**Input**: Design documents from `/specs/012-agent-chat-mcp/`  
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

## Terms

- **A2UI, agent host, change record, client mode, eval set, `gen_ai` spans, keyset cursor, MCP, presentation plan, prompt injection, red-team suite, signed internal context, SSE, Web Vitals**: defined in [spec.md](./spec.md) (`## Terms`) and [docs/glossary.md](../../docs/glossary.md).
- **Domain schema, RLS, `set_identity` trigger**: defined in [data-model.md](./data-model.md) (`## Terms`).
- **Published actions, composition point**: the actions the datasets publish for users, built in process by the chat service's composition point (`apps/platform/chat/app/src/cli.ts`, the one module that names a domain) from the datasets object `describe_datasets` returns ([ADR 0074](../../docs/adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md)).
- **Browser span allowlist**: the only attribute keys a browser span may carry; see "Attribute allowlist (browser spans)" in [docs/glossary.md](../../docs/glossary.md).
- **Registry fixture**: an e2e project's own `fixtures/registry.json`, the registry its test run releases to the test CDN.
- **`PLAN_ATTEMPTS`**: the plan phase's limit of model calls in one turn, one try and one retry (`apps/platform/chat/app/src/agent/run-turn.ts`).
- **Stand-in server**: a local server that answers as the real service would, such as a `node:http2` (Node's HTTP/2 module) server for Bedrock in unit tests.
- **Spend cap**: a limit on what the model calls may cost the AWS account (`#164`).

## Format: `- [ ] TXXX [P?] [Story?] Description with file path`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`[US1]`–`[US6]`), required on user-story phases only

---

## Phase 1: Setup (Shared Infrastructure & Approvals)

**Purpose**: Scaffold new projects with workspace generators and obtain required dependency/tool approvals (`AGENTS.md` §4).

- [x] T001 Obtain explicit owner approval for adding `@aws-sdk/client-bedrock-runtime` (`3.1166.0`) and `web-vitals` to `pnpm-workspace.yaml` and changing `tools/test/e2e` public interfaces (`toolCalls` in `fake-ollama`; `011-T014`'s `config` needed no change, since each e2e project's registry fixture holds it), and verify `@aws-sdk/client-bedrock-runtime` `3.1166.0` `outputConfig.textFormat` support (before `T008a`)
- [x] T002 [P] Scaffold `platform-data-mcp-app` and `platform-data-mcp-e2e` using `tools-workspace-generators:create-platform-app` at `apps/platform/data-mcp/`
- [x] T003 [P] Scaffold `platform-shared-chat-data` using `tools-workspace-generators:create-library` (`scope:shared type:adapters runtime:node`) at `libs/platform/shared/chat-data/`
- [x] T004 [P] Scaffold `platform-shared-bedrock` using `tools-workspace-generators:create-library` (`scope:shared type:adapters runtime:node`) at `libs/platform/shared/bedrock/`
- [x] T004a [P] Scaffold `runtime-agnostic-shared-model-contracts` using `tools-workspace-generators:create-library` (`scope:shared type:contracts runtime:agnostic`, zero runtime deps) at `libs/runtime-agnostic/shared/model-contracts/`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core schemas, contracts, model-client types, signed context, and password-file config required before user stories.

**⚠️ CRITICAL**: No user story implementation begins until this phase is complete.

- [x] T005 Define `chat` domain schema (`conversations` with `title`, `title_source` `'agent' | 'prompt'`, soft-delete; `conversation_changes` with `kind` `'created' | 'soft_deleted'`, `before`, `after`, `trace_id`, `span_id`; insert-once `turns` with terminal `status` `'answered' | 'refused' | 'failed' | 'timed_out' | 'aborted'`, `reason`, `section_title`, `presentation_plan`, `messages`, `trace_id`; append-only `agent_steps` with nullable `raw_reply`/`validation_outcome`, `tool_calls`, `turn_results` with `reason: 'answer'`, all carrying `trace_id` and `span_id`), `ENABLE` + `FORCE RLS` (`USING` and `WITH CHECK` for `chat_app`; `SELECT` for `audit_reader`), `set_identity`, and `chatDomain` in `libs/platform/shared/chat-data/src/schema/`
- [x] T006 Generate initial `chat` migrations and ERD via `schema-sync` and implement `chat` repository operations (including mismatched-owner `WITH CHECK` RLS tests) plus `auditChat` in `libs/platform/shared/chat-data/src/index.ts` (depends on T005)
- [x] T007 [P] Register `chatDomain` in dependency order (`iam`, `fin`, `chat`) in `apps/platform/db-migrate/app/src/commands.ts` and wire `auditChat` into `apps/platform/audit/app/src/` with functional tests covering `--trace`, `--conversation`, and `--user` selectors
- [x] T008a [P] Extract provider-neutral `ModelClient`, `ChatMessage`, `ChatRequest`, `ChatResponse`, `ToolDefinition`, `ToolCall`, and `Model*Error` from `libs/ollama/src/{client,errors}.ts` into `libs/runtime-agnostic/shared/model-contracts/src/{model-client,model-errors}.ts` (extended with `tools`, `toolCalls`, `role: 'tool'`) (depends on T001, T004a)
- [x] T008 [P] Update `libs/runtime-agnostic/chat/contracts/src/`: add `PresentationPlan` (`outcome: 'answered' | 'refused'`, `title` 1–80 chars, optional `sectionTitle`, `components` 1–4 on `'answered'`, `refusalReason` on `'refused'`), catalog `accepts` rules (`ADR 0042`; updated to action-named `Form` in `T039`), metadata-driven `DataTable`/`Form` contracts (`011-T017`), SSE event schemas (`progress` with `phase` `'thinking' | 'querying_data' | 'validating_view'`, `answer`, `error` requiring `conversation` when persisted), `429 rate_limit_exceeded` error body, `stale` flag on `TurnView`, and remove legacy `addExpenseValues` (`011-T018`)
- [x] T009 [P] Extend `libs/ollama/src/` to implement `ModelClient` and `Model*Error` imported from `runtime-agnostic-shared-model-contracts` (`tools`, `toolCalls`, `role: 'tool'` messages, `format`) with unit tests while keeping `ollama` SDK types internal and `gen_ai` client spans free of prompt/reply text (depends on T008a)
- [x] T010 [P] Implement HMAC-SHA256 internal context signing and verification (`x-capstone-context` with `{ userId, traceparent, ts, nonce, method, path, bodyHash }`, `x-capstone-sig`, 60,000 ms replay window, bounded `nonce` replay cache, `crypto.timingSafeEqual`) in `libs/platform/shared/iam-data/src/internal-context.ts` (exported from `src/index.ts`) using `INTERNAL_CONTEXT_SECRET_FILE`
- [x] T011 Update `apps/platform/chat/app/src/config.ts` and `model.ts` (`MODEL_PROVIDER` `'ollama' | 'fake'`, extending to `'bedrock'` in `T030`) to use one password-free `DATABASE_URL` plus `CHAT_APP_PASSWORD_FILE`, `FIN_READER_PASSWORD_FILE`, `CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE` (`T045`, `ADR 0070`; `011-T026`), `INTERNAL_CONTEXT_SECRET_FILE`, `DATA_MCP_URL`, `BEDROCK_MODEL_ID`, `AGENT_MAX_STEPS` (default `6`), `MODEL_TIMEOUT_MS` (default `120000`), `PROMPT_MAX_LENGTH` (default `2000`), `TABLE_ROW_LIMIT` (default `200`), `CURRENCY` (default `USD`), `TIME_ZONE` (configured owner timezone until `#122`), and `OWNER_ID` (`011-T028`), with config unit tests in `apps/platform/chat/app/src/tests/config.unit.ts`

**Checkpoint**: Foundation ready — user story phases can now proceed.

---

## Phase 3: User Story 1 - Ask about data and see validated A2UI components streamed over SSE (Priority: P1) 🎯 MVP

**Goal**: Deliver the end-to-end question → MCP read-only data → two-phase model loop → SSE stream → metadata-driven `DataTable` (client mode) and `Card` flow.

**Independent Test**: Seed expenses, configure `fake-ollama` with tool-call + `PresentationPlan` replies, submit a prompt in `/capstone/chat`, and verify live SSE progress events and database-accurate `DataTable`/`Card` rendering.

- [x] T012 [P] [US1] Implement `platform-data-mcp-app` (`POST /mcp` stateless Streamable HTTP, `405` on `GET`/`DELETE` `/mcp`, `GET /health`, `FIN_READER_PASSWORD_FILE` `readOnly: true` pool, `describe_datasets`, `query_dataset` capped at `TABLE_ROW_LIMIT` default `200` with guaranteed `ref` on expense rows, `aggregate_dataset`, HMAC context + `nonce` verification, `traceparent` extraction/spans) in `apps/platform/data-mcp/app/src/` (depends on T010)
- [x] T013 [P] [US1] Put each app's `config` in its e2e project's registry fixture (`fixtures/registry.json`, which `e2e.deploy.json` names and `e2e-deploy` releases as it is; `011-T014`) and add `toolCalls` reply fixtures in `fake-ollama` inside `tools/test/e2e/src/` (depends on T001)
- [x] T014 [US1] Implement the MCP client (`StreamableHTTPClientTransport` + per-request HMAC signing `fetch` wrapper + `traceparent` + `AbortSignal`), the two-phase agent loop (Phase 1: MCP tools with no `format` up to `AGENT_MAX_STEPS` default `6` with no-data fallback; Phase 2: `PresentationPlan` `format` with no tools, 1-retry validation + `agent_steps` logging, generic A2UI `v0.9.1` builder), single-tx persistence protocol (`conversations` + `conversation_changes` + `turns` + child rows committed before SSE `answer`/`error`), empty/whitespace & `PROMPT_MAX_LENGTH` (`400 invalid_prompt` before SSE, no-PII log), `MODEL_TIMEOUT_MS` (default `120000`), SSE disconnect + `: ping\n\n` heartbeat every ~15 s, and `POST /turns` in `apps/platform/chat/app/src/` (depends on T008, T008a, T009, T010, T011, T012)
- [x] T015 [US1] Forward `MountProps.config` in `libs/federation/core/src/` and `apps/web/ui/host/app/src/`; implement SSE turn client, `MountProps.config.apiUrl` reader (`011-T014`), UI `PROMPT_MAX_LENGTH` & whitespace validation + no-PII logging, single-submit lock, `refused` rendering (`refusalReason`, no **Resend**) vs. generic error + **Resend** button on `failed`/`timed_out`/`aborted` turns, and metadata-driven A2UI `DataTable` (client mode up to `TABLE_ROW_LIMIT`, empty-table state) and `Card` rendering with unit tests in `libs/web/pages/chat/src/` and `apps/web/ui/chat/app/src/` (depends on T008)
- [x] T016 [P] [US1] Add unit and functional tests for `platform-data-mcp-app` tools (`apps/platform/data-mcp/app/tests/functional/`) and `platform-chat-app` two-phase SSE loop including plan retry, whitespace/`PROMPT_MAX_LENGTH` refusal, `MODEL_TIMEOUT_MS` timeout, SSE disconnect abort, and atomic persistence (`apps/platform/chat/app/tests/functional/`)

**Checkpoint**: User Story 1 (MVP) is independently functional and testable.

---

## Phase 4: User Story 2 - Interactive `Form` and live component sync (Priority: P2)

**Goal**: Enable metadata-driven `Form` rendering (`T017`) and user-path `addExpense` writes (`POST /actions`) that update sibling `DataTable` and `Card` components in the same answer.

**Independent Test**: Submit an `addExpense` form in a rendered turn; verify `fin.expenses` and `fin.expense_changes` persist with `trace_id` and the surface's `DataTable` and `Card` update within 1 second without calling the model.

- [ ] T017 [P] [US2] *(Superseded by T038–T042; replaced by Phase 4a)* Derive A2UI `Form` fields dynamically from `finDatasets` writable column metadata (`011-T017`) with bundled static `fin.categories` lookup options in `apps/platform/chat/app/src/a2ui/`
- [ ] T018 [US2] *(Superseded by T038–T042; replaced by Phase 4a)* Implement `POST /actions` in `apps/platform/chat/app/src/api/actions.ts` validating `addExpense` via schema-derived constraints (`011-T018`), executing `addExpense` + `fin.expense_changes` (`trace_id`, `span_id`) in **one transaction** on `fin_writer` under `withDataContext`, replaying affected surface `tool_calls` via MCP, and returning `updateDataModel` messages for sibling components (depends on T014)
- [ ] T019 [US2] *(Superseded by T042; replaced by Phase 4a)* Render metadata-driven `Form` (`TextField`, `NumberField`, `Select`) and apply `updateDataModel` action responses in `libs/web/pages/chat/src/` (preserving input on server error)
- [ ] T020 [P] [US2] *(Superseded by T043; replaced by Phase 4a)* Add unit and functional tests for `POST /actions` owner scoping, validation errors, single-tx `expense_changes` persistence + rollback, log redaction, and `chat-page` live sync in `apps/platform/chat/app/tests/` and `libs/web/pages/chat/src/`

**Checkpoint**: User Stories 1 and 2 work independently (US2 finalized by Phase 4a `T038`–`T046`).

---

## Phase 5: User Story 3 - Conversation history, audit-versioned replies, `Refresh`, & table edit history (Priority: P3)

**Goal**: Persist conversations and audit-versioned snapshots, support `Refresh` (no model call, logged with `trace_id`), and expose record edit history in `DataTable`.

**Independent Test**: Reopen a saved conversation after an expense change, verify saved snapshot + `stale: true` text indicator + `Refresh` (no model call, logged with `trace_id`), select one expense table row to inspect its `recordHistory` in the details panel (hidden on `summary` tables), and soft-delete a conversation (recording `conversation_changes`).

- [x] T021 [P] [US3] Implement `GET /conversations` (excluding `deleted_at IS NOT NULL`), `GET /conversations/:id` (excluding soft-deleted rows; computing `stale` per dataset result: true when a dataset one of the turn's results read changed after that result's `as_of`, read with `changesSince` on the `fin_reader` login under `withDataContext`), `DELETE /conversations/:id` (soft delete + `conversation_changes` with `before`/`after`), `POST /turns/:id/refresh` (MCP replay + `trace_id` server log, no DB turn/result write, `stale: false`, `404` on soft-deleted/non-owned parent), and `GET /datasets/:historySource/rows/:ref/history` (`recordHistory`; `404` for a dataset with no history, a malformed `ref`, another owner's row, or an unknown one) in `apps/platform/chat/app/src/api/` (depends on T014)
- [x] T022 [P] [US3] Add optional single-row selection with a details panel beside the table, under it when the two don't fit side by side (`selectedRowId` / `onRowSelect` / `renderRowDetails`), to `Table` in `libs/design-system/src/Table.tsx` while keeping `Table` presentational and WCAG 2.2 AA accessible
- [x] T023 [US3] Build conversation sidebar, URL-synced active conversation (`FR-008`), delete confirmation dialog, `Refresh` control with `stale` text indicator, and `DataTable` row edit-history panel (enabled on expense rows with `ref`, hidden/disabled on `summary` tables) in `libs/web/pages/chat/src/` (depends on T015, T021, T022)
- [x] T025 [P] [US3] Add functional and unit tests for conversation CRUD + `conversation_changes`, `stale` detection + `Refresh` logging, `GET /datasets/:historySource/rows/:ref/history`, and `Table` row history UI in `apps/platform/chat/app/tests/` and `libs/design-system/src/tests/`

**Checkpoint**: User Stories 1, 2, and 3 work independently.

---

## Phase 6: User Story 4 - Untrusted output, prompt-injection defense, rate limiting, & failed-data-command logging (Priority: P4)

**Goal**: Harden security, rate limits, error handling, and audit logging across `platform-chat-app` and `platform-data-mcp-app`.

**Independent Test**: Run functional and red-team suites verifying 1-retry plan validation, `429` throttling, HMAC signature rejection, active-`traceId` failed-data-command logging, and indirect prompt-injection resistance.

- [x] T026 [P] [US4] Enforce per-process token-bucket rate limiting (`429 rate_limit_exceeded` before SSE headers, configurable `RATE_LIMIT_BURST` default `10` and `RATE_LIMIT_PER_MINUTE` default `60`, one bucket per route keyed by the acting owner) on `POST /turns`, `POST /actions`, `POST /turns/:id/refresh`, and `POST /traces` using `apps/platform/chat/app/src/api/rate-limit.ts` with unit tests
- [x] T027 [P] [US4] Implement consistent catch-and-log handling for `DatabaseQueryError`, `NotFoundError`, `QueryRefusedError`, and `RequestContextError` inside active `withRequestContext` / `inSpan` scopes (logging `traceId`, `errorCode`, `constraintName` only, never values) with unit tests in `apps/platform/chat/app/src/` and `apps/platform/data-mcp/app/src/`
- [x] T028 [US4] Add automated red-team functional test suite (`FR-039`: indirect prompt injection via `expenses.description`, write/delete coercion, cross-owner probing, SQL-injection strings, unsigned/expired MCP calls, invalid A2UI plan retry/rejection), one file per service: `apps/platform/chat/app/tests/functional/red-team.test.ts` and `apps/platform/data-mcp/app/tests/functional/red-team.test.ts`

**Checkpoint**: Security controls, rate limits, and error logging verified.

---

## Phase 7: User Story 5 - Amazon Bedrock adapter, browser OTel / Web Vitals / `gen_ai` spans, & AI eval set (Priority: P5)

**Goal**: Add the Amazon Bedrock `ModelClient` adapter, wire browser Web Vitals and distributed OTel traces (`browser → chat-api → model/MCP → SQL`), and build the versioned AI eval suite.

**Independent Test**: Run Bedrock adapter unit tests (against a local `node:http2` server standing in for Bedrock, not a stubbed transport), trace-correlation tests (`tools-observability` `captureSpans`), and the AI eval trajectory suite.

- [x] T029 [P] [US5] Implement `createBedrockModelClient` (`ConverseCommand`, `toolConfig`, `BEDROCK_MODEL_ID`, Phase 2 `outputConfig.textFormat` verified in `T001` (`#213`), no tool fallback, `gen_ai` client spans without prompt/reply text) in `libs/platform/shared/bedrock/src/` with unit tests against a local `node:http2` server standing in for Bedrock (depends on T001, T004, T008a)
- [x] T030 [P] [US5] Wire `'bedrock'` into `MODEL_PROVIDER` (`'ollama' | 'bedrock' | 'fake'`) factory in `apps/platform/chat/app/src/model.ts` with unit tests (depends on T011, T029)
- [x] T031 [P] [US5] Implement browser Web Vitals (`web-vitals` as page-level metrics linked via correlation attributes) + turn/action OTel span capture (attributes from the browser span allowlist only; the action span records `chat.action.name`, `chat.action.kind` (`submit` or `cancel`) and `chat.action.outcome`, the turn span `chat.turn.outcome`) in `libs/web/pages/chat/src/` and `apps/web/ui/host/app/src/` with `traceparent` propagation, `POST /traces` relay (schema `tracePayload` and allowlist `BROWSER_SPAN_ATTRIBUTES` in `runtime-agnostic-shared-telemetry-contracts`), and `SC-008` end-to-end trace correlation test (`browser → platform-chat-app → platform-data-mcp-app → SQL`) (depends on T001)
- [x] T032 [US5] Create versioned AI eval dataset and trajectory regression runner wired into `platform-chat-app:functional` (verifying tool selection, arguments, tool steps `<= AGENT_MAX_STEPS` and plan steps `<= PLAN_ATTEMPTS` (`2`), and `PresentationPlan` validity over recorded fixtures and opt-in live Ollama) in `apps/platform/chat/app/tests/functional/evals.test.ts`
- [x] T032a [P] [US5] Update `tools/infra/src/` CDK stacks (Bedrock off until the spend cap `#164` and login `#93` land, `ADR 0068` item 6) to deploy `platform-data-mcp-app` with `AWS_IAM` Function URL auth, grant `bedrock:InvokeModel` and `lambda:InvokeFunctionUrl` to `platform-chat-app` (Lambda timeout > `MODEL_TIMEOUT_MS`), provision `INTERNAL_CONTEXT_SECRET` in SSM Parameter Store, and wire `DATA_MCP_URL` / `BEDROCK_MODEL_ID` (depends on Spec 013)
- [x] T032b [P] [US5] Add AWS transport/secret wiring in `apps/platform/chat/app/src/` (SigV4 signing on MCP requests when `DATA_MCP_URL` is an `AWS_IAM` Function URL, SSM cold-start secret fetch vs. `INTERNAL_CONTEXT_SECRET_FILE` locally) and `apps/platform/data-mcp/app/src/` (dual-key HMAC verification extending `T010`, with rotation unit tests)

**Checkpoint**: Dual model providers, full-stack distributed tracing, and AI evals verified.

---

## Phase 4a: Action-driven Forms & Turn Events (Design Spike #223 / #222, ADR 0069)

**Purpose**: Replace dataset-named `Form`s with action-driven `Form`s, surface `ActionMetadata[]` on `DatasetMetadata`, compile DSL validation/triggers, and record user-owned `submitted`/`cancelled` outcomes in `chat.turn_events` (unblocking `#222`).

- [x] T038 [P] [US2] Add `ActionMetadata` / `DatasetMetadata` to `libs/runtime-agnostic/shared/data-contracts/`, add `actions` declaration + SQL `CHECK` / `BEFORE INSERT OR UPDATE` trigger generation (using `ctx.time_zone` with `COALESCE(..., 'UTC')` fallback and unchanged-date guard for `maxDate: 'today'`) in `libs/platform/shared/iam-data/` and `libs/platform/shared/fin-data/` (with `schema-sync` migration for `fin-data`), and return `actions` + per-field `values` in `describe_datasets` plus shape/counts-only `reply.content` (no raw row values) in `query_dataset` / `aggregate_dataset` (`apps/platform/data-mcp/app/`) (depends on T043a, T044)
- [x] T039 [P] [US2] Update `libs/runtime-agnostic/chat/contracts/src/` so `PresentationPlan` `Form` names `action` (not `dataset`), `catalog.ts` `Form` carries `fields`, `rules`, `timeZone`, `state`, and `action: { event: { name } }` without `categories` or hard-coded `'addExpense'`, `FormState` defines `pending` / `submitted` / `cancelled`, `errorBody` includes `conflict`, and `A2uiAction` carries `name` + `kind: 'submit' | 'cancel'`
- [x] T040 [P] [US2] Add `chat.turn_events` (`appendOnly: true`, `UNIQUE (turn_id, component_id)`, `chat_wrtr_grp` & `audit_rdr_grp` grants only—no `fin_wrtr_grp` grant or `fin` dependency, `recordTurnEvent` `system-create` action declared on `table()`, RLS, `auditChat` 3-selector export, raw `turn_events` read in `getConversation`) in `libs/platform/shared/chat-data/` and generate migration via `schema-sync` (depends on T043a, T044)
- [x] T041 [US2] Update `apps/platform/chat/app/src/` (`PLAN_PROMPT`, `runTurn`/`parsePlan` reading `actions` in process from the published actions the composition point builds from the same datasets object `describe_datasets` returns, and forwarding only `reply.content`—never `structuredContent`—to `ModelClient`, `buildSurface` emitting deterministic `c<index>` component IDs on SSE `updateComponents` while omitting interactive `Form` from persisted `turns.messages`, `GET /conversations/:id` and `POST /turns/:id/refresh` synthesizing view-only `turn_events` outcomes and omitting empty `Column` shells, and `POST /actions` registry + `turnSource` deterministic `c<index>` `presentation_plan` check + `withUnitOfWork` via `chat_fin_orc_lgn` [`[{ action: action.name, values }, { action: 'recordTurnEvent', values }]`, switching `SET LOCAL ROLE fin_wrtr_grp` then `chat_wrtr_grp` with `ctx.time_zone` from `TIME_ZONE`] + `409` on duplicate + `404` on soft-deleted/non-owned turn + best-effort MCP replay + `cancel` on `chat_wrtr_lgn`) (depends on T038, T039, T040, T044, T045)
- [x] T042 [US2] Update `libs/web/pages/chat/src/features/a2ui/FormView.tsx` with generic `"Submit"` / `"Cancel"` defaults and label-override props, full `constraints` + action `rules` client validation (using `Form.timeZone`), dirty-form cancel confirmation, in-form try-again errors (treating `409` as already completed), clean prompt-only rendering for `answered` turns with `messages: []`, and view-only `submitted`/`cancelled` history rendering (depends on T039)
- [x] T043 [US2] Add unit, functional, and axe tests for `T038`–`T042`, and update `fake-ollama` fixtures (none needed: no e2e fixture shows a Form), `red-team.test.ts` (canary `expenses.description` absent from `agent_steps.messages_sent` while rendered in `DataTable`, plus forged component/action checks), and `evals.test.ts` (`action`-based `Form`): `chat.turn_events` RLS/`WITH CHECK`/`UNIQUE`, `auditChat` 3-selector export incl. `turn_events`, PostgreSQL trigger `maxDate: 'today'` rejection at date boundary (`ctx.time_zone`), `describe_datasets` `actions` & shape-only `reply.content`, `POST /actions` registry dispatch / echoing streamed `c<index>` ID accepted & any other ID rejected / `FR-027a` single-tx rollback / owner `404` / unknown-action `400` / concurrent double-submit `409` (1 expense row) / sibling `updateDataModel` live sync, Form stripping from `turns.messages`, `GET` & `refresh` synthesis, `created_by_db_role` recording `chat_wrtr_grp` on `turn_events` (moved from `T046`), and `FormView` Submit/Cancel/axe checks (depends on T041, T042)
- [x] T043a [US2] Rename all PostgreSQL groups/logins to `_grp`/`_lgn` via a single name builder in `platform-shared-postgres` (imported by `platform-shared-iam-data`: `fin_rdr_grp`/`lgn`, `fin_wrtr_grp`/`lgn`, `audit_rdr_grp`/`lgn`, `chat_wrtr_grp`/`lgn`, `db_mgrtr_grp`/`lgn`, `chat_fin_orc_grp`/`lgn`), enforce `^[a-z][a-z0-9]{1,4}$` tenant names (`t` + 4 base-36 chars in `createTestTenant` with collision retry) and 63-byte identifier guard in `bootstrapTenant`, set `ALTER ROLE <tnt>_<base>_lgn IN DATABASE <tnt> SET role = '<base>_grp'` for single-group service logins only, and align secret/SSM paths (`<SECRETS_DIR>/<tnt>/<base>_lgn`) across `iam-data`, `fin-data`, `chat-data`, `postgres`, `db-migrate-app`, `audit-app`, `data-mcp-app`, `chat-app`, `tools/infra`, and `tools/test/isolated` (#231, `ADR 0070`)
- [x] T044 [P] [US2] Implement `DomainDescriptor.writeGroups`, `orchestrationsOf(domains, domainSets)`, `timeZone?: string` (`ctx.time_zone`) on `RequestContext`/`withDataContext`, metadata-driven operation resolver (refusing duplicate `action.name` across domains and tables with zero or multiple writer groups), and `withUnitOfWork()` (executing inside `withDataContext` so unset `ctx.user_id` is rejected, `create` via `addRecord` + `system-create` typed only in `iam-data` and excluded from `describe_datasets`/`ActionMetadata` via `insertSystemRecord` with `DataContext` `traceId`/`spanId`, `SET LOCAL ROLE` / `SET LOCAL ROLE NONE` in `finally`, zero domain library imports) in `libs/platform/shared/iam-data/src/`, update `history.ts` (`coalesce(nullif(current_setting('role'), 'none'), session_user)`) and `helper-sql.ts` (`current_user` for non-definer `update`/`softDelete` triggers), and run `schema-sync` across `iam-data`, `fin-data`, and `chat-data` (#231, `ADR 0070`) (depends on T043a)
- [x] T045 [P] [US2] Extend `bootstrapTenant` (`libs/platform/shared/postgres/src/bootstrap.ts`), `createTestTenant` (`tools/test/isolated/src/postgres/test-tenant.ts`), `apps/platform/db-migrate/app/` (`['chat', 'fin']` domain set), `tools/infra/src/demo-stack.ts` (`CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE`), and `apps/platform/chat/app/src/config.ts` to provision and wire `chat_fin_orc_grp` / `<tnt>_chat_fin_orc_lgn` (`WITH INHERIT FALSE, SET TRUE`) (#231) (depends on T043a, T044)
- [x] T046 [US2] Add privilege-boundary functional tests for `withUnitOfWork` (`chat_fin_orc_lgn` refused without `SET LOCAL ROLE`, refused after `SET LOCAL ROLE NONE`, thrown mid-transaction error resets role and rolls back before pool reuse, failing item rolls back entire unit of work, `created_by_db_role` records `fin_wrtr_grp` for both orchestrated and pooled direct `<tnt>_fin_wrtr_lgn` writes; the `chat_wrtr_grp` check on `turn_events` is `T043`'s) (#231) (depends on T044, T045)

---

## Phase 8: User Story 6 - Local development & e2e suites (Priority: P5)

**Goal**: Verify full browser-to-database e2e flows (`chat-e2e`, `platform-chat-e2e`, `platform-data-mcp-e2e`) using `*_PASSWORD_FILE` secrets (`ADR 0043`) and opt-in real Ollama verification.

**Independent Test**: Run `chat-e2e:e2e`, `platform-chat-e2e:e2e`, and `platform-data-mcp-e2e:e2e` twice consecutively with zero cleanup and no inline password in `DATABASE_URL`.

- [x] T033 [P] [US6] Update `apps/web/ui/chat/e2e/` (registry fixture `config.apiUrl`, `*_PASSWORD_FILE` secrets incl. `CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE`, SSE/A2UI/action-form submit & cancel & `409` & view-only reopen/refresh/row-history Playwright specs + axe checks) and `apps/platform/chat/e2e/` (`*_PASSWORD_FILE`, SSE + MCP + rate-limit checks) (depends on T041, T042)
- [x] T034 [P] [US6] Implement `apps/platform/data-mcp/e2e/` (Stateless Streamable HTTP MCP, HMAC rejection, read-only checks: only the three read tools are offered, and SQL in a filter matches nothing and changes nothing) and add opt-in `e2e-real` Ollama target in `apps/web/ui/chat/e2e/package.json`

**Checkpoint**: All e2e suites pass deterministically on fake model and opt-in real model.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: ADRs, documentation, competency register, glossary, and full workspace verification.

- [x] T035 [P] Update `docs/adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md` and `docs/adrs/records/frontend-and-federation/0042-generic-results-and-presentational-table.md` from `Proposed` to `Accepted`, author/accept Spec 012 ADRs (SSE streaming, Bedrock `ModelClient`, signed internal context, prompt-injection & evals, browser OTel/Web Vitals, `ADR 0069`, `ADR 0070`), and update `docs/adrs/README.md`
- [x] T036 [P] Update `README.md` (`## Competencies`, `## Terms`, Mermaid diagrams + Mermaid Chart uploads, retitling to `· spec-012` the uploads still titled `· spec-011` that spec 012 changed: `platform-audit-app`, `ollama-lib`, `runtime-agnostic-chat-contracts`) for every new and touched project (`platform-data-mcp-{app,e2e}`, `platform-shared-chat-data`, `platform-shared-bedrock`, `runtime-agnostic-shared-model-contracts`, `runtime-agnostic-shared-data-contracts`, `runtime-agnostic-shared-telemetry-contracts`, `platform-shared-iam-data`, `platform-shared-fin-data`, `platform-shared-postgres`, `platform-shared-telemetry`, `platform-db-migrate-{app,e2e}`, `platform-audit-app`, `platform-chat-{app,e2e}`, `host-{app,e2e}`, `chat-{app,e2e}`, `chat-page`, `web-shared-telemetry`, `ollama-lib`, `runtime-agnostic-chat-contracts`, `design-system`, `tools-test-common`, `tools-test-isolated`, `tools-test-e2e`, `tools-workspace-generators`, `tools-infra`; the projects this branch changed), plus `docs/competencies.md`, `docs/architecture/`, and `docs/glossary.md`
- [x] T037 Run `quickstart.md` validation and full verification `pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e --skip-nx-cache`

---

## Dependencies & Execution Order

- **Prerequisites**: Spec 013 (`RESPONSE_STREAM`, `POST /traces`) gates `T014`, `T031`, and `T032a` (and `T032b` must land before hosted `AWS_IAM` Lambda deployment).
- **Phase 1 (Setup)** → blocks **Phase 2 (Foundational)** (`T001` blocks dependency/tool changes in `T013`, `T029`, `T031`).
- **Phase 2 (Foundational)** → blocks all User Stories (`Phase 3`–`Phase 8`).
- **User Stories (`US1`–`US6`)**:
  - `US1` (P1, MVP) can run immediately after Phase 2.
  - `US2` (P2) runs via `Phase 4a` (`T043a` → `T044` → `T045`/`T038`/`T040` → `T041` → `T042` → `T043`, with `T046` after `T044`+`T045`; `T017`–`T020` are superseded and `T005`/`T011`/`T028`/`T032` follow-ups are carried by `T043a`/`T043`/`#229`), which completes before `T033` (e2e) and `Phase 9` (`T037` full gate).
- **Phase 9 (Polish)** → runs after all story phases are complete.

## Parallel Examples

```bash
# Phase 1 scaffolding in parallel:
T002 (platform-data-mcp) | T003 (platform-shared-chat-data) | T004 (platform-shared-bedrock) | T004a (model-contracts)

# Phase 2 foundational contracts & adapters in parallel (after T005/T006):
T007 (db-migrate + audit) | T008a (model-contracts) | T008 (chat-contracts) | T010 (HMAC context)

# Phase 3 (US1) parallel start:
T012 (platform-data-mcp-app) | T013 (tools-test-e2e T014 + fake-ollama)
```

## Implementation Strategy

- **MVP First (`US1`)**: Complete Phases 1–3 to prove SSE streaming, MCP read-only tools, two-phase agent loop, and metadata-driven A2UI rendering end-to-end.
- **Incremental Delivery**: Add `US2` (interactive forms), `US3` (history, `Refresh`, table edit history), `US4` (rate limits, red-team, failed-command logging), `US5` (Bedrock, Web Vitals/OTel, evals, CDK), `US6` (e2e), and `Phase 9` (ADRs, docs, full gate).
