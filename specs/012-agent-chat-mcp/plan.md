# Implementation Plan: Agent chat on MCP

**Branch**: `012-agent-chat-mcp` | **Date**: 2026-11-13 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/012-agent-chat-mcp/spec.md`

## Terms

- **A2UI, agent host, change record, client mode, eval set, `gen_ai` spans, keyset cursor, MCP, presentation plan, prompt injection, red-team suite, signed internal context, SSE, Web Vitals**: defined in [spec.md](./spec.md) (`## Terms`) and [docs/glossary.md](../../docs/glossary.md).
- **Converse API, HMAC-SHA256, token bucket**: defined in [research.md](./research.md) (`## Terms`).
- **Domain schema, RLS, `set_identity` trigger**: defined in [data-model.md](./data-model.md) (`## Terms`).
- **Registry fixture**: an e2e project's own `fixtures/registry.json`, the registry its test run releases to the test CDN.
- **Spend cap**: a limit on what the model calls may cost the AWS account (`#164`).

## Summary

Spec 012 delivers the MCP-backed A2UI chat experience (`#91`, `#115`):
- `platform-chat-app` becomes the **agent host** running a two-phase loop (Phase 1: read-only MCP tools without output format; Phase 2: structured presentation plan without tools, `ADR 0041`), streaming friendly progress events and validated A2UI `v0.9.1` messages over SSE (`POST /turns`), enforcing per-process rate limits (`429`), and logging failed data commands with active `traceId`.
- `platform-data-mcp-app` (new platform app) exposes stateless Streamable HTTP MCP tools (`describe_datasets`, `query_dataset`, `aggregate_dataset`) generated from `finDatasets` metadata over a read-only PostgreSQL pool (`default_transaction_read_only = on`) and verifies HMAC-signed internal context headers (`x-capstone-context`, `x-capstone-sig`).
- `platform-shared-chat-data` (new domain library) defines the `chat` schema (`conversations`, `conversation_changes`, insert-once `turns`, append-only `agent_steps`, `tool_calls`, `turn_results`, `turn_events`) with RLS, `set_identity` triggers, and `auditChat` export.
- `ollama-lib` and a new `platform-shared-bedrock` adapter (`@aws-sdk/client-bedrock-runtime`) implement the shared `ModelClient` interface (extracted into `runtime-agnostic-shared-model-contracts`, `scope:shared type:contracts runtime:agnostic`) with `tools` / `tool` messages and `gen_ai` client spans (no prompt/reply text).
- `chat-page` / `chat-app` render validated metadata-driven `DataTable` (client mode + `Refresh` + row edit-history inspection via `recordHistory`), `Card`, and action-driven `Form` (`T038`–`T043`, `ADR 0069`), emit browser Web Vitals and turn spans to `POST /traces`, and close all Spec 011 carry-overs (`T014`, `T017`, `T018`, `T026`, `T028`, `*_PASSWORD_FILE`).
- Security and quality gates: indirect prompt-injection threat model + automated red-team suite (`FR-039`), and a small versioned AI eval set + trajectory gate (`FR-040`). `FR-042` (in-place reviewer-note regeneration) was cut in Round 1 triage; re-asking is a new turn.

## Technical Context

