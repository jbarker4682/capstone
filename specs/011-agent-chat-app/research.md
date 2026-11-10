# Research: Agent chat app

Decisions for [plan.md](./plan.md). Package versions and dates were read from the npm registry on 2026-10-28; the
A2UI specification was read from a2ui.org on 2026-10-28 (untrusted web data, used only as reference). Items marked
**Spike** carry a risk the plan cannot settle by reading: Phase 1 proves them, and a failing spike stops the phase
(`AGENTS.md` §0.2) with the listed fallback proposed for approval.

The owner approved plan.md's approval items 1–6 on 2026-10-28, with item 1 as revised (keep `ollama`, moved into the
catalog). These were the first plan's items; the amended plan's items (#90) are approved task by task.

No new npm package is added to the workspace. Existing catalog packages are added to more projects (`zod`,
`@testcontainers/postgresql`), and `ollama-lib`'s `ollama` dependency moves into the catalog (R4). Each such change is
an ask-first item (`AGENTS.md` §4), listed in the plan's approval items.

## R1. A2UI version and renderer (dependency synopsis)

- **Decision**: follow **A2UI v0.9.1** (the version a2ui.org marks current; v1.0 is a release candidate, dated
  2026-06-08, and v0.9 the previous stable). Implement the parts we use ourselves: the four server messages
  (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`), each with `"version": "v0.9.1"`; flat
  component lists with `id`, `component`, `child`/`children`, one component with id `root`; data bindings as JSON
  Pointer `{ "path": ... }`; and the client `action` (`name`, `surfaceId`, `sourceComponentId`, `timestamp`,
  `context`). Our catalog is a custom catalog with its own `catalogId` (R2). Render it with our own small React
  renderer that maps each catalog component to a `design-system` component.
- **What and why**: the spec requires the published protocol (FR-023) and a render path that only knows the catalog
  and only uses `design-system` (FR-004).
- **How chosen**: the official React renderer exists and is maintained, but it does not fit this workspace:

  | Option | Pros | Cons |
  |---|---|---|
  | `@a2ui/react` 0.14.0 (Apache-2.0, published 2026-10-17, 3 maintainers) | Official; v0.8 and v0.9 support; handles bindings and templates | Peer and dependency `zod` ^3.25 (workspace has one `zod`, 4.6.5, ADR 0007); pulls `@a2ui/web_core` (7.7 MB unpacked, with `lit`, `@preact/signals-core`, `redos-detector`, `markdown-it`); ships its own basic catalog and CSS (web builds emit no CSS, Principle II); our components would be plugged into its catalog model anyway |
  | `@copilotkit/a2ui-renderer` 1.83.0 | Integrates with AG-UI and CopilotKit | Ties the app to CopilotKit's runtime; same catalog and styling mismatch |
  | `@a2ui-sdk/react` 0.4.0 (third party, one publisher) | Smaller | Third-party, pre-1.0, little adoption |

- **Versus rolling our own**: chosen. Three content components plus a layout column, four message types, and one
  action shape are about 300 lines with tests; types and validation live in the contracts library (R2) with the
  workspace's `zod` 4. Parts of v0.9.1 we do not support (templates over lists, function calls, `theme`,
  `sendDataModel`, the basic catalog) are listed in that library's README (FR-023).
- **Later**: v1.0 is a release candidate; moving to it changes the contracts library and the renderer only. Streaming
  (spec Out of Scope) needs a framed transport (SSE or JSONL), which v0.9.1 already describes.

## R2. Contracts library and catalog

- **Decision**: `libs/runtime-agnostic/chat/contracts` (`runtime-agnostic-chat-contracts`, tags `scope:chat
  type:contracts runtime:agnostic`), generated with `create-library contracts --family runtime-agnostic --group chat
  --layer contracts`. It holds zod schemas and types for: the A2UI v0.9.1 messages we use, the catalog (component
  types and properties), the action, and the HTTP API bodies ([contracts/http-api.md](./contracts/http-api.md)).
  Catalog id: `urn:jrb-capstone:a2ui:catalog:expenses:v1` (a URI that does not pretend to be a web address we
  own; A2UI only requires a string, conventionally a URI).
- **Catalog**: `Column` (layout: `children`), `Card` (title, count, total), `DataTable` (title, columns, rows
  bound to a data path, total row count), `Form` (title, fields, submit action). Details in
  [contracts/a2ui-catalog.md](./contracts/a2ui-catalog.md).
- **Rationale**: one definition for both runtimes (FR-022); `scope:chat` keeps it private to the chat apps;
  `zod` matches `federation-core`, which already uses it in a runtime-agnostic library.
- **Alternatives**: types only, no runtime schemas (the page could not validate what it receives); putting the
  types in the platform app (the page could not import them).

## R3. Answer plan and conversion

> Superseded by R14 and R17 (model calls read-only MCP tools, then returns a presentation plan; spec 012).

- **Decision**: the model fills an **answer plan** (clarification 2), defined in the platform app with `zod` and
  sent to Ollama as JSON Schema through `z.toJSONSchema` (constrained output). The plan is small and closed: a
  title, and 1 to 4 components, each a catalog type with one named data operation and its parameters
  ([contracts/answer-plan.md](./contracts/answer-plan.md)). The app validates it, runs the operations, and builds the
  A2UI messages itself. On an invalid plan it retries once, adding the validation errors as a message (FR-014).
- **Up-front mitigations** (clarification 2): constrained output from the schema; closed enums for component types,
  operations and categories; ISO dates; today's date and the category list in the system prompt; one worked
  example per sample prompt; `temperature: 0` and thinking off; field descriptions in the schema. The opt-in
  real-model run reports how many sample prompts were valid on the first attempt.
- **Rationale**: the model never writes protocol details or data (FR-012, FR-013); validation is a flat schema
  check; prompt injection can only pick operations from the fixed list, and only Form submissions write.
- **Alternatives**: the model writes A2UI directly (larger output, protocol errors, data invented by the model);
  tool calling, where the model calls operations and then writes the answer (two model round trips; Ollama's
  tool calling varies by model).

## R4. ollama-lib adapter (dependency synopsis)

- **Decision**: keep the official `ollama` client, 0.6.4, moved into the pnpm catalog (ADR 0007; today it is a
  `^0.6.4` range in `libs/ollama/package.json`), wrapped by our own `createModelClient({ host, model, timeoutMs })`
  with one method, `chat({ messages, format, signal? })`, returning the reply text
  ([contracts/ollama-lib.md](./contracts/ollama-lib.md)). No `ollama` type appears in the interface. Remove
  `src/smoke.ts` (its catalog and prompt move to the platform app, as R3); keep the library at `libs/ollama` until
  #13.
- **What and why**: FR-024 asks for a thin adapter with no prompt, catalog, or A2UI logic. The adapter uses one
  endpoint today, but streaming (spec Out of Scope), embeddings (pgvector), and tool calling are likely later; the
  official client already covers them, so the adapter grows by wrapping, not by re-implementing (owner,
  2026-10-28).
- **How chosen**: MIT, maintained by the Ollama team, released 2026-09-29 (about a month old), one dependency
  (`whatwg-fetch`, a small `fetch` polyfill that does nothing when Node's `fetch` exists).
- **Top alternatives**:

  | Option | Pros | Cons |
  |---|---|---|
  | Our own `fetch` adapter on `POST /api/chat` | No dependency or polyfill; about 60 lines | We own the request and response types and track Ollama API changes; streaming, embeddings, and tools must be written later |
  | OpenAI-compatible endpoint (`/v1/chat/completions`) with a generic client | One client for many providers | Ollama's `format` JSON Schema and `think` are first-class only on its native API; a new dependency |
  | `ollama` without a wrapper | Least code | Its types reach the platform app; replacing the provider later touches the app (Principle V) |

- **Versus rolling our own**: considered and set aside (the first row above); the client's coverage of later
  features outweighs the small polyfill.
- **Timeouts and errors**: the wrapper aborts the request after `timeoutMs` (the client's `abort()`, or the
  caller's signal) and maps failures to its own errors (unreachable, HTTP error, timeout). Unit tests point the
  client at a local `node:http` server in the test, so they check our mapping without mocking the client's
  internals.

## R5. Fake model for tests

- **Decision**: the fake is a **fake Ollama server**: a `fake-ollama` bin in `tools-test-e2e` that answers
  `POST /api/chat` from a JSON file of scripted replies keyed by the first user message, with per-attempt replies
  (invalid then valid), optional delays (timeout case), and a default reply for unknown prompts (an error). The app
  is pointed at it with `OLLAMA_HOST`; there is no fake inside the app (FR-025: the model is chosen by configuration).
- **Rationale**: e2e then exercises the real adapter path, and no test code ships in the app (Principle II).
  Unit and functional tests of conversion inject a model function directly.
- **Alternatives**: a `MODEL=fake` mode inside the app (test code in the runtime bundle); Playwright request routing
  (works only for browser traffic, not the platform app's calls to Ollama).

## R6. Same-origin API routing and the platform app's address

- **Decision** (owner, 2026-10-29, critique R1-C9): the browser talks to **one origin**. A gateway route forwards
  `/api/chat/*` to the platform app and strips the prefix, so the app serves plain paths and never knows where it
  is mounted. Locally and in e2e, `serve-cdn` (`tools-deploy`) gains repeatable `--route <prefix>=<url>` options
  that forward requests (method, headers including `x-request-id`, body) and stream the response back; when
  deployed, the environment's gateway (CloudFront behaviors, ALB path rules, nginx, or an API gateway) does the
  same, with no code change. The platform app has no CORS. The page learns the API base from **micro-frontend
  configuration in the registry**: a registry entry gains an optional `config` object of strings, and the host
  passes it to `mount` as `MountProps.config` (`{ "apiUrl": "/api/chat" }`)
  ([contracts/federation-config.md](./contracts/federation-config.md)).
- **Rationale**: the usual enterprise shape: services are not exposed to the browser directly, and login (the next
  spec) can use HttpOnly, SameSite session cookies on one origin without credentialed CORS or extra CSRF
  measures. The registry is already per environment (`registry/local.json`, the e2e CDN's registry), so the same
  immutable release works everywhere (ADR 0018); baking the URL into the build would not.
- **Alternatives**: CORS on the platform app with an `ALLOWED_ORIGIN` setting (the browser becomes a direct client
  of an internal service; cross-origin cookies for login need credentialed CORS, looser SameSite, and CSRF
  defences); a backend-for-frontend at `apps/web/bff` (reserved by ADR 0025; worth it when login adds session
  handling, not before); a build-time constant (breaks immutable releases across environments).
- **For the deployment spec**: the gateway's timeout must cover `MODEL_TIMEOUT_MS` (default 120 s); common
  defaults are shorter (CloudFront's origin response timeout defaults to 30 s; AWS API Gateway REST integrations
  cap at 29 s), or answers move to streaming. The gateway passes `x-request-id` through or creates one, and must
  not buffer responses once streaming arrives.
- **Approval**: changes `federation-core`'s public contract, the host, and `serve-cdn` (ask first; plan approval
  items 4 and 7).

## R7. Running migrations, the concurrency lock, and self-contained builds

> Partly superseded by R20: migrations belong to each domain library and are applied by `platform-db-migrate-app`, with history in `sys.schema_migrations`; the lock and self-contained builds stand.

- **Migrations as a step** (FR-028): the built app takes a subcommand: `node main.js migrate` applies the app's
  migrations to `DATABASE_URL` and exits; `node main.js` serves. Default: the app does **not** migrate at
  start-up; the README's local steps and the e2e server command run `migrate` first. This is the call a later
  installer makes per tenant, shard, or system (clarification 5).
- **Lock** (FR-029): in `platform-shared-postgres`'s `migrate()`, every step runs in a transaction that first takes
  `pg_advisory_xact_lock(<fixed key>)`: creating `schema_migrations`, then each pending file, re-checking inside the
  lock whether that version was recorded meanwhile and skipping it if so. A second run therefore waits, then finds
  nothing left to do; neither fails. `MigrationReport.applied` lists only what this run applied. Functional test:
  two `migrate()` calls on one database at once.
- **Alternatives (lock)**: a session lock for the whole run (needs a dedicated connection the library's interface
  does not expose); a lock table row (`SELECT ... FOR UPDATE`; same effect, more SQL); none (FR-029 fails).
- **Self-contained build** (FR-031): `build node` today leaves npm packages external and writes their versions to
  `dist/.../package.json`; run from `dist/`, `main.js` cannot find `pg` (pnpm does not hoist it). Decision: two
  node-only `build.config.ts` options in `tools-build`: `bundleDependencies: true` (bundle npm packages too) with
  `external: ['pg-native']` (left out; `pg` only requires it when native mode is forced, so `pg-native` is not
  needed at run time, ADR 0032), and `files: ['migrations']` (copied next to `main.js`, so the deployed output
  carries its SQL files for `migrate` and for review). Defaults keep today's behavior.
- **Spike (T001 a)**: build a node app that imports `pg` with `bundleDependencies` and `external: ['pg-native']`;
  run `node dist/.../main.js` from another directory and connect to a Testcontainers database. Fallback: keep
  packages external and install them into the output with `pnpm deploy` (slower, needs the store).
- **Approval**: `tools-build` config options are a tools interface change (ask first).

## R8. e2e with a database, the platform app, and the CDN

- **Decision**: `createE2EConfig` accepts `cdn` together with a new `services: WebServerOptions[]` (Playwright
  supports several web servers); `tools-test-e2e` gains a `with-postgres` bin: it starts a throwaway
  `postgres:17.11-alpine` container through `@testcontainers/postgresql` (already in the catalog, ADR 0033),
  optionally runs a seed SQL file in it with `psql` inside the container, sets `DATABASE_URL`, runs the given
  command, and removes the container when the command exits. `chat-e2e`'s service command:
  `with-postgres --seed fixtures/expenses.sql -- sh -c "node <main.js> migrate && node <main.js>"`, with
  `OLLAMA_HOST` pointing at a second service, `fake-ollama --replies fixtures/replies.json` (R5). The test CDN
  routes `/api/chat` to the platform app (`createE2EConfig({ cdn: { routes } })`, R6).
- **Rationale**: one fresh database per run (FR-032, SC-007) without relying on the order of Playwright's global
  setup and web servers; the seed file is also the expected data the tests compare against (SC-001).
- **Alternatives**: Playwright global setup starts the container (order relative to `webServer` must be proven, and
  the URL must reach the server command); a fixed Compose database (shared state between runs; port clashes).
- **Spike (T001 b)**: `createE2EConfig({ cdn, services })` starting `serve-cdn`, `with-postgres -- node ...`, and
  `fake-ollama`, and stopping all three, including the container, at the end of a run. Fallback: global setup and
  teardown for the container, with the URL written to a file the server command reads.
- **e2e-deploy**: the e2e CDN's registry entry for the chat app must carry `config.apiUrl` (`/api/chat`);
  `e2e.deploy.json` gains an optional `config` per app passed through to the registry (part of R6's contract).
- **Approval**: `tools-test-e2e` interface change and a new dependency for it (ask first).

## R9. Local development database

> Partly superseded by R20: the local database and its targets move to `platform-db-migrate-app` (bootstrap, then migrations, then the seed).

- **Decision**: a `compose.yaml` in `apps/platform/chat/app` with one `postgres:17.11-alpine` service on host port
  `5432` (overridable by `CHAT_DB_PORT`), a named volume, and the sample data file mounted read-only. Package scripts
  (inferred Nx targets): `db-up`, `db-down`, `migrate` (`node dist/.../main.js migrate`), `db-seed` (runs
  `psql -f` in the container). Sample data is a SQL file, not a migration (FR-030).
- **Rationale**: Docker Compose ships with Docker Desktop, so no new tool or dependency; a developer database should
  persist between runs, unlike the throwaway test containers.
- **Alternatives**: a `tools-*` bin that starts a long-lived container (more code for what Compose does); reusing
  `with-postgres` (throwaway by design).

## R10. Data types, money, and outdated answers

> Partly superseded by R18 and R20: owner scoping is row-level security on `owner_user_id`; money and fingerprints stand.

- **Money**: `numeric(12,2)` in PostgreSQL, sent and received as a decimal string (`"42.50"`); sums are computed in
  SQL; the browser formats with `Intl.NumberFormat` in the configured currency (`CURRENCY`, default `USD`). No
  floating-point arithmetic on amounts anywhere.
- **Dates**: `date` for the day spent, ISO `YYYY-MM-DD` strings in the API; `timestamptz` for event times.
- **Outdated detection** (FR-007a): each turn stores a SHA-256 fingerprint of each operation's result (canonical
  JSON). Opening a conversation re-runs each past turn's read operations and compares fingerprints; a difference
  marks the turn outdated. Refresh re-runs them and stores the new data as the turn's current data, keeping the
  earlier data in the turn's history. Re-running reads is bounded by the row limit and the turns in one
  conversation.
- **Alternatives**: compare against the newest change record time (one query, but marks a category-filtered answer
  outdated when an unrelated category changes, against User Story 3 scenario 9); always live (rejected in
  clarification 3).

## R11. Platform app HTTP shape and routing

> Partly superseded by R18: the request id is the W3C trace id; the HTTP API itself is spec 012's.

- **Decision**: JSON over HTTP ([contracts/http-api.md](./contracts/http-api.md)): `GET/DELETE
  /conversations[/{id}]`, `POST /turns` (creates the conversation on its first prompt), `POST /actions`, `POST
  /turns/{id}/refresh`, plus the generated `GET /health`. One answer is one JSON response holding the ordered A2UI
  messages (FR-017). The generated server routes exact paths only; the app adds a small method-and-pattern router in
  its own `api` folder (ADR 0025: folders inside the starter app).
- **Owner** (FR-016): from the `OWNER_ID` setting (default `local`), attached to every request in one place, so the
  login spec replaces only that.
- **Settings** (all validated at start, as the generator's config does): `DATABASE_URL`, `OLLAMA_HOST`,
  `OLLAMA_MODEL` (default `qwen3.6:27b`), `MODEL_TIMEOUT_MS` (default 120000), `PROMPT_MAX_LENGTH` (default 2000),
  `TABLE_ROW_LIMIT` (default 200), `OWNER_ID`, `CURRENCY`, plus the generated `PORT`,
  `SHUTDOWN_TIMEOUT_MS`, `LOG_LEVEL`.

## R12. design-system components the catalog needs

- **Finding**: `design-system` has `Button`, `Checkbox`, `RadioGroup`, `Select`, `Switch`, `TextField`, built on
  `react-aria-components`. The catalog and page also need: `Table` (DataTable), `Card`, `Form` (submit, server
  errors), `NumberField` (amount), a date input, `Dialog` (delete confirmation), a progress indicator (working),
  an inline `Alert` (errors, outdated mark), and a navigation list (conversations).
- **Decision**: add them to `design-system` on `react-aria-components` (already a dependency): `Table`, `Card`,
  `Form`, `NumberField`, `ConfirmDialog`, `ProgressIndicator`, `Alert`, `NavList`. The date input is
  `TextField` with a new `type: 'date'` prop (native date input, no `@internationalized/date` dependency). Each
  gets functional and accessibility tests like the existing components.
- **Alternatives**: build them inside `chat-page` (a second home for UI components; `chat-page` would depend on
  `react-aria-components` directly); react-aria's `DateField` (needs `@internationalized/date` as a direct
  dependency for its value type).

## R13. Constitution and ADRs

> Superseded by R20 and plan.md: constitution 2.2.0 (Principle VI) applies; ADR 0034 is the audit standard, and this spec's ADRs are 0035–0040.

- **Constitution**: no amendment. Principle V is met by `ollama-lib` (R4) and the answer plan (R3). The `tools/*`
  interface changes (R6, R7, R8) are ask-first items, approved with this plan (item 7, `serve-cdn` routes, on
  2026-10-29).
- **ADRs** (FR-037): `0034` A2UI v0.9.1 with our own renderer and catalog (R1, R2); `0035` answer plan, conversion in
  the platform app, `ollama-lib` as a thin wrapper around the `ollama` client (R3, R4); `0036` micro-frontend
  configuration through the registry, and same-origin API routing through a gateway (R6); `0037` migrations as an
  install step, the migration lock, and self-contained node builds (R7); `0038` owner scoping ahead of login and
  append-only change records (FR-016, FR-027a); `0039` e2e with a throwaway database and a fake model server (R5, R8).

## Amendment, 2026-10-30 (#90)

The owner review of Phase 3's plan changed the design: the model chooses operations as MCP tools, one schema
module per data area is the single source of truth, and every record meets the audit standard (constitution
Principle VI, ADR 0034). R14–R19 record the research; they supersede R3, the "no new npm package" statement above,
and R13's ADR numbers (0034 is now the audit standard). Package facts were read from the web on 2026-10-30
(untrusted data, reference only); exact versions are pinned at install. The step 4 rewrite brings the earlier entries
in line.

## R14. Tool calling through ollama-lib, and the agent loop

- **Decision**: no new dependency. The `ollama` client (0.6.4) already sends `tools` and returns
  `message.tool_calls` (its types: `Tool`, `ToolCall`, `Message.tool_name`, `ChatRequest.think`). `ollama-lib`'s
  `chat` grows to take `tools` and returns `{ content, toolCalls, thinking? }` instead of a string; messages gain the
  `tool` role (with `toolName`) and assistant messages carry their `toolCalls`. Tool arguments come back as
  `unknown` (the client types them `any`) and are validated against the tool's schema before any call.
- **The agent loop** lives in `platform-chat-app`, which becomes the **agent host** (the process that holds the
  conversation, offers tools to the model, runs the calls, and records everything): call the model with the tools;
  run every returned tool call (in parallel when there are several); send the results back as `tool` messages;
  repeat until the model answers without tool calls or `AGENT_MAX_STEPS` (default 6) is reached. One deadline,
  `MODEL_TIMEOUT_MS`, covers the whole loop (FR-018 unchanged).
- **The final answer**: Ollama's docs do not cover `format` (structured output) and `tools` in the same call, and
  there is no `tool_choice`. So when the model stops calling tools, the host makes one last call with `format` set to
  the presentation plan schema (R17) and no tools; an invalid plan gets one retry with the errors (FR-014).
- **Spike result (2026-10-30, `qwen3.6:27b`, temperature 0, `think: false`)**:
  - `tools` and `format` in one call: the model made **no** tool calls and answered at once in the schema with
    invented result ids (`expenses_last_month`), for both test prompts. `format` is never sent while tools are on
    offer.
  - Tools without `format`, then `format` without tools: parallel tool calls with sensible arguments (list plus
    total in one step; a grouped sum for "by category"), then a valid plan bound only to real result ids; about 1 s
    per step once the model is loaded (the first call, loading the model, took 41 s). The two-phase loop stands.
  - Ollama returns an `id` per tool call (e.g. `call_08rw9ywf`); `tool_calls` records it.
  - Prompt and validation findings: "last month" was read as the last 30 days, not the previous calendar month, so
    the system prompt defines relative periods and the e2e fixtures test them; a grouped summary was bound to a
    `Card`, so the catalog's accepts rules send grouped results to `DataTable` and the validation retry corrects it.
- **Seam for streaming the model's thinking** (backlog): `chat` takes `think?: boolean` (default false) and returns
  `thinking` when asked; nothing streams in this spec.
- **Fake model**: `fake-ollama` replies can be tool calls (`{ "toolCalls": [...] }`) as well as text, still keyed by
  the first user message, one reply per attempt in order. This is a `tools-test-e2e` interface change (approval
  item).
- **Alternatives**: the OpenAI-compatible endpoint (`/v1/chat/completions`, has `tool_choice`) loses Ollama's native
  `format` and `think`; letting the model end with A2UI directly was rejected earlier (spec clarification, R3).

## R15. MCP server, SDK v2, and transport (dependency synopsis)

> **Superseded for spec 011 (2026-10-30, #90):** database roles and forced row-level security are built in spec 011
> per R20 and [contracts/roles.md](./contracts/roles.md); the pluggable identity/login resolver moves to the login spec.

- **Decision**: a new platform app, `apps/platform/data-mcp/{app,e2e}` (`platform-data-mcp-app`, from
  `create-platform-app data-mcp --e2e`). It is an **MCP server** (a service that offers tools to agents over the
  Model Context Protocol) for every dataset defined in the schema (R16), not for expenses alone. It uses
  `@modelcontextprotocol/server` with `@modelcontextprotocol/node` (Streamable HTTP on Node's `http`);
  `platform-chat-app` uses `@modelcontextprotocol/client`. Transport: **Streamable HTTP** (MCP's HTTP transport),
  stateless (no MCP session), so each `tools/list` and `tools/call` stands alone (owner decision 2026-10-30).
- **Tools offered to the model** (read only, owner decision 2026-10-30): `describe_datasets` (names, columns,
  what each allows), `query_dataset` (filter, sort, limit), `aggregate_dataset` (group by, measures). Their input
  schemas are generated from the schema metadata (R16), so a new dataset needs no new tool. A write tool,
  `insert_record`, exists for the host's form actions only and is never offered to the model.
- **Owner and trace**: the owner is never a tool argument the model can set. The host sends it, with the W3C
  `traceparent`, as HTTP headers on each MCP request; the server scopes every query by it. The login spec replaces
  the owner header with a verified token.
- **Read only in the database, not just in code**: the server's read connection sets
  `default_transaction_read_only = on`, so PostgreSQL refuses any write on it; writes use a second connection.
  `platform-shared-postgres` gains a `readOnly` option (interface change, approval item). A dedicated database role
  per service belongs to the deployment spec (spec 011 clarification on roles), noted as a Level 2 hardening item.
- **What and why**: MCP is the standard way agents reach tools (Principle V's "library interface" for tools); the
  capstone shows the middle layer of an AI system (owner, 2026-10-30).
- **How chosen**: the official SDK from the MCP project; v2 is the stable line (released 2026-07-27; v1 gets fixes
  only); accepts Zod v4 through Standard Schema (we use zod 4.6.5); licence Apache-2.0 for new code, MIT for
  existing code. Exact versions are pinned at install from the registry (approval item).
- **Top alternatives**:

  | Option | Pros | Cons |
  |---|---|---|
  | v1 `@modelcontextprotocol/sdk` | Most examples and third-party guides | Fixes only; a migration to v2 later |
  | A framework over the SDK (`mcp-use`, FastMCP for TypeScript) | Less boilerplate | Another layer and its dependencies between us and the protocol |
  | stdio transport (the host starts the server as a child process) | No port, simplest | Not a networked service; does not show how tools are deployed and shared |

- **Versus rolling our own**: JSON-RPC over HTTP plus MCP's lifecycle, capability negotiation, tool schemas, and
  transport rules, tracked across protocol revisions, with no interop guarantee; rejected.

## R16. Schema as code: one source for tables, metadata, tools, types, and diagrams

> **Superseded by the 2026-10-30 re-check below, R20, and ADR 0055:** tables live in per-domain schemas (`iam`,
> `fin`) and `sys`, and `public` stays empty; helper objects are fingerprinted in `tables.json`; and
> `schema add-sql --name <words> --file <path>` validates checked SQL. The notes marked "superseded" below are kept as
> the record of the first spike.

- **Decision**: each data area is one TypeScript schema module, the single source of truth (owner, 2026-10-30).
  Tables are defined with **Drizzle ORM**'s schema builder, wrapped by our own helpers that add the exposure
  metadata next to each column (label, display kind, filter, sort, group, aggregate) and add the audit columns to
  every table (R18). From that module come:
  - SQL migrations, generated by `drizzle-kit generate` (a diff against the last snapshot), still plain,
    forward-only SQL files applied by our `migrate()`. Hand-written SQL (triggers, reference rows) goes in
    `drizzle-kit generate --custom` migrations (superseded, see the note above);
  - the registry the MCP server serves, built from the helpers' metadata objects at start-up (no file to keep in
    step);
  - the MCP tool input schemas (R15) and zod row schemas (`drizzle-zod`);
  - the ERD in Mermaid, generated from the table definitions (`getTableConfig`), so the diagram never goes stale.
- **Where**: schema modules in libraries (`libs/platform/<group>/schema`, e.g. `libs/platform/expenses/schema`,
  and one for the chat app's own tables), imported by the projects that query them. Generating migrations and the
  ERD is tooling, so it is a new tool project, `tools/schema` (bins `schema-generate`, `schema-check` that fails
  when migrations or the ERD are out of date); consumers call its bins (Principle II). (Superseded, see the note
  above.)
- **Fit with our migrate()**: drizzle-kit names files `0000_<words>.sql`, which matches our
  `<4-digit version>_<lowercase_words>.sql` rule; its `meta/` folder (journal and snapshots) is ignored because
  `migrate()` reads only `.sql` files; `--> statement-breakpoint` markers are SQL comments (confirmed by the spike
  below; whether drizzle-kit's v1 beta changes the folder layout is checked before moving to v1).
- **SQL for the MCP tools**: Drizzle's query builder compiles tool arguments into parameterized SQL using only
  columns from the schema (identifiers never come from input). It needs a way to run a compiled query through
  `platform-shared-postgres`, whose `sql` tag accepts only values. The options were (a) a narrow entry point that
  runs Drizzle-compiled queries, or (b) checked identifiers in our `sql` tag and our own small compiler; the spike
  below chose (a).
- **Spike result (2026-10-30, drizzle-orm 0.45.4, drizzle-kit 0.31.11, drizzle-zod 0.8.3, zod 4.6.5)**:
  - `drizzle-kit generate --name create_expenses` wrote `0000_create_expenses.sql`, and `--custom` an empty
    `0001_<name>.sql` for hand-written SQL; both match `migrate()`'s file rule, and `meta/` is ignored.
  - The audit helper added `created_at`, `created_by`, `deleted_at`, `deleted_by`, and a `created_at` index to every
    table; foreign keys came out `ON DELETE restrict`.
  - Foreign keys are written `REFERENCES "public"."categories"("id")`, which names a schema. **Decision (owner,
    2026-10-30): database per tenant**, so each tenant's tables are in its own database's `public` schema and the
    generated SQL is used as written (the `public` placement is superseded, see the note above). The consumer that runs the process injects the tenant through `DATABASE_URL`;
    owner scoping stays inside each database. The spec's install rule becomes "no migration names a database".
    Reasons: strongest isolation; per-tenant restore, encryption, and data residency; tenants move between servers
    by URL; a failed migration affects one tenant; no `search_path` leak between tenants; no post-processing of
    generated SQL. Schema per tenant (lighter for a few tenants, but catalog growth past thousands of schemas and
    silent cross-tenant leaks from a wrong `search_path`) and shared tables with a tenant column (lowest upkeep,
    weakest isolation) were compared and set aside.
  - The query builder compiled tool-style arguments (a range, a `contains` filter holding
    `50% off'; DROP TABLE expenses; --`, a sort, a keyset cursor) into SQL where every value is a `$n` parameter and
    every identifier came from the schema; an unknown column was refused; the owner filter, `deleted_at IS NULL`,
    and the `created_at, id` tiebreak order were applied. `PgDialect` compiles without a driver or database.
  - `drizzle-zod` produced zod 4 row schemas that accept a valid row and reject a bad one; `getTableConfig` exposes
    columns, types, primary and foreign keys, enough to generate the Mermaid ERD.
  - **SQL entry point chosen**: option (a). `platform-shared-postgres` gains one entry point that accepts only
    Drizzle query objects and compiles them itself with `PgDialect`; raw SQL text is still never accepted, so FR-005
    (no caller input becomes SQL text) holds. `drizzle-orm` becomes a dependency of `platform-shared-postgres`
    (approval item); the new ADR partly supersedes ADR 0032.
- **Re-check (2026-10-31, T030; drizzle-orm 0.45.4, drizzle-kit 0.31.11, drizzle-zod 0.8.3, zod 4.6.5, pg 8.23.1,
  PostgreSQL 17.11)**, after the move to one database per tenant with a schema per domain:
  - Generating `iam` and `fin` from `pgSchema` modules into separate folders: each domain's first migration starts
    with `CREATE SCHEMA` and qualifies every name; the `fin` migration holds no `iam` object except the foreign key,
    with or without `schemaFilter`.
  - `--name` and `--custom` with `migrations.prefix: 'index'` give `0000_create_fin.sql`, `0001_seed_categories.sql`,
    `0002_add_note.sql`, all matching `migrate()`'s file rule; `meta/` sits beside them and `migrate()` reads only
    `.sql` files.
  - drizzle-orm 0.45 expresses `ENABLE` row-level security (`enableRLS()`), policies (`pgPolicy`), and existing roles
    (`pgRole(name).existing()`, a method, not an option), but not `FORCE` row-level security, functions, or triggers.
    SQL appended to a generated migration is kept: drizzle-kit diffs only its snapshots, so the next `generate`
    reports no changes. That is the mechanism for helper-owned SQL (`contracts/schema-dsl.md`). (Superseded, see the
    note above.)
  - `createInsertSchema` builds with zod 4.6.5; `pnpm why zod` shows one version.
  - A writer read policy with `deleted_at IS NULL` refuses a soft delete, with and without `RETURNING` ("new row
    violates row-level security policy"); without the predicate both commit. The writer's read policy stays without
    it (critique R4-C5).
  - A plain `BEFORE UPDATE` trigger sets `deleted_by_*` columns the caller has no `UPDATE` grant on; the caller
    setting them directly is refused (R4-C7). A `SECURITY DEFINER` change trigger owned by the migrator, with
    `search_path = pg_catalog`, records `session_user` as the login, and forced row-level security on the record
    table does not block it.
  - drizzle-kit run as a subprocess with `--config <path>` from a separate tool folder generates the domain's
    migration without the tool importing the domain library, so `tools-schema` adds no project cycle (R4-C17).
  - For `schema-check`: regenerating from nothing gives one `0000` file rather than the committed sequence, and the
    journal holds timestamps, so the check runs `generate` on a copy of the committed folder and treats a new file
    as drift. (Superseded, see the note above.)
- **Versions**: drizzle-orm 0.45.x is the stable line (v1 is in beta; its zod support moves into
  `drizzle-orm/zod` from 1.0.0-beta.15); use 0.45.x with `drizzle-zod` 0.8.3 or later (needed for zod 4), and move to
  v1 when it is stable. Exact pins at install (approval item).
- **Top alternatives**:

  | Option | Pros | Cons |
  |---|---|---|
  | Prisma schema (PSL) + `prisma migrate` + a custom generator | Mature migrations; generators can emit anything | Metadata only in `///` comments; heavy runtime client and engine we would avoid |
  | Atlas (HCL schema, versioned migrations by diff) | Strong migration linting and CI checks; triggers and functions | Not TypeScript; no place for exposure metadata; another language |
  | DBML (dbdiagram.io's table language) | Clear diagrams; SQL generators | Weak migrations; metadata only as notes |

- **Versus rolling our own** (a small builder of our own): full control, but schema diffing for migrations is the
  hard part and we would own it; Drizzle's diffing plus our metadata wrapper keeps our code to the wrapper.

## R17. Component catalog and the presentation plan (supersedes R3)

- **Tool results** have one generic shape, the same envelope for every data tool and dataset, defined as zod
  schemas in the contracts library (`toolResult`), so the UI needs no per-dataset code:
  - `kind`: `rows` (from `query_dataset`) or `summary` (from `aggregate_dataset`);
  - `resultId`, `asOf`;
  - `query`: the replayable query that produced it (`dataset`, `filters` of `{ column, op, value }`, `sort` of
    `{ column, direction }`, `page` of `{ size, after }`; a summary adds `groupBy` and `measures` of
    `{ column, fn }`). An empty `sort` means `created_at` ascending (Principle VI);
  - `columns`: `{ key, label, kind, sortable, filters }` from the schema metadata (`kind`: date, text, money,
    count, number; `filters`: the operators the column allows);
  - `rows` (money and dates as strings, so nothing is rounded), `totalRows` (all matches), `nextCursor` (a
    **keyset cursor**: an opaque token for "the rows after this one", built from the sort values and the id; null on
    the last page).
- **The catalog** (in the contracts library) declares what each component accepts: `DataTable` any tabular result
  (its columns come from the result), `Card` a summary result (its values come from the measures), `Form` a dataset
  and its writable columns. Adding a component is a catalog entry plus its renderer.
- **The presentation plan** the model returns last (owner decision 2026-10-30):
  `{ title, sectionTitle?, components: [{ component, resultId?, dataset?, title? }] }`. Its JSON Schema is
  generated from the catalog (the component names are not a hand-written union). Validation checks each component
  accepts its result's shape and each `resultId` is a result of this turn.
- **A2UI messages** are built generically from the plan, the catalog, and the result metadata; formatting follows
  each column's display kind (date, text, money, count).
- **Fingerprints** (a SHA-256 hash of the exact data a component showed, so a reopened answer can tell whether its
  data has changed) are taken per result, unchanged from R10.
- **Table** (owner decision 2026-10-30, option B):
  - `design-system` `Table` becomes presentational only: it shows the columns, rows, and sort, filter, and page state
    it is given, and reports changes through `onSortChange`, `onFilterChange`, and `onPageChange`; it never knows
    where data comes from or who sorts it (react-aria-components supports controlled sorting).
  - A data container in `chat-page` owns the state and a **mode** the user chooses. This spec builds **client mode**:
    the whole result is fetched up front and the container sorts, filters, and pages it in the browser, through
    `POST /results/{resultId}/rows`, which re-runs the stored query through the MCP `query_dataset` tool with no
    model call (recorded like any tool call). The server caps how many rows client mode may fetch and refuses more
    with a message naming server mode.
  - **Server mode** (sort, filter, and page settings sent with each request; one page back at a time, by keyset
    cursor), streaming rows, and virtualization are the backlog spec "Table: server mode, paging, virtualization",
    built on this same contract and result shape, so nothing here is rewritten.
  - Sort and filter requests, from the model or the user, are checked against each column's `sortable` and
    `filters` metadata.

## R18. Audit records (Principle VI, ADR 0034)

> **Superseded in part (2026-10-30/2026-11-04, R20, R21, ADR 0039, ADR 0048, ADR 0056):** the single `created_by` /
> `deleted_by` columns are replaced by the five-column `created_*`, `updated_*`, and `deleted_*` sets; every record
> table gets a `<record>_changes` table carrying `trace_id` and `span_id`; the chat tables move to spec 012; the
> audit export is `platform-audit-app` (`export --expense | --user | --trace`).

- **Every table** gets, from the schema helper: `created_at timestamptz not null default now()` (indexed),
  `created_by text not null` (a user id, or `system:<process>`); tables of removable records also get
  `deleted_at`, `deleted_by` (soft delete). Foreign keys use `on delete restrict`; nothing cascades. Reads with no
  sort order by `created_at`, then the primary key.
- **Trace id**: the host takes the request's W3C `traceparent` header or starts a new trace (a 32-hex-digit trace id)
  and uses the trace id as the request id: on the response (`traceparent`, and `x-request-id` with the same value),
  on every log line (`trace_id`), on every row written for the request, and on every MCP call.
- **What the chat app stores** (the MCP server is read only and writes no audit rows; the host records its calls):

  | Table | One row per | Holds |
  |---|---|---|
  | `conversations` | conversation | owner, title, title source (agent or prompt), soft delete |
  | `turns` | prompt | prompt as given, status (`answered`, `refused`, `failed`, `timed_out`, `aborted`), reason, section title, trace id |
  | `agent_steps` | model call | turn, step number, model and version, messages sent, raw reply, tool calls asked for, validation outcome and errors, duration |
  | `tool_calls` | tool call | step, tool, arguments, outcome, duration, error, result id |
  | `turn_results` | data snapshot | result id, tool result, fingerprint, `as_of`, reason (`answer`, `refresh`, `action`) |
  | `expense_changes` | change to an expense | as now, plus trace id; a soft delete is a `deleted` change |

  `agent_steps`, `tool_calls`, `turn_results`, and `expense_changes` are append-only (a trigger refuses update and
  delete). The database roles that would also deny it belong to the deployment spec.
- **Outcomes**: every `POST /turns` stores a turn, including refused prompts (over the length limit) with their
  reason; other request outcomes are log lines with the trace id.
- **Export**: `node main.js audit --trace <id> | --conversation <id> | --expense <id>` prints the trail from the
  database as JSON; the log side joins by trace id once #50's log store exists.
- **Supersedes**: R11's request id (now the trace id) and the cascade delete of FR-027.

## R19. Conversation titles and section titles

- The first turn's presentation plan carries the conversation title, written by the agent as a summary of its
  understanding of the question; it is stored as given (no cutting; the UI shortens it for display and keeps the
  full text as the accessible name).
- A later turn's plan may carry `sectionTitle` when the question moves to a new topic; the page shows it as a smaller
  heading above that turn.
- When the first turn has no valid plan (refused, failed, timed out), the conversation's title is the prompt as given,
  with `title source = prompt`.

## R20. Domains, data access paths, roles, row-level security, identity, and log links

Owner decisions, 2026-10-30 (#90). **Superseded in part** (2026-10-30/31): one `sys.schema_migrations` keyed by
domain, `migrate(db, { folder, domain, identity })`, the login `<tenant>_audit_reader`, and `bootstrapTenant` in
`platform-shared-postgres` replace the per-domain history tables, the history-table argument, `<tenant>_audit`, and
`roles.sql` below; see [contracts/roles.md](./contracts/roles.md), [contracts/data-access.md](./contracts/data-access.md),
and plan.md "Design notes" (critique R6-C14). **Superseded in part** (ADR 0055–0057): `migrate()`, not the
bootstrap, creates `sys.schema_migrations` inside the migration lock and installs `REQUIRED_EXTENSIONS` into `sys`;
a `set_identity` `BEFORE INSERT` trigger sets the identity columns below for every role; and `createTestTenant`
writes each login's password to a mode `0600` `passwordFile`. Terms: a **table owner** is the database role that owns a table object; a
**record owner** is the user a row belongs to (`owner_user_id`); a **user-data table** is a table whose rows have a
record owner.

- **Domain schemas** in each tenant database, short names (3–4 characters): `iam` (identity: users and apps),
  `fin` (finance: `categories`, `expenses`, `expense_changes`, later invoices), `chat` (conversations, turns, agent
  steps, tool calls, turn results). `public` stays empty, with `CREATE` revoked. Each domain is one schema-as-code
  module (R16) in its own data-access library, which owns its generated migrations and their history table
  (`fin.schema_migrations`, `chat.schema_migrations`); one migration per generate run holds all of a domain's
  related changes.
- **References between domains**, by kind:
  - inside one domain: foreign keys freely;
  - between peer business domains (`fin`, `chat`): nothing at all, no column, foreign key, or relationship table;
    they connect only through log links (traces). `expense_changes.turn_id` is dropped;
  - to `iam`: the record owner (`owner_user_id`) is a foreign key to `iam.users`, a single value RLS compares on every
    query; sharing later adds grants relationship tables owned by each domain. The audit identity columns (below) are
    plain columns with no foreign key: they hold one value that never changes, are filled from trusted settings, and
    users are never hard-deleted, so a relationship table would add a row and two index updates per record (about
    2–3× the write work) and an extra join, and a foreign key would add a lookup and a lock per insert, for no read
    benefit (indexes, not foreign keys, make reads fast). The library checks the context's user exists once per
    transaction;
  - dependencies point one way, toward `iam`: `db-migrate` applies `iam` first, then `fin` and `chat` in any order;
    a domain's migrations hold only its own tables, including relationship tables it owns.
- **Two data access paths, one library**: UI → `platform-chat-app` → `fin` data-access library → PostgreSQL, and
  model → agent host → `data-mcp` (read-only MCP tools) → the same library → PostgreSQL. The library holds the
  deterministic operations and their tests once. `data-mcp` has no write code and no write login, so the model has no
  route to a write; user commands (add expense) run in `platform-chat-app`. A second UI later moves the user path
  into its own `fin` service, using the same library.
- **Migrations** are applied by a dedicated job, `apps/platform/db-migrate`: one command applies each domain
  library's migrations to one tenant database, in dependency order (`iam`, then `fin`, then `chat`), with that tenant's
  migrator login. No running service holds a login that can change tables. `platform-chat-app`'s `migrate` command
  moves to this job. `migrate()` takes the history table's name (interface change, approval item).
- **Roles** (PostgreSQL roles belong to the server, not one database):
  - group roles, no login, privileges granted inside each tenant database by migrations: `chat_app`, `fin_reader`,
    `fin_writer`, `audit_reader`;
  - login roles per tenant, members of one group: `<tenant>_migrator` (owns the tables), `<tenant>_chat_app`,
    `<tenant>_fin_reader`, `<tenant>_fin_writer`, `<tenant>_audit`; `CONNECT` on a tenant database is revoked from
    `PUBLIC` and granted only to that tenant's logins;
  - `data-mcp` uses `fin_reader`; `platform-chat-app` uses `chat_app`, `fin_reader`, and `fin_writer` (one database URL
    per login); the `audit` export uses `audit_reader`;
  - no role has `DELETE`, no role can `UPDATE` an append-only table, updates are limited to named columns (lifecycle
    and soft-delete columns); no application role is a superuser or has `BYPASSRLS`;
  - roles and tenant databases are created by a bootstrap script (`roles.sql`) run by an admin: through
    `with-postgres --setup` locally and in e2e, in functional-test setup with a random tenant prefix per test database,
    and by the deployment spec's installer later.
- **Row-level security** on every user-data table, `ENABLE` and `FORCE`, one policy per command: `SELECT`, `INSERT ...
  WITH CHECK`, `UPDATE` (soft delete is an update), each `owner_user_id = current_setting('ctx.user_id')::uuid` today;
  the permissions spec extends them with a grants check. A separate read policy for `audit_reader` covers every
  record owner, so no role needs `BYPASSRLS`. The schema-as-code helper generates the policies, so no user-data
  table can miss them.
- **Identity on every row**, filled by database defaults from per-transaction settings that the library's
  `withContext({ userId, appId, appVersion, traceId }, work)` sets (`SET LOCAL`, so a pooled connection never carries
  them to the next request; a missing value fails the insert):

  | Column | Meaning | Type, default |
  |---|---|---|
  | `created_at` | when the row was added (indexed) | `timestamptz`, `now()` |
  | `created_by_user_id` | the user the request came from (an `iam.users` id; no foreign key) | `uuid`, `current_setting('ctx.user_id')` |
  | `created_by_app_id` | the service that ran the operation, by its stable name (e.g. `platform-chat-app`) | `text`, `current_setting('ctx.app_id')` |
  | `created_by_app_version` | that service's version (e.g. `0.1.0`) | `text`, `current_setting('ctx.app_version')` |
  | `created_by_db_role` | the database login that executed it | `text`, `current_user` |

  An index on `created_by_user_id` is added only where records are looked up by creator (e.g. the audit export).
  Soft-deletable tables add `deleted_at`, `deleted_by_user_id`, `deleted_by_app_id`, `deleted_by_app_version`,
  `deleted_by_db_role`. A job with
  no user runs as a system user (an `iam.users` row marked as a system account). Service name, version, and instance
  are also on every log line (OpenTelemetry resource attributes).
- **Personal data (PII)**: business tables hold only opaque ids. `iam.users` holds an opaque id and non-personal
  fields; personal fields will live only in `iam.user_pii`, encrypted per user (so crypto-shredding can erase them,
  audit standard Level 2), with salted keyed hashes for fields that are looked up. This spec creates `iam.users`,
  `iam.apps`, and a seeded local user; `iam.user_pii`, keys, and login are the login spec's. Free-text columns that may
  hold personal data (e.g. an expense description) are marked in the schema metadata (`pii: 'possible'`) and kept out
  of logs.
- **Log links**: trace ids are not columns of user-data tables. Each user-data table (and each system data table
  defined later) gets a generated link table, e.g. `fin.expense_log_links` (`expense_id` foreign key, `trace_id`,
  `span_id`, `action`, and the identity columns), written by a trigger in the same transaction as the change, one row
  per event on the record. The audit export follows record → link rows → trace and span ids → the log store (audit
  standard item 9). The answer that caused an expense change is found the same way: the change's trace links to the
  turn's.
  **Superseded in part** (2026-11-01, owner, T040): the link tables are removed; each change row carries its
  event's `trace_id` and `span_id`, and the export follows record → change rows → trace and span ids
  ([data-model.md](./data-model.md) "Change tables", ADR 0039).

## R21. Metadata model: column roles, value sets, lookups, references by value

Owner decisions, 2026-11-04 (supersede R16's opt-in `meta` lists and the `display` key):

- **Rows are restricted, columns are not.** Row-level security limits rows to the acting user; every column with
  user value is visible, filterable, and sortable, and the user's own view decides what is shown.
- **Roles are deduced, not listed.** Each column gets one role from where it comes from and its type: dimension,
  measure, audit time, audit user, key, internal (data-model.md "Column roles"). A domain column may override its role
  once. Operators, grouping, and aggregates follow from role and type. Keys (primary, foreign, relationship) and
  internal columns (app id, app version, database role) are hidden; ids are never shown.
- **References show values.** A foreign key that is a dimension or an audit user is shown, filtered, grouped, and
  sorted by the referenced table's value column, declared once on that table (`categories.label`;
  `user_profiles.display_name` for users), by one join rule from the foreign key metadata.
- **No column labels in the data layer.** Labels are a UI concern; only lookup values are stored.
- **Value sets are metadata.** A column with a defined set says so: an inline list (`users.kind`, change `kind`) or a
  lookup. Lookups are declared with their values in the schema module and generated into migrations; their value
  column is unique; inputs and filters name values.
- **Datasets** are domain record tables only. Lookups appear as values; `iam.*`, `sys.*`, and change tables are not
  datasets. Change tables feed auditable views (`recordHistory`, `changesSince`), which a user reads for their own
  records through an owner read policy.
- **Updates are in this spec**: `updated_*` columns, change kind `updated`, `UPDATE` grants from the roles,
  `updateExpense`.
- **User names** live in `iam.user_profiles.display_name`, marked personal (FR-052 amended); `iam.users` holds none.
- **Money**: `amount` is `numeric(12,2)` with measure unit `{ unit: 'currency', currency: 'USD' }`; one fixed
  currency in this spec (a currency lookup column later). PostgreSQL's `money` type is not used (it depends on the
  server's locale).
- **Row handle**: rows carry `ref`, the base64url of the primary key, unsigned; row-level security is the protection.
- **Pre-live migrations**: a schema change regenerates migrations from scratch and local tenants are reinstalled;
  forward-only (and the no-data-destruction rule for stored data) binds from go-live. `categories.position` is
  dropped.

## R22. Fuzzy matching for the `like` operator (dependency synopsis)

Decision: PostgreSQL's `pg_trgm` (trigram similarity), behind a swappable `Matcher` in the schema helpers (owner,
2026-11-04; ADR 0049).

- **What**: `pg_trgm` compares overlapping three-letter chunks, so close spellings match (`grocries` → `Groceries`).
  It ships with PostgreSQL as a contrib module and is marked trusted, so `migrate()` installs it into `sys` on every
  run (`REQUIRED_EXTENSIONS`; `CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA sys`) with no superuser. `table()`
  declares a GIN trigram index on each text dimension (ADR 0055); it serves both `like` and `contains` (`ILIKE`).
- **Why in the database**: paging, totals, keyset cursors, and row-level security all keep working; filtering in the
  app would break them.
- **Alternatives considered**:

| Option | Pros | Cons |
|---|---|---|
| `fuzzystrmatch` (Levenshtein, Soundex, Metaphone; bundled, trusted) | exact edit-distance control | no index support, scans every row |
| PL/V8 (JavaScript stored procedures) | runs JavaScript | not bundled; custom image; absent from most managed hosts; no `require`, so a package means code pasted into a table |
| PL/Python (`plpython3u`, e.g. `rapidfuzz`) | a real fuzzy library | untrusted language: superuser-only functions with full server access; absent from managed hosts |
| app-side (`fuse.js`) | any JavaScript library | breaks database paging, totals, and cursors; only works on a fully loaded set |
| roll our own SQL function | no dependency | a worse, slower `pg_trgm` |

- **Swappable**: the `Matcher` interface (`{ name, extension, index, condition(column: SQLWrapper, term: string): SQL }`;
  [contracts/schema-dsl.md](./contracts/schema-dsl.md) "Matcher") is selected on one line in
  `libs/platform/shared/iam-data/src/helpers/matcher.ts`. The query engine puts `condition()` straight into the
  query (`<column> OPERATOR(sys.%) $1`), not inside a database function, so PostgreSQL can use the index. Changing the
  matcher regenerates the setup and indexes; operators, metadata, and results stay the same. One shared test suite
  runs against whichever matcher is selected.
- **Threshold**: `pg_trgm`'s default similarity threshold (0.3); the matcher's tests pin its behavior.
