# Data Model: Agent chat on MCP (Spec 012)

**Branch**: `012-agent-chat-mcp` | **Date**: 2026-11-13 | **Spec**: [spec.md](./spec.md)

## Terms

- **Domain schema**: A dedicated PostgreSQL schema (`iam`, `fin`, `chat`) owning its own tables, migrations, and RLS policies (`ADR 0037`).
- **RLS (Row-Level Security)**: PostgreSQL row-level policies (`ENABLE` + `FORCE`) restricting rows to `owner_user_id = current_setting('ctx.user_id')::uuid` (plus `audit_rdr_grp` read-all policy).
- **`set_identity` trigger**: A `BEFORE INSERT` trigger filling `created_by_*` audit identity columns from transaction-local `ctx.*` settings (`ADR 0055`).
- **Identity column**: a `bigint` key PostgreSQL numbers itself (`GENERATED ALWAYS AS IDENTITY`); no insert sets it.
- **Tenant, tenant login**: see [docs/glossary.md](../../docs/glossary.md).
- More terms: [docs/glossary.md](../../docs/glossary.md).

---

## 1. Domain Placement & Dependencies

- New domain library: `libs/platform/shared/chat-data` (`platform-shared-chat-data`, `scope:shared type:adapters runtime:node`).
- Schema: `chat` (`pgSchema('chat')`), `dependsOn: ['iam']` (`chat` references `iam.users` for `owner_user_id`, never `fin.*`; `fin` and `chat` have zero cross-domain table grants or dependencies, `ADR 0037`, `ADR 0070`).
- Roles (`ADR 0070` `_grp` / `_lgn` naming). The tenant is the database `DATABASE_URL` names, so `<tnt>` below is that database's name and each login is `<tnt>_<base>_lgn` (`tenantLoginUrl`, `platform-shared-postgres`):
  - `chat_wrtr_grp` (login `<tnt>_chat_wrtr_lgn`, default role `chat_wrtr_grp`): `SELECT, INSERT` on `chat.*` tables; `UPDATE (deleted_at, deleted_by_user_id, deleted_by_app_id, deleted_by_app_version, deleted_by_db_role)` on `chat.conversations` only (soft delete). No `DELETE` anywhere; no `UPDATE` on `turns`, `agent_steps`, `tool_calls`, `turn_results`, or `turn_events`.
  - `chat_fin_orc_grp` (login `<tnt>_chat_fin_orc_lgn`, `ADR 0070`): sole exception to `ADR 0038` one-group-membership-only; member of `chat_wrtr_grp` and `fin_wrtr_grp` `WITH INHERIT FALSE, SET TRUE`, holding zero direct table privileges (and no login default role). `withUnitOfWork` switches via `SET LOCAL ROLE <group>` per operation and resets via `SET LOCAL ROLE NONE` after each; `history.ts` records `coalesce(nullif(current_setting('role'), 'none'), session_user)` for `*_by_db_role` (and `helper-sql.ts` `current_user` for non-definer triggers). Single-domain reads/writes keep their single-group logins (`fin_rdr_lgn`, `fin_wrtr_lgn`, `chat_wrtr_lgn`) with `ALTER ROLE ... IN DATABASE ... SET role = '<base>_grp'` so every service write records `<base>_grp`.
  - `audit_rdr_grp` (login `<tnt>_audit_rdr_lgn`): `SELECT` on all `chat.*` tables (via `audit_rdr_grp` RLS policy, no `BYPASSRLS`).