**Language/Version**: TypeScript 7.x (`erasableSyntaxOnly`, strict mode), Node.js 22 (ESM only)  
**Primary Dependencies**: `@modelcontextprotocol/sdk` (`1.32.1`, catalog), `ollama` (`0.6.4`, catalog), `@aws-sdk/client-bedrock-runtime` (`3.1166.0`, new catalog entry — approval required), `web-vitals` (new catalog entry — approval required), `zod` (`4.6.6`), `drizzle-orm` (`0.45.4`), `pg` (`8.23.1`), `react` / `react-aria-components` (`1.22.1`), `@opentelemetry/api` (`1.10.0`)  
**Storage**: PostgreSQL 17 (`iam`, `fin`, `chat` domain schemas per tenant database)  
**Testing**: Vitest (`unit`, `functional`), Playwright (`e2e` with fake model + Testcontainers), `tools-observability` span/log capture, red-team & eval suites  
**Target Platform**: Browser micro-frontend (`chat-app` / `chat-page` via `host-app`) + Node.js HTTP services (`platform-chat-app` on AWS Lambda Function URL `RESPONSE_STREAM` + `platform-data-mcp-app`)  
**Project Type**: Nx pnpm monorepo (apps + shared runtime-agnostic/platform/web libraries)  
**Performance Goals**: Fake-model SSE first progress `< 0.5 s`, complete validated surface `< 2 s`; `POST /actions` surface update `< 1 s`  
**Constraints**: No CORS (same-origin `/api/chat`), no passwords in `DATABASE_URL` (`*_PASSWORD_FILE`), no `any` / `@ts-ignore` / `eslint-disable`, no `tools/*` in runtime output  
**Scale/Scope**: Single-tenant demo (`demo` in AWS `us-east-1`), client-mode `DataTable` capped at `TABLE_ROW_LIMIT` (default 200)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-Design | Post-Design | Notes |
|---|---|---|---|
| I. Monorepo Discipline | Pass | Pass | New projects (`platform-data-mcp-app`, `platform-data-mcp-e2e`, `platform-shared-chat-data`, `platform-shared-bedrock`, `runtime-agnostic-shared-model-contracts`) created via `tools-workspace-generators` with `scope:*`, `type:*`, `runtime:*` tags; no deep `src/` imports; no Nx plugins |
| II. Tooling Through Tool Projects | Pass | Pass | `fake-ollama` tool-call support added to `tools-test-e2e`; registry `config` (`T014`) sits in each e2e project's registry fixture, which `e2e-deploy` releases as it is; runtime code stays in `libs/*` and `apps/*` |
| III. Test-Backed Changes | Pass | Pass | Unit, functional (Testcontainers), e2e (`chat-e2e`, `platform-chat-e2e`, `platform-data-mcp-e2e`), red-team suite, and AI eval suite |
| IV. Strict, Minimal TypeScript | Pass | Pass | `erasableSyntaxOnly`, `unknown` + narrowing, relative internal imports |
| V. Accessible UI & Bounded AI | Pass | Pass | `jsx-a11y` + axe checks; models behind `ModelClient` (`ollama-lib`, `platform-shared-bedrock`); Bedrock in AWS allow-listed in v2.7.0; read-only MCP; untrusted output validated with Zod |
| VI. Auditable by Default | Pass | Pass | `chat` schema uses `set_identity`, `created_at` indexes, `conversation_changes` (`before`/`after` for `create`/`soft-delete`), and insert-only AI-interaction/user-outcome audit tables (`turns`, `agent_steps`, `tool_calls`, `turn_results`, `turn_events`) with `trace_id`/`span_id` and `auditChat` export |
| Prerequisites & Approvals | Gate | Gate | Spec 013 (`RESPONSE_STREAM`, `POST /traces`) is a prerequisite; Bedrock on AWS stays off until the spend cap (`#164`) and login (`#93`) land (`ADR 0068` item 6); explicit owner approval required before adding `@aws-sdk/client-bedrock-runtime` and `web-vitals` to `pnpm-workspace.yaml` and changing `tools-test-e2e` interface (`011-T014`, `fake-ollama` toolCalls) |

## Architecture & Flow

```mermaid
flowchart LR
  Browser["chat-page (Browser)<br/>Web Vitals + OTel spans"] -->|"POST /turns (SSE)<br/>POST /actions, /traces<br/>traceparent"| Host["platform-chat-app<br/>(Agent Host + Rate Limit)"]
  Host -->|"Phase 1: tools (no format)<br/>Phase 2: format (no tools)"| MC["ModelClient<br/>(ollama-lib | platform-shared-bedrock | fake)"]
  Host -->|"Streamable HTTP MCP<br/>HMAC signed context + traceparent"| MCP["platform-data-mcp-app<br/>(Read-Only MCP Server)"]
  MCP -->|"fin_rdr_grp (read-only)"| DB[("PostgreSQL 17<br/>iam / fin / chat")]
  Host -->|"chat_wrtr_grp / fin_rdr_grp / chat_fin_orc_grp"| DB
```

## Project Structure

### Documentation (this feature)

```text
specs/012-agent-chat-mcp/
├── spec.md              # Rewritten Spec 012 requirements + Q1-Q4 clarifications
├── plan.md              # This file
├── research.md          # Phase 0 research + dependency synopses
├── data-model.md        # chat domain schema + RLS + triggers + auditChat
├── quickstart.md        # End-to-end validation steps
├── contracts/
│   ├── a2ui-catalog.md
│   ├── answer-plan.md
│   ├── federation-config.md
│   ├── http-api.md
│   ├── mcp-server.md
│   ├── ollama-lib.md
│   └── threat-model.md
└── tasks.md             # Generated next by /speckit-tasks
```

