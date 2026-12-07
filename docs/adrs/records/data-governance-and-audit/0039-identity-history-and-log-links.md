# 0039. Identity on every row, history, personal data, and log links

- Status: Accepted; amended 2026-11-01 (each change row carries its event's trace; the log-link tables are removed); refined by [0048](../data-platform-and-schema/0048-column-roles-and-value-resolution.md) (identity user columns are foreign keys; display names in `iam.user_profiles`); amended by [0056](0056-records-updated-in-place.md) (updates and the `updated` change kind)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R18, R20; ADR 0034 (audit standard); amendment: owner, 2026-11-01
  (T040)

## Terms

- **`SET LOCAL`, Identity columns, Soft delete, Change table (`<record>_changes`), Trace id, span id:** see the
  [glossary](../../../glossary.md) (`SET LOCAL` is under Transaction-local GUC; Change table (`<record>_changes`) is
  under Change table, change event; Trace id, span id is under Trace ID).
- **`sys.schema_migrations`, Foreign key, Spec (FR, SC, research R), Supersede, Trigger:** see the
  [ADR index](../../README.md#terms).
- **`current_user`, `session_user`, Audit standard (Level 1, Level 2), Request context (`ctx.*`):** see the
  [Data Governance and Audit terms](../../data-governance-and-audit-000.md#terms).
- **Per-column `INSERT` grant:** a database permission that lets a role supply values only for the named columns when
  it inserts a row.
- **Crypto-shredding:** erasing data by destroying the key it was encrypted with, so what is stored can no longer be
  read.

## Context

The audit standard (ADR 0034) requires every record to show who did what, when, where, and with what result, linked
to its logs, with nothing destroyed. The first design stored a generic owner, trimmed some values, hard-deleted
conversations, and put no link from rows to log lines.

## Decision

- Every row records `created_at` (indexed), `created_by_user_id`, `created_by_app_id`, `created_by_app_version`, and
  `created_by_db_role`, filled by database defaults from the request context (`ctx.*`, set with `SET LOCAL`) and
  `current_user`; a missing context fails the write. Callers can never supply them (per-column `INSERT` grants), and
  trigger-written rows copy the actor and record `session_user`. Identity columns are plain values with no foreign key.
- Removal is a soft delete with the same five facts (`deleted_*`); nothing stored is trimmed or hard-deleted.
- Every table except change tables and `sys.schema_migrations` gets one append-only change table,
  `<record>_changes`, written by a trigger in the same transaction (spec 011 critique R3-C7). Change kinds are
  `created` and `soft_deleted` (later `updated`), the same words as audit actions.
- Trace ids are not columns of business rows: one column there links only one event. A change row is written once,
  for exactly one event, so it carries that event's `trace_id` (32 lowercase hex, from `ctx.trace_id`) and `span_id`
  (16 lowercase hex when set, from `ctx.span_id`), indexed on `trace_id`. `sys.schema_migrations` rows carry the
  run's trace id.
- Amended 2026-11-01: this replaces the generated log-link tables (`<record>_log_links` for each record table and
  `<record>_change_log_links` for each change table) of the first decision.
- Business tables hold only opaque user ids; personal data will live only in an encrypted `iam.user_pii` (login spec);
  columns that may hold personal data are marked in the metadata and never logged.

## Consequences

- No application code can forget or fake identity: the database fills it.
- Write cost grows by one change row per event; reads are unchanged.
- The audit export follows record → change rows → trace and span ids → the log store (#50).
- Crypto-shredding (audit Level 2) can erase personal data without touching business tables.

## Alternatives considered

- A trace id column on each business row: links only one event, and many rows are written with no meaningful trace.
- A log-link table per record table and per change table (the first decision; superseded 2026-11-01): two more
  tables per record table and two more inserts per event, for a link the change row can hold itself.
- One generic link table for all tables: one pattern, but no foreign key can check it.
- Foreign keys or relationship tables for the identity columns: a lookup and lock per insert, or about 2–3× the write
  work, for a value that never changes.
- A single "principal" setting: does not separate the user from the app and the database login.