- **RLS policies**: Every `chat.*` table enables and forces RLS (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`) with `USING (owner_user_id = current_setting('ctx.user_id')::uuid)` **and** `WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid)` for `chat_wrtr_grp`, plus a `SELECT`-only policy for `audit_rdr_grp`.

## 2. Entities in `chat` Schema

### `chat.conversations` (user-data table, soft-deletable)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | Pre-generated before turn loop |
| `owner_user_id` | `uuid` | NOT NULL, FK → `iam.users(id)` `ON DELETE restrict` | RLS owner |
| `title` | `text` | NOT NULL | Final title from first valid presentation plan or prompt |
| `title_source` | `text` | NOT NULL (`'agent' \| 'prompt'`) | |
| `created_at`, `created_by_*` | audit | `set_identity` trigger, indexed `created_at` | ADR 0034 / 0055 |
| `deleted_at`, `deleted_by_*` | audit | nullable; soft-delete `BEFORE UPDATE` trigger | ADR 0039 |

### `chat.conversation_changes` (append-only change record for `chat.conversations`)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `bigint` | PK, `GENERATED ALWAYS AS IDENTITY` | |
| `conversation_id` | `uuid` | NOT NULL, FK → `chat.conversations(id)` `ON DELETE restrict` | Indexed |
| `owner_user_id` | `uuid` | NOT NULL, FK → `iam.users(id)` `ON DELETE restrict` | RLS owner |
| `kind` | `text` | NOT NULL (`'created' \| 'soft_deleted'`) | Written in same tx as create / soft-delete (Principle VI) |
| `before` | `jsonb` | nullable | Null on `'created'`; prior conversation state on `'soft_deleted'` |
| `after` | `jsonb` | NOT NULL | Resulting conversation state |
| `trace_id` | `text` | NOT NULL | W3C 32-hex trace ID |
| `span_id` | `text` | nullable | W3C 16-hex span ID |
| `created_at`, `created_by_*` | audit | `set_identity` trigger, indexed `created_at` | Append-only trigger |

> **Note on `*_changes` tables (Constitution Principle VI):** `chat.conversations` is the only mutable table (create + soft-delete) and writes `chat.conversation_changes` with `before`/`after` payloads. `chat.turns`, `chat.agent_steps`, `chat.tool_calls`, `chat.turn_results`, and `chat.turn_events` are insert-only AI-interaction/user-outcome audit records (never updated or deleted) and carry no `*_changes` tables.

> **Persistence protocol (insert-once `turns`):** Pre-generate `conversationId` (if new) and `turnId`; stream/log each model attempt and tool call immediately with `trace_id`; buffer child rows in memory during the turn; on terminal status, insert `conversations` (if new) + `conversation_changes` + `turns` + `agent_steps` + `tool_calls` + `turn_results` in **one transaction before** emitting the SSE `answer` or `error` event. A client disconnect before commit aborts in-flight calls and persists the terminal turn with `status = 'aborted'`. A client disconnect after DB commit leaves the turn `answered`.

### `chat.turns` (user-data table, **insert-once at terminal status** per Clarifications Q4)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | Also A2UI `surfaceId` |
| `conversation_id` | `uuid` | NOT NULL, FK → `chat.conversations(id)` `ON DELETE restrict` | Indexed |
| `owner_user_id` | `uuid` | NOT NULL, FK → `iam.users(id)` `ON DELETE restrict` | RLS owner |
| `prompt` | `text` | NOT NULL | User prompt as submitted |
| `status` | `text` | NOT NULL (`'answered' \| 'refused' \| 'failed' \| 'timed_out' \| 'aborted'`) | Terminal state only |
| `reason` | `text` | nullable | Refusal/failure reason code |
| `section_title` | `text` | nullable | Optional topic heading from plan |
| `presentation_plan` | `jsonb` | nullable | Validated plan JSON (null unless answered) |
| `messages` | `jsonb` | NOT NULL, default `'[]'` | Validated `A2uiServerMessage[]` |
| `trace_id` | `text` | NOT NULL | W3C 32-hex trace ID |
| `created_at`, `created_by_*` | audit | `set_identity` trigger, indexed `created_at` | |

### `chat.agent_steps` (append-only, immutable)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `turn_id` | `uuid` | NOT NULL, FK → `chat.turns(id)` `ON DELETE restrict` | Indexed |
| `owner_user_id` | `uuid` | NOT NULL, FK → `iam.users(id)` `ON DELETE restrict` | RLS owner |
| `step_number` | `integer` | NOT NULL | 1-based within turn |
| `provider` | `text` | NOT NULL (`'ollama' \| 'bedrock' \| 'fake'`) | |
| `model` | `text` | NOT NULL | Model ID |
| `messages_sent` | `jsonb` | NOT NULL | Sanitized message array sent to `ModelClient` |
| `raw_reply` | `text` | nullable | Null if call timed out / errored before reply |
| `tool_calls_requested` | `jsonb` | nullable | Parsed tool calls if any |
| `validation_outcome` | `text` | nullable (`'valid' \| 'invalid' \| 'error' \| 'timeout'`) | Null on Phase 1 tool steps |
| `validation_errors` | `jsonb` | nullable | |
| `duration_ms` | `integer` | NOT NULL | |
| `trace_id` | `text` | NOT NULL | W3C 32-hex trace ID |
| `span_id` | `text` | NOT NULL | W3C 16-hex span ID |
| `created_at`, `created_by_*` | audit | `set_identity` trigger, indexed `created_at` | Append-only trigger |

### `chat.tool_calls` (append-only, immutable)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `agent_step_id` | `uuid` | NOT NULL, FK → `chat.agent_steps(id)` `ON DELETE restrict` | |
| `turn_id` | `uuid` | NOT NULL, FK → `chat.turns(id)` `ON DELETE restrict` | Indexed |
| `owner_user_id` | `uuid` | NOT NULL, FK → `iam.users(id)` `ON DELETE restrict` | RLS owner |
| `tool_name` | `text` | NOT NULL | e.g. `describe_datasets`, `query_dataset`, `aggregate_dataset` |
| `arguments` | `jsonb` | NOT NULL | Validated tool arguments |
| `outcome` | `text` | NOT NULL (`'ok' \| 'refused' \| 'error'`) | |
| `result_id` | `text` | nullable | Links to `turn_results.result_id` |
| `error_code` | `text` | nullable | Safe code only, never values |
| `duration_ms` | `integer` | NOT NULL | |
| `trace_id` | `text` | NOT NULL | W3C 32-hex trace ID |
| `span_id` | `text` | NOT NULL | W3C 16-hex span ID |
| `created_at`, `created_by_*` | audit | `set_identity` trigger, indexed `created_at` | Append-only trigger |

### `chat.turn_results` (append-only initial answer snapshots)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `turn_id` | `uuid` | NOT NULL, FK → `chat.turns(id)` `ON DELETE restrict` | Indexed |
| `owner_user_id` | `uuid` | NOT NULL, FK → `iam.users(id)` `ON DELETE restrict` | RLS owner |
| `result_id` | `text` | NOT NULL | Plan-referenced result ID (`UNIQUE (turn_id, result_id)`; Refresh/actions do not write rows here) |
| `reason` | `text` | NOT NULL (`'answer'`) | Initial turn snapshot only |
| `tool_result` | `jsonb` | NOT NULL | Full `ToolResult` envelope |
| `fingerprint` | `text` | NOT NULL | SHA-256 hex digest of rows/summary |
| `as_of` | `timestamptz` | NOT NULL | Snapshot timestamp (a turn is `stale` when a dataset one of its results read changed after that result's `as_of`; its `asOf` is its newest result's `as_of`, null for a turn with zero `turn_results`, which is never `stale`) |
| `trace_id` | `text` | NOT NULL | W3C 32-hex trace ID |
| `span_id` | `text` | NOT NULL | W3C 16-hex span ID |
| `created_at`, `created_by_*` | audit | `set_identity` trigger, indexed `created_at` | Append-only trigger |

### `chat.turn_events` (append-only user-owned action outcomes, ADR 0069)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `turn_id` | `uuid` | NOT NULL, FK → `chat.turns(id)` `ON DELETE restrict` | Indexed; `UNIQUE (turn_id, component_id)` enforces single outcome per form |
| `owner_user_id` | `uuid` | NOT NULL, FK → `iam.users(id)` `ON DELETE restrict` | RLS owner |
| `component_id` | `text` | NOT NULL | A2UI component id |
| `kind` | `text` | NOT NULL (`'submitted' \| 'cancelled'`) | User action outcome |
| `action_name` | `text` | NOT NULL | Action name (e.g. `addExpense`) |
| `payload` | `jsonb` | nullable, `pii: 'possible'` | As-submitted snapshot on `submitted`; `null` on `cancelled` |
| `trace_id` | `text` | NOT NULL | W3C 32-hex trace ID |
| `span_id` | `text` | NOT NULL | W3C 16-hex span ID |
| `created_at`, `created_by_*` | audit | `set_identity` trigger, indexed `created_at` | Append-only trigger |

---

## 3. Audit Export (`auditChat`)

- `platform-shared-chat-data` exports `chatDomain` (for `platform-db-migrate-app`) and `auditChat` (for `platform-audit-app` to export conversations, turns, `agent_steps`, `tool_calls`, `turn_results`, and `turn_events` by `--trace`, `--conversation`, or `--user`).