### Source Code (new and touched projects)

```text
apps/platform/data-mcp/{app,e2e}/        # New: platform-data-mcp-app, platform-data-mcp-e2e
apps/platform/chat/{app,e2e}/            # Updated: agent host, SSE, rate limit, Bedrock/Ollama, *_PASSWORD_FILE
apps/platform/db-migrate/app/            # Updated: register chatDomain in migrate order (iam -> fin -> chat)
apps/platform/audit/app/                 # Updated: wire auditChat export
apps/web/ui/chat/{app,e2e}/              # Updated: MountProps config.apiUrl, registry fixture config, *_PASSWORD_FILE
libs/federation/core/                    # Updated: forward MountProps.config.apiUrl to mounted apps
apps/web/ui/host/app/                    # Updated: browser OTel / Web Vitals relay wiring
libs/web/pages/chat/                     # Updated: SSE client, A2UI renderer, client-mode DataTable + edit history, generic FormView, Web Vitals/OTel
libs/design-system/                      # Updated: Table optional single-row selection + details panel for recordHistory
libs/ollama/                             # Updated: ModelClient tools/tool-call support
libs/platform/shared/bedrock/            # New: platform-shared-bedrock (ModelClient via @aws-sdk/client-bedrock-runtime)
libs/platform/shared/chat-data/          # New: chat domain schema (incl. turn_events), migrations, auditChat
libs/platform/shared/fin-data/           # Updated: DatasetMetadata.actions + SQL trigger/constraint rules
libs/platform/shared/iam-data/           # Updated: HMAC-SHA256 internal context signing/verification + DSL action/trigger helpers + withUnitOfWork
libs/platform/shared/postgres/           # Updated: bootstrapTenant orchestrator login support (#231)
libs/runtime-agnostic/shared/data-contracts/ # Updated: ActionMetadata & DatasetMetadata contracts
libs/runtime-agnostic/shared/model-contracts/ # New: ModelClient, ChatMessage, ToolDefinition, ToolCall, Model*Error (scope:shared)
libs/runtime-agnostic/chat/contracts/    # Updated: SSE events, action-driven presentation plan, metadata catalog, remove addExpenseValues
tools/infra/                             # Updated: data-mcp AWS_IAM Function URL, Bedrock IAM, SSM secret, CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE
tools/test/e2e/                          # Updated: fake-ollama toolCalls (approval required); T014's config needs no change here
tools/test/isolated/                     # Updated: createTestTenant orchestrator login support (#231)
docs/adrs/                               # Accept 0041, 0042; add Spec 012 ADRs (SSE, Bedrock, signed context, threat model/evals, browser OTel, ADR 0069, ADR 0070)
docs/competencies.md                     # Updated: Spec 012 rows Built
docs/architecture/                       # Updated: container/module diagrams
docs/glossary.md                         # Updated: new Spec 012 terms
```

## Complexity Tracking

| Approval / Constraint Item | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| New catalog dep: `@aws-sdk/client-bedrock-runtime` (`3.1166.0`) | Invoke Amazon Bedrock `ConverseCommand` in AWS demo (`FR-024`, `#115`) | Raw SigV4 `fetch` duplicates SDK retry/deserialization; third-party AI SDK adds an extra layer |
| New catalog dep: `web-vitals` | Accurate CLS/INP/LCP/FCP/TTFB field metrics (`FR-041`, `#115`) | Raw `PerformanceObserver` misses bfcache/INP interaction grouping |
| `tools-test-e2e` interface (`fake-ollama` `toolCalls`; `T014`'s `config` sits in the registry fixture, no interface change) | Required by `host-app` `MountProps.config.apiUrl` and deterministic two-phase e2e (`FR-032`, `FR-035`) | Hardcoding URLs or bypassing `tools-test-e2e` violates Constitution Principle II |
| `tools/test/isolated` & `tools/infra` (`T043a`, `T045`, `T032a`) | `createTestTenant` `_grp`/`_lgn` + `t`+4 base-36 tenant naming (`#231`), `CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE` SSM/secret wiring, and `AWS_IAM` Function URL | Hand-rolled test tenant SQL or un-abbreviated names break 63-byte PG limit and role isolation (`ADR 0070`) |
