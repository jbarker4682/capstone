# 0056. Records are updated in place, and each update is recorded

- Status: Accepted
- Date: 2026-11-04
- Source: spec 011 owner decisions (research R21, "Updates are in this spec"; the two acceptance scenarios added to
  spec.md on 2026-11-04); partly supersedes [0038](0038-roles-and-row-level-security.md) (updates only on
  soft-delete columns) and amends [0039](0039-identity-history-and-log-links.md) (change kinds)

## Terms

- **Identity columns, Group (group role), Owner policy (`update_accessible`), Change row, change kind, Soft delete,
  Trace and span ids:** see the [glossary](../../../glossary.md) (Group (group role) is under Group role, login; Owner
  policy (`update_accessible`) is under RLS (row-level security); Change row, change kind is under Change table,
  change event; Trace and span ids is under Trace ID).
- **Column roles (dimension, measure, internal), Migrator, Spec (FR, SC, research R), Supersede, Trigger:** see the
  [ADR index](../../README.md#terms).
- **`current_user`, `session_user`, Request context (`ctx.*`):** see the
  [Data Governance and Audit terms](../../data-governance-and-audit-000.md#terms).
- **`update` and `soft-delete` grants:** privileges a schema module gives a group: `update` allows `UPDATE` on
  dimension and measure columns, `soft-delete` allows `UPDATE` on `deleted_at` alone.
- **`BEFORE INSERT` and `BEFORE UPDATE` triggers:** database functions that run automatically just before a row is
  added or changed, and can set its values or refuse the write.

## Context

[0038](0038-roles-and-row-level-security.md) allowed updates only on the soft-delete columns, and
[0039](0039-identity-history-and-log-links.md) listed the change kinds as `created` and `soft_deleted`, with `updated`
left for later. When the owner settled the metadata model ([0048](../data-platform-and-schema/0048-column-roles-and-value-resolution.md)), they
brought updates into spec 011: a user changes an expense's amount or category, and the history must show the values
before and after, who changed them, and the trace of the change. 0048 recorded the rest of research R21 but not this
decision.

## Decision

- A group may be granted `update`. It grants `UPDATE` only on a table's dimension and measure columns, never on keys,
  identity columns, or internal columns. `soft-delete` still grants `UPDATE` on `deleted_at` alone. The owner policy
  `update_accessible` limits both to the acting user's rows. `fin_writer` has both on `fin.expenses`.
- Every record table has five `updated_*` columns (`updated_at`, `updated_by_user_id`, `updated_by_app_id`,
  `updated_by_app_version`, `updated_by_db_role`), null until the first update. A `BEFORE UPDATE` trigger fills them
  from the request context and `session_user` when a dimension or measure changes, and keeps them as they were
  otherwise, so no caller can set them.
- An update that changes a dimension or measure writes one change row of kind `updated`, holding the row before and
  after, with the event's trace and span ids. The change kinds are now `created`, `updated`, and `soft_deleted`, the
  same words as audit actions. A soft delete alone is not an update: it writes a `soft_deleted` row.
- Changing a key (the primary key or the row owner) or an identity column is refused, and so is changing a
  soft-deleted row.
- The `created_*` columns are set by a `BEFORE INSERT` trigger for every role, the owning migrator included, not only
  by column defaults. The same trigger clears the `updated_*` columns on insert, and the `deleted_*` columns on
  tables with soft delete.

## Consequences

- A record's history shows every edit with its values before and after; nothing is overwritten without a change row.
- An update costs one change row, as a creation or soft delete does.
- A column added later gets its `UPDATE` grant and its place in the update and change functions from the generated
  helper objects ([0055](../data-platform-and-schema/0055-helper-objects-keyed-and-fingerprinted.md)).
- The login spec widens the same owner condition for updates as for reads; nothing else changes.

## Alternatives considered

- Append-only versions (a new row for each edit): every read must pick the latest version, and the change table
  already holds the history.
- Soft delete and re-insert: the edited record gets a new id, so its history splits across two records and any
  reference to it breaks.
