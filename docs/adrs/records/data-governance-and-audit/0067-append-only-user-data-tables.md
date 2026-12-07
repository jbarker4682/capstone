# 0067. Append-only user-data tables are a schema-helpers option, with no change table

- Status: Accepted
- Date: 2026-11-14
- Source: spec 012 Phase 2, issue #214: the phase plan
  (`specs/012-agent-chat-mcp/reviews/phase-2-plan/01-claude.md`, P1) and the owner's answer to Q1
  (`04-owner.md`); builds on [0039](0039-identity-history-and-log-links.md) (history through change tables) and
  [0056](0056-records-updated-in-place.md) (records updated in place), whose decisions stand for every other table

## Terms

- **Schema helpers:** the functions in `platform-shared-iam-data/schema` (`table`, `changesOf`, ...) that every
  domain schema is written with; they add the identity columns, row-level security, triggers and grants.
- **Change table:** a record table's `<record>_changes` table: a trigger writes one row per create, update or soft
  delete, with the row's image before and after.
- **Append-only table:** see the [glossary](../../../glossary.md).
- **User-data table:** a table whose rows each belong to one user (`owner_user_id`), under row-level security.
- **Trigger:** a database function that runs before or after a row changes; a refusal trigger raises an error
  instead.
- **jsonb:** PostgreSQL's binary JSON column type.
- **Audit standard, trace ID, span, RLS, migration:** see the [glossary](../../../glossary.md) and
  [0034](0034-audit-standard.md).

## Context

Spec 012 stores each chat turn under the audit standard: the turn (`chat.turns`), each model call
(`chat.agent_steps`), each tool call (`chat.tool_calls`) and each saved result (`chat.turn_results`).
`specs/012-agent-chat-mcp/data-model.md` (the note on `*_changes` tables) says these four are insert-only
AI-interaction records, never updated or deleted, and carry no `*_changes` tables; only `chat.conversations` changes
(create and soft delete) and has one.

The schema helpers could not express that. Every table built with `table()` got the five `updated_*` columns and an
update trigger, `helperObjects` added a trigger that writes change rows, and `requiredTables` made every record table
export its change table, which tools-schema enforces. The four tables hold large `jsonb` values (`messages_sent`,
`tool_result`); a change table would copy each of them again, as text, on every insert.

## Decision

- `table()` takes `appendOnly: true` on a user-data table. Such a table has the identity columns (`created_*`) and the
  owner column, and no `updated_*` columns, no update trigger, and no change table: `changesOf` refuses one, and
  `requiredTables` asks for none.
- Its helper objects keep the identity trigger, forced row-level security and the grants, and add two refusal
  triggers on `sys.refuse_change()`: `refuse_change` (`BEFORE UPDATE OR DELETE`, per row) and `refuse_truncate`
  (`BEFORE TRUNCATE`). They hold for every role, the owning migrator included, as on change tables.
- Each row is its own audit record, so the table must declare a `traceId` column. Granting `update` is refused when
  the schema loads, and `softDelete` with `appendOnly` does not compile.
- `auditDomain` reads an append-only table directly: one `created` event per row, identity from its `created_*`
  columns, trace and span ids from its own `trace_id` and `span_id` columns (span null when the table has none), and
  every column's value as text, the way change rows store them.
- `chat.turns`, `chat.agent_steps`, `chat.tool_calls` and `chat.turn_results` use it.

## Consequences

- An AI-interaction record is written once and kept as written; no role can change or remove it.
- The audit export shows these rows beside the change-row events of other tables, in time order, with no second copy
  of their payloads.
- A table that may later need edits cannot use the option; it stays a record table with a change table
  ([0056](0056-records-updated-in-place.md)).
- The option changes no existing table: `fin`'s migrations are unchanged, and `iam`'s only new migration
  (`0002_update_iam_apps_and_users_tables_helpers.sql`) holds `chat_app`'s grants, not this change.

## Alternatives considered

- **Keep the helpers as they are and give each of the four tables a change table.** No helper code, but it
  contradicts data-model.md, adds `updated_*` columns to rows that never change, and writes a second, text-image copy
  of every large `jsonb` value on every insert.
