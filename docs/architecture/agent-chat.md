# Agent chat architecture

Amended 2026-10-30 (#90). Spec 011, [Data foundations for the agent](../../specs/011-agent-chat-app/spec.md), builds
the data layer; spec 012, [Agent chat on MCP](../../specs/012-agent-chat-mcp/spec.md), builds the chat page, the agent
host, and the model's tools on it. Decisions: ADRs [0035](../adr/0035-schema-as-code.md) to
[0042](../adr/0042-generic-results-and-presentational-table.md), [0043](../adr/0043-secrets-injected-as-files.md),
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
  end
  O["Ollama + Qwen (model)"]
  MCP["platform-data-mcp-app (read-only MCP tools, spec 012)"]
  CTX["platform-shared-iam-data: withDataContext"]
  FIN["platform-shared-fin-data"]
  PG[("tenant database (PostgreSQL)")]

  P -- "question" --> API
  API --> LOOP
  LOOP <-- "phase 1: tool calls / phase 2: presentation plan" --> O
  LOOP -- "MCP call + user, trace headers" --> MCP
  MCP -- "model path, fin_reader login" --> CTX
  P -- "add expense (user command)" --> API
  API -- "user path, fin_writer login" --> CTX
  CTX --> FIN
  FIN -- "Drizzle query objects only" --> PG
  LOOP -- "result envelope + plan" --> API
  API -- "A2UI messages" --> P
```

- **Model path** (read only): the agent host offers the model the tools that `platform-data-mcp-app` generates from
  the schema metadata. The model chooses tools and arguments; the MCP server validates them against the metadata and
  runs them through the `fin` library with a read-only login. Then one final call, with no tools, returns the
  presentation plan (which components show which result ids).
- **User path** (writes): commands such as "add expense" go from the page to `platform-chat-app` and straight to the
  `fin` library with the writer login. The model has no route to a write.
- Both paths open a request context first (`withDataContext`: user, app, app version, trace), so the database
  fills identity columns, applies row-level security, and writes change records with the trace.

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
```

- Business tables hold only opaque user ids. A user's display name lives in `iam.user_profiles`, marked personal in
  the metadata ([0048](../adr/0048-column-roles-and-value-resolution.md)).
- Not drawn: every table except change and `sys` tables also has a generated `<record>_changes` table (here only
  `fin.expense_changes` is shown); each change row carries its event's `trace_id` and `span_id`, the link to the log
  store, and `sys.schema_migrations` rows carry the run's `trace_id`
  ([0039](../adr/0039-identity-history-and-log-links.md)).
- Nothing is trimmed or hard-deleted: removal is a soft delete, and change tables are append-only, written only by
  triggers in the same transaction ([0039](../adr/0039-identity-history-and-log-links.md)).
- Spec 012 adds the `chat` schema, which refers only to `iam`, never to `fin`.

## Project dependencies

[Mermaid Chart copy](https://mermaid.ai/app/projects/00763775-6f08-46b7-957a-ab91f8617feb/diagrams/2cf979be-5c58-47e1-9e72-849fdc9293dc/version/v0.1/edit)

```mermaid
flowchart TD
  chat["platform-chat-app"]
  mcp["platform-data-mcp-app (spec 012)"]
  migrate["platform-db-migrate-app"]
  audit["platform-audit-app"]
  fin["platform-shared-fin-data"]
  iam["platform-shared-iam-data"]
  pg["platform-shared-postgres"]
  dc["runtime-agnostic-shared-data-contracts"]
  schema["tools-schema"]

  chat -- "(spec 012)" --> fin
  chat -- "(spec 012)" --> iam
  mcp --> fin
  mcp --> iam
  migrate --> fin
  migrate --> iam
  migrate --> pg
  audit --> fin
  audit --> iam
  audit --> pg
  fin --> iam
  fin --> pg
  fin --> dc
  iam --> pg
  iam --> dc
  schema -. "generates migrations + ERD (schema sync)" .-> fin
  schema -. "generates migrations + ERD" .-> iam
```

Each service holds only the logins it needs: the migration job the migrator ([0040](../adr/0040-migration-job.md)),
the audit app the audit reader ([0038](../adr/0038-roles-and-row-level-security.md)), and, from spec 012, the chat app
the `fin` writer and the MCP server the `fin` reader. `tools-schema` is tooling: it runs from the domain libraries'
scripts and is never imported by them.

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
