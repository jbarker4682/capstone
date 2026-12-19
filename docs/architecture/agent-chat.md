# Agent chat architecture

How the agent chat reaches the data: the two paths a request takes, the tables in a tenant database, and how the
projects depend on each other. For developers and reviewers who want the design behind the chat page.

Decisions:

- **Specs:** spec 011, [Data foundations for the agent](../../specs/011-agent-chat-app/spec.md), builds the data
  layer; spec 012, [Agent chat on MCP](../../specs/012-agent-chat-mcp/spec.md), builds the chat page, the agent host,
  and the model's tools on it.
- **Amended 2026-10-30 (#90):** the design here replaced spec 011's baseline, kept under
  [Superseded design](#superseded-design).
- **ADRs:** [0035](../adrs/records/data-platform-and-schema/0035-schema-as-code.md) to
  [0042](../adrs/records/frontend-and-federation/0042-generic-results-and-presentational-table.md),
  [0043](../adrs/records/security-and-auth/0043-secrets-injected-as-files.md) (superseded by
  [0089](../adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)),
  [0046](../adrs/records/data-platform-and-schema/0046-schema-sync-names-migrations.md),
  [0048](../adrs/records/data-platform-and-schema/0048-column-roles-and-value-resolution.md),
  [0049](../adrs/records/data-platform-and-schema/0049-swappable-fuzzy-matcher.md),
  [0055](../adrs/records/data-platform-and-schema/0055-helper-objects-keyed-and-fingerprinted.md),
  [0056](../adrs/records/data-governance-and-audit/0056-records-updated-in-place.md), and
  [0057](../adrs/records/data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md).
- **Audit rules:** the [audit standard](audit-standard.md).

---

## Request flow: two paths to one data library

[View in Mermaid Chart](https://mermaid.ai/d/40819442-d238-414b-a523-0451bedde41a)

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
  the schema metadata.
  - The model chooses tools and arguments; the MCP server validates them against the metadata and runs them through
    the `fin` library with a read-only login.
  - The model reads each result's shape only (its id, kind, columns and row count), never a row value; the host
    renders the rows from the full result (#222).
  - Then one final call, with no tools, returns the presentation plan (which components show which result ids, and
    which published action a `Form` offers).
- **User path** (writes): a Form's submit goes from the page to `platform-chat-app`.
  - The app runs the published action and a turn event recording it in one unit of work on the chat and fin
    orchestrator's login, each write under its own domain's writer group
    ([0070](../adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md),
    [0069](../adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)).
  - A cancel records the turn event alone. The model has no route to a write.
- Both paths open a request context first (`withDataContext`: user, app, app version, trace), so the database
  fills identity columns, applies row-level security, and writes change records with the trace.
- **Model:** the agent loop calls the model through `ModelClient` (`runtime-agnostic-shared-model-contracts`).
  - **Selection:** `platform-shared-ai` picks the provider by `AI_PROVIDER`, then one of the models it lists by
    `AI_MODEL`, from the registry in `platform-shared-ai-providers`
    ([0088](../adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)).
  - **`ollama`:** local runs and the e2e suites (`AI_MODEL=fake-model` is `tools-test-e2e`'s fake-ollama).
  - **`claude-api`:** the demo. Its key is read through the secret source: locally from the developer's
    `capstone-local` Bitwarden project, under `bws run`; on AWS from the Secrets Manager secret
    `capstone/demo/anthropic-api-key`, which the owner fills in
    ([0089](../adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
  - **`bedrock`:** Amazon Bedrock, through the Converse API; on AWS it needs the grant below.
  - **On AWS:** the demo stack runs the chat Lambda with `AI_PROVIDER=claude-api` and `AI_MODEL=claude-haiku-5-5`,
    and grants Bedrock only when `bedrockEnabled` is set, so a Bedrock turn on AWS needs that flag and
    `AI_PROVIDER=bedrock`
    ([0068](../adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md),
    [0076](../adrs/records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md)). Its
    database passwords and context key also come from Secrets Manager, by name, on AWS.

---

## Tables in a tenant database

One database per tenant ([0036](../adrs/records/data-platform-and-schema/0036-database-per-tenant.md)), one schema per domain
([0037](../adrs/records/data-platform-and-schema/0037-domain-schemas.md)). The ERD each domain library generates (`erd.md`, from its schema module) is
the exact one; this view joins them and leaves out repeated identity columns, shown in full on `fin.expenses` only.
Dotted lines are plain values with no foreign key.

[View in Mermaid Chart](https://mermaid.ai/d/98b1e39d-8fb1-46d1-977e-3bfb210c655e)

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
    text provider "the AI_PROVIDER key, free text"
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
  the metadata ([0048](../adrs/records/data-platform-and-schema/0048-column-roles-and-value-resolution.md)).
- Not drawn: every table except change, `sys` and append-only tables also has a generated `<record>_changes` table
  (here only `fin.expense_changes` is shown; `chat.conversations` has `chat.conversation_changes`).
  - Each change row carries its event's `trace_id` and `span_id`, the link to the log store, and
    `sys.schema_migrations` rows carry the run's `trace_id`
    ([0039](../adrs/records/data-governance-and-audit/0039-identity-history-and-log-links.md)).
- Nothing is trimmed or hard-deleted: removal is a soft delete, and change tables are append-only, written only by
  triggers in the same transaction ([0039](../adrs/records/data-governance-and-audit/0039-identity-history-and-log-links.md)).
- The `chat` schema (spec 012, `platform-shared-chat-data`) refers only to `iam`, never to `fin`. Every chat table
  also has `owner_user_id` and `created_by_user_id`, foreign keys to `iam.users`, drawn here for conversations only.
  - The turn tables are append-only
    ([0067](../adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md)): a turn is inserted once
    at its final status with its steps, tool calls and results in one transaction, and a turn event later, when the
    user submits or cancels its Form
    ([0069](../adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)).

---

## Project dependencies

[View in Mermaid Chart](https://mermaid.ai/d/2cf979be-5c58-47e1-9e72-849fdc9293dc)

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
  models["@jrb-capstone/ai-models"]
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
  mc --> models
  schema -. "generates migrations + ERD (schema sync)" .-> fin
  schema -. "generates migrations + ERD" .-> iam
  schema -. "generates migrations + ERD" .-> chatdata
```

Every dependency between the projects drawn, as `pnpm nx graph` lists it; logging, tracing, telemetry, the chat and
telemetry contracts, the settings reader, the secret contracts and the tools projects other than `tools-schema` are
left out. The provider adapters in `platform-shared-ai-providers` implement `ModelClient` from
`runtime-agnostic-shared-model-contracts`, each for the language models it serves, which come from the published
package `@jrb-capstone/ai-models` (`packages/ai-models`,
[ADR 0110](../adrs/records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md)).

Each service holds only the logins it needs:

- **The migration job:** the migrator ([0040](../adrs/records/data-platform-and-schema/0040-migration-job.md)).
- **The audit app:** the audit reader
  ([0038](../adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md)).
- **The chat app** (from spec 012): the `chat` writer, the `fin` reader (read-only) and the chat and fin
  orchestrator, through which alone it writes `fin` rows
  (#222, [0070](../adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)).
- **The MCP server:** the `fin` reader.

`tools-schema` is tooling: it runs from the domain libraries' scripts and is never imported by them.

---

## Superseded design

The spec 011 baseline, kept for the record: the model returned an answer plan naming one of four fixed operations,
the app ran fixed SQL, and the tables had a generic owner, hard deletes, and no log links. Replaced by the design
above (#90).

### Request flow (baseline)

[View in Mermaid Chart](https://mermaid.ai/d/f1db8426-7010-4365-9b9b-496009ae40fe)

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

[View in Mermaid Chart](https://mermaid.ai/d/c9df6334-2723-43c0-a4a1-bc0997331e17)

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

---

## Terms

- **Column metadata:** per-column schema declarations (`type`, `role`, value set, and constraints) returned by data tools
  so validation and generic UI forms need no hardcoded domain knowledge.
- **Message descriptor:** an i18n text descriptor (`id`, values, and—for schema-derived labels only—`defaultMessage`)
  passed to the chat UI instead of raw English sentences
  ([ADR 0074](../adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md)).
- **Model read path / user write path:** the strict split between read-only MCP tool calls chosen by the model and
  state-changing writes submitted directly by the user through a published action form.
- **Result placeholder (`<result:N>`):** an opaque reference in a presentation plan that binds a catalog component to
  one stored tool result from the current turn without letting the model rewrite numbers.
- **Two-phase agent turn (tool phase and plan phase):** phase one lets the model call read-only MCP data tools; phase
  two produces a validated presentation plan that the service compiles into A2UI messages and **turn events**.

Shared repository concepts are defined in the [glossary](../glossary.md).
