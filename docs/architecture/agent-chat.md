# Agent chat architecture

Amended 2026-10-30 (#90). Spec 011, [Data foundations for the agent](../../specs/011-agent-chat-app/spec.md), builds
the data layer; spec 012, [Agent chat on MCP](../../specs/012-agent-chat-mcp/spec.md), builds the chat page, the agent
host, and the model's tools on it. Decisions: ADRs [0035](../adr/0035-schema-as-code.md) to
[0042](../adr/0042-generic-results-and-presentational-table.md), [0043](../adr/0043-secrets-injected-as-files.md)
(superseded by [0089](../adr/0089-secrets-off-the-file-system.md)),
[0046](../adr/0046-schema-sync-names-migrations.md), [0048](../adr/0048-column-roles-and-value-resolution.md),
[0049](../adr/0049-swappable-fuzzy-matcher.md), [0055](../adr/0055-helper-objects-keyed-and-fingerprinted.md),
[0056](../adr/0056-records-updated-in-place.md), and [0057](../adr/0057-migration-job-history-and-secrets-layout.md);
audit rules: the [audit standard](audit-standard.md).

## Request flow: two paths to one data library

[Mermaid Chart copy](https://mermaid.ai/app/projects/00763775-6f08-46b7-957a-ab91f8617feb/diagrams/40819442-d238-414b-a523-0451bedde41a/version/v0.1/edit)

```mermaid
flowchart LR
  P["chat-page (browser)"]
  subgraph host["platform-chat-app (agent host)"]
    API["HTTP API"]
    LOOP["agent loop"]
    MC["ModelClient, provider chosen by AI_PROVIDER, model by AI_MODEL"]
  end
  O["Ollama + Qwen (local runs, e2e)"]
  B["Amazon Bedrock + Claude Haiku 5.5 (AWS, off by default)"]
  C["Claude API + Claude Haiku 5.5 (the demo, local and on AWS)"]
  MCP["platform-data-mcp-app (read-only MCP tools, spec 012)"]
  CTX["platform-shared-iam-data: withDataContext, withUnitOfWork"]
  FIN["platform-shared-fin-data"]
  PG[("tenant database (PostgreSQL)")]

  P -- "question" --> API
  API --> LOOP
  LOOP <-- "phase 1: tool calls / phase 2: presentation plan" --> MC
  MC -- "ollama provider" --> O
  MC -- "bedrock provider: Converse API" --> B
  MC -- "claude-api provider: Messages API" --> C
  LOOP -- "MCP call + user, trace headers" --> MCP
  MCP -- "model path, fin_rdr_lgn login" --> CTX
  MCP -- "full result to the host, its shape only to the model" --> LOOP
  P -- "a Form's submit or cancel (user command)" --> API
  API -- "user path, chat_fin_orc_lgn login:<br/>one unit of work, the action and its turn event" --> CTX
  CTX --> FIN
  FIN -- "Drizzle query objects only" --> PG
  LOOP -- "result envelope + plan" --> API
  API -- "A2UI messages" --> P
```

- **Model path** (read only): the agent host offers the model the tools that `platform-data-mcp-app` generates from
  the schema metadata. The model chooses tools and arguments; the MCP server validates them against the metadata and
  runs them through the `fin` library with a read-only login. The model reads each result's shape only (its id,
  kind, columns and row count), never a row value; the host renders the rows from the full result (#222). Then one
  final call, with no tools, returns the presentation plan (which components show which result ids, and which
  published action a `Form` offers).
- **User path** (writes): a Form's submit goes from the page to `platform-chat-app`, which runs the published action
  and a turn event recording it in one unit of work on the chat and fin orchestrator's login, each write under its
  own domain's writer group ([0070](../adr/0070-unit-of-work-orchestrator.md),
  [0069](../adr/0069-action-driven-forms-and-turn-events.md)). A cancel records the turn event alone. The model has
  no route to a write.
- Both paths open a request context first (`withDataContext`: user, app, app version, trace), so the database
  fills identity columns, applies row-level security, and writes change records with the trace.
- **Model:** the agent loop calls the model through `ModelClient` (`runtime-agnostic-shared-model-contracts`).
  `platform-shared-ai` picks the provider by `AI_PROVIDER`, then one of the models it lists by `AI_MODEL`, from the
  registry in `platform-shared-ai-providers` ([0088](../adr/0088-ai-library-providers-and-models.md)): `ollama` for
  local runs and the e2e suites (`AI_MODEL=fake-model` is `tools-test-e2e`'s fake-ollama), `claude-api` for the demo,
  its key read through the secret source (locally from the developer's `capstone-local` Bitwarden project, under
  `bws run`; on AWS from the Secrets Manager secret `capstone/demo/anthropic-api-key`, which the owner fills in;
  [0089](../adr/0089-secrets-off-the-file-system.md)), and `bedrock`. The demo stack runs the chat Lambda with
  `AI_PROVIDER=claude-api` and `AI_MODEL=claude-haiku-5-5` (synthesized, not yet deployed), and grants Bedrock only
  when `bedrockEnabled` is set, so a Bedrock turn on AWS needs that flag and `AI_PROVIDER=bedrock`
  ([0068](../adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md),
  [0076](../adr/0076-one-model-client-with-ollama-and-bedrock-adapters.md)). Its database passwords and context key
  also come from Secrets Manager, by name, on AWS.

## Tables in a tenant database

One database per tenant ([0036](../adr/0036-database-per-tenant.md)), one schema per domain
([0037](../adr/0037-domain-schemas.md)). The ERD each domain library generates (`erd.md`, from its schema module) is
the exact one; this view joins them and leaves out repeated identity columns, shown in full on `fin.expenses` only.
Dotted lines are plain values with no foreign key.

[Mermaid Chart copy](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/98b1e39d-8fb1-46d1-977e-3bfb210c655e/version/v0.1/edit)

```mermaid
erDiagram
  iam_users ||--o{ fin_expenses : "owner_user_id (FK)"
  iam_users ||--o{ fin_expense_changes : "owner_user_id (FK)"
  iam_users ||--o{ fin_expenses : "created_by_user_id (FK)"
  iam_users ||--o| iam_user_profiles : "user_id (FK)"
  iam_apps ||..o{ fin_expenses : "created_by_app_id (value, no FK)"
  fin_categories ||--o{ fin_expenses : "category_id (FK)"
  fin_expenses ||--o{ fin_expense_changes : "expense_id (FK)"
  iam_users ||--o{ chat_conversations : "owner_user_id (FK)"
  chat_conversations ||--o{ chat_turns : "conversation_id (FK)"
  chat_turns ||--o{ chat_agent_steps : "turn_id (FK)"
  chat_agent_steps ||--o{ chat_tool_calls : "agent_step_id (FK)"
  chat_turns ||--o{ chat_tool_calls : "turn_id (FK)"
  chat_turns ||--o{ chat_turn_results : "turn_id (FK)"
  chat_turns ||--o{ chat_turn_events : "turn_id (FK)"
  sys_schema_migrations["sys.schema_migrations"] {
    text domain PK
    integer version PK
    text name
    text checksum
    text trace_id "the run's trace"
    timestamptz created_at "plus created_by identity"
  }
  iam_users["iam.users"] {
    uuid id PK
    text kind "person or system"
    text system_name "system users only"
    timestamptz created_at "plus identity, update, soft delete"
  }
  iam_user_profiles["iam.user_profiles"] {
    uuid user_id PK, FK
    text display_name "pii possible"
    timestamptz created_at "plus identity, update, soft delete"
  }
  iam_apps["iam.apps"] {
    text id PK "service name"
    text description
    timestamptz created_at "plus identity, update, soft delete"
  }
  fin_categories["fin.categories"] {
    text id PK
    text label
    timestamptz created_at "plus identity, update, soft delete"
  }
  fin_expenses["fin.expenses"] {
    bigint id PK
    uuid owner_user_id FK
    date spent_on
    text description "pii possible"
    text category_id FK
    numeric amount
    timestamptz created_at "indexed"
    uuid created_by_user_id FK
    text created_by_app_id
    text created_by_app_version
    text created_by_db_role
    timestamptz updated_at "plus updated_by identity"
    timestamptz deleted_at "plus deleted_by identity"
  }
  fin_expense_changes["fin.expense_changes"] {
    bigint id PK
    bigint expense_id FK
    uuid owner_user_id FK
    text kind "created, updated, soft_deleted"
    jsonb before "every value as text"
    jsonb after "every value as text"
    text trace_id "W3C, 32 hex, indexed"
    text span_id "16 hex, when set"
    timestamptz created_at "plus identity"
  }
  chat_conversations["chat.conversations"] {
    uuid id PK
    uuid owner_user_id FK
    text title "pii possible"
    text title_source "agent or prompt"
    timestamptz created_at "plus identity, update, soft delete"
  }
  chat_turns["chat.turns"] {
    uuid id PK "also the A2UI surface id"
    uuid conversation_id FK
    text prompt "pii possible"
    text status "answered, refused, failed, timed_out, aborted"
    text reason
    text section_title "pii possible"
    jsonb presentation_plan
    jsonb messages "the A2UI messages"
    text trace_id
    timestamptz created_at "plus identity, append-only"
  }
  chat_agent_steps["chat.agent_steps"] {
    uuid id PK
    uuid turn_id FK
    integer step_number
    text provider "ollama, bedrock or fake"
    text model
    jsonb messages_sent
    text raw_reply "pii possible"
    jsonb tool_calls_requested
    text validation_outcome "valid, invalid, error, timeout"
    jsonb validation_errors
    integer duration_ms
    text trace_id
    text span_id
    timestamptz created_at "plus identity, append-only"
  }
  chat_tool_calls["chat.tool_calls"] {
    uuid id PK
    uuid agent_step_id FK
    uuid turn_id FK
    text tool_name
    jsonb arguments
    text outcome "ok, refused, error"
    text result_id
    text error_code
    integer duration_ms
    text trace_id
    text span_id
    timestamptz created_at "plus identity, append-only"
  }
  chat_turn_results["chat.turn_results"] {
    uuid id PK
    uuid turn_id FK "unique with result_id"
    text result_id
    text reason "answer"
    jsonb tool_result "the snapshot shown"
    text fingerprint "64 hex"
    timestamptz as_of
    text trace_id
    text span_id
    timestamptz created_at "plus identity, append-only"
  }
  chat_turn_events["chat.turn_events"] {
    uuid id PK
    uuid turn_id FK "unique with component_id"
    text component_id
    text kind "submitted or cancelled"
    text action_name
    jsonb payload "values sent, pii possible"
    text trace_id
    text span_id
    timestamptz created_at "plus identity, append-only"
  }
```

- Business tables hold only opaque user ids. A user's display name lives in `iam.user_profiles`, marked personal in
  the metadata ([0048](../adr/0048-column-roles-and-value-resolution.md)).
- Not drawn: every table except change, `sys` and append-only tables also has a generated `<record>_changes` table
  (here only `fin.expense_changes` is shown; `chat.conversations` has `chat.conversation_changes`); each change row
  carries its event's `trace_id` and `span_id`, the link to the log
  store, and `sys.schema_migrations` rows carry the run's `trace_id`
  ([0039](../adr/0039-identity-history-and-log-links.md)).
- Nothing is trimmed or hard-deleted: removal is a soft delete, and change tables are append-only, written only by
  triggers in the same transaction ([0039](../adr/0039-identity-history-and-log-links.md)).
- The `chat` schema (spec 012, `platform-shared-chat-data`) refers only to `iam`, never to `fin`. Every chat table
  also has `owner_user_id` and `created_by_user_id`, foreign keys to `iam.users`, drawn here for conversations only.
  The turn tables are append-only ([0067](../adr/0067-append-only-user-data-tables.md)): a turn is inserted once at
  its final status with its steps, tool calls and results in one transaction, and a turn event later, when the user
  submits or cancels its Form ([0069](../adr/0069-action-driven-forms-and-turn-events.md)).

## Project dependencies

[Mermaid Chart copy](https://mermaid.ai/app/projects/00763775-6f08-46b7-957a-ab91f8617feb/diagrams/2cf979be-5c58-47e1-9e72-849fdc9293dc/version/v0.1/edit)

```mermaid
flowchart TD
  chat["platform-chat-app"]
  mcp["platform-data-mcp-app"]
  migrate["platform-db-migrate-app"]
  audit["platform-audit-app"]
  chatdata["platform-shared-chat-data"]
  fin["platform-shared-fin-data"]
  iam["platform-shared-iam-data"]
  pg["platform-shared-postgres"]
  dc["runtime-agnostic-shared-data-contracts"]
  ai["platform-shared-ai"]
  providers["platform-shared-ai-providers"]
  models["runtime-agnostic-shared-ai-models"]
  secrets["platform-shared-secrets"]
  mc["runtime-agnostic-shared-model-contracts"]
  schema["tools-schema"]

  chat --> chatdata
  chat --> fin
  chat --> iam
  chat --> pg
  chat --> dc
  chat --> ai
  chat --> providers
  chat --> secrets
  chat --> mc
  mcp --> fin
  mcp --> iam
  mcp --> pg
  mcp --> dc
  migrate --> chatdata
  migrate --> fin
  migrate --> iam
  migrate --> pg
  audit --> chatdata
  audit --> fin
  audit --> iam
  audit --> pg
  chatdata --> iam
  chatdata --> pg
  chatdata --> dc
  fin --> iam
  fin --> pg
  fin --> dc
  iam --> pg
  iam --> dc
  ai --> mc
  providers --> mc
  providers --> models
  schema -. "generates migrations + ERD (schema sync)" .-> fin
  schema -. "generates migrations + ERD" .-> iam
  schema -. "generates migrations + ERD" .-> chatdata
```

Every dependency between the projects drawn, as `pnpm nx graph` lists it; logging, tracing, telemetry, the chat and
telemetry contracts, the settings reader, the secret contracts and the tools projects other than `tools-schema` are
left out. The provider adapters in `platform-shared-ai-providers` implement `ModelClient` from
`runtime-agnostic-shared-model-contracts`, each for the model modules in `runtime-agnostic-shared-ai-models` it serves.

Each service holds only the logins it needs: the migration job the migrator ([0040](../adr/0040-migration-job.md)),
the audit app the audit reader ([0038](../adr/0038-roles-and-row-level-security.md)), and, from spec 012, the chat app
the `chat` writer, the `fin` reader (read-only) and the chat and fin orchestrator, through which alone it writes
`fin` rows (#222, [0070](../adr/0070-unit-of-work-orchestrator.md)), and the MCP server the `fin` reader.
`tools-schema` is tooling: it runs from the domain libraries' scripts and is never imported by them.

## Superseded design

The spec 011 baseline, kept for the record: the model returned an answer plan naming one of four fixed operations,
the app ran fixed SQL, and the tables had a generic owner, hard deletes, and no log links. Replaced by the design
above (#90).

### Request flow (baseline)

[Mermaid Chart copy](https://mermaid.ai/app/projects/b85ca2d7-57c8-4966-b784-1c807233647e/diagrams/f1db8426-7010-4365-9b9b-496009ae40fe/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant P as chat-page (browser)
  participant A as platform-chat-app (Node service)
  participant M as Ollama + Qwen (model)
  participant D as PostgreSQL
  P->>A: POST /turns { prompt }
  A->>M: system rules + prompt + JSON schema of allowed plans
  M-->>A: answer plan (JSON): components, operation, filters
  A->>A: validate plan (retry once with errors)
  A->>D: fixed, parameterized SQL per operation
  D-->>A: rows / totals
  A->>A: build A2UI messages from plan + data
  A->>D: store conversation, turn, data snapshot (one transaction)
  A-->>P: messages, page renders design-system components
```

The model never sees the data and never reaches the database: it only chooses from the operations the plan schema
allows, and the app runs them.

### Tables (baseline)

[Mermaid Chart copy](https://mermaid.ai/app/projects/b85ca2d7-57c8-4966-b784-1c807233647e/diagrams/c9df6334-2723-43c0-a4a1-bc0997331e17/version/v0.1/edit)

```mermaid
erDiagram
  categories ||--o{ expenses : "category_id (FK)"
  expenses ||..o{ expense_changes : "expense_id (logical, no FK)"
  conversations ||--o{ turns : "conversation_id (FK, cascade)"
  turns ||--o{ turn_data : "turn_id (FK, cascade)"
  turns ||..o{ expense_changes : "turn_id (logical, no FK)"
  categories {
    text id PK
    text label
    smallint position
  }
  expenses {
    bigint id PK
    text owner_id
    date spent_on
    text description
    text category_id FK
    numeric amount
    timestamptz created_at
  }
  expense_changes {
    bigint id PK
    bigint expense_id
    text owner_id
    text kind
    jsonb before
    jsonb after
    uuid turn_id
    timestamptz changed_at
  }
  conversations {
    uuid id PK
    text owner_id
    text title
    timestamptz created_at
    timestamptz last_activity_at
  }
  turns {
    uuid id PK
    uuid conversation_id FK
    int position
    text prompt
    text status
    jsonb plan
    timestamptz created_at
  }
  turn_data {
    bigint id PK
    uuid turn_id FK
    jsonb messages
    jsonb fingerprints
    timestamptz as_of
    text reason
  }
```

- Core tables are in third normal form; categories are reference data.
- Deliberate copies: `turns.plan` and `turn_data.messages` are snapshots of what the user saw, and
  `expense_changes.before` and `after` hold whole expenses, so history is never recomputed.
- `expense_changes` has no foreign keys, so its records outlive any later removal; a trigger refuses updates and
  deletes.

## Terms

- **Agent loop, MCP (Model Context Protocol), A2UI, presentation plan, tool call, signed internal context, tenant,
  login, group role, change table and change event, soft delete, RLS, migration, migration job,
  schema-sync, trace, trace ID, span, ADR, unit of work, orchestrator, published action, turn event, shape-only
  reply, `ModelClient`, Converse API, Amazon Bedrock, fake-ollama, append-only table, AI library, provider adapter,
  model module, secret source, Bitwarden / `bws`, capstone-tooling / capstone-local, AWS Secrets Manager:** see
  [docs/glossary.md](../glossary.md).
- **`AI_PROVIDER`, `AI_MODEL`:** the chat service settings that pick the provider (`ollama`, `bedrock`,
  `claude-api`) and then one of the models it lists; see [ADR 0088](../adr/0088-ai-library-providers-and-models.md).
- **Claude Haiku 5.5:** the Anthropic model the chat service calls on the Claude API, and on Bedrock once its quotas
  allow.
- **Claude API:** Anthropic's own Messages API, the demo's model provider, on AWS too.
- **`bedrockEnabled`:** the CDK context flag (`-c bedrockEnabled=true`) that grants the chat function Bedrock; off by
  default. It does not change the provider: the chat function still runs `AI_PROVIDER=claude-api`.
- **Agent host:** the service that runs the agent loop and offers the model its tools (`platform-chat-app`).
- **Model path, user path:** the two ways a request reaches the data: the model's read-only tool calls, and the
  user's own commands, the only writes.
- **Request context (`withDataContext`):** who acts, from which app and version, and under which trace, set for one
  transaction so the database records it on every row it writes.
- **Ollama, Qwen:** a program that runs AI models locally, and the model it runs here.
- **Drizzle query object:** a query built with the Drizzle library's TypeScript builder instead of SQL text, so every
  value is sent as a parameter.
- **ERD (entity relationship diagram):** a drawing of the tables, their columns, and the links between them.
- **Identity columns:** the `created_*`, `updated_*` and `deleted_*` columns recording who made a change, from which
  app and version, and as which database role.
- **PK, FK:** primary key (the column that names a row) and foreign key (a column that must match another table's
  key).
- **Third normal form:** a table design where each fact is stored once, in the table it describes.
- **W3C:** the web standards body; its Trace Context standard sets the 32-hex trace id and 16-hex span id.
