# 0048. Column roles and value resolution from metadata

- Status: Accepted; amended 2026-11-28 (the soft-delete columns are internal, #326)
- Date: 2026-11-04
- Source: spec 011 owner decisions (research R21; FR-038, FR-055, FR-057, FR-060, FR-062); refines
  [0035](0035-schema-as-code.md) and [0042](../frontend-and-federation/0042-generic-results-and-presentational-table.md); amendment: owner,
  2026-11-28 (#326)

## Terms

- **Column role:** the part a column plays, deduced from the schema: a dimension (a value to filter or group by), a
  measure (a number to add up), an audit time or audit user (when a row was created or updated, and by whom), a key
  (an id that links rows), or internal (bookkeeping no user needs, such as the app version that wrote a row).
- **Dataset:** a table users read through the generic list and summary operations; its metadata lists the columns
  they may use.
- **Reference:** a foreign key (a column that holds another table's id), shown by that table's value column instead
  of the id.
- **`meta`:** the optional block on a column in a schema module, for what the schema cannot tell.
- **base64url:** a text encoding of bytes that is safe in a URL or a header.
- **Lookup, soft delete, RLS (row-level security):** see the [glossary](../../../glossary.md).

## Context

The system is meant to answer any question over any data, with views, tables, filters, and sorts a user defines and
a UI generated from metadata. The first schema helpers made metadata opt-in: a column existed for users only when its
schema listed a `meta` block with a label, a display kind, and its operators. So most columns (when a row was added,
by whom) could not be filtered or shown, every column's operators were written by hand, labels (a UI concern) lived
in the data layer, results showed foreign keys as ids, and a lookup's value set was not in the metadata of the column
that used it.

## Decision

- Rows are restricted by row-level security; columns are not. Every column's role is deduced from the schema:
  dimension, measure, audit time, audit user, key, or internal. Dimensions, measures, audit times, and audit users are
  visible, filterable, and sortable; keys (primary, foreign, and relationship keys that are not a dimension) and
  internal columns (app id, app version, database role) are not. A domain column may override its role once.
- Amended 2026-11-28 (#326): narrowed, not reversed. Audit times (`created_at`, `updated_at`) and audit users
  (`created_by_user_id`, `updated_by_user_id`) stay visible; the soft-delete columns `deleted_at` and
  `deleted_by_user_id` join the internal ones. Every read already leaves deleted rows out (`deleted_at IS NULL`, from
  the raw column, not from metadata), so both are null in every row a read returns, and publishing them only invited
  a filter that matches nothing: a live eval showed the model filtering on `deletedAt`, the empty summary card of
  #326. Reads and the update trigger are unchanged: the trigger refuses a change to a key or identity column, never
  to a column for being internal.
- Operators, grouping, and aggregates follow from role and type, never from a per-column list. `meta` holds only what
  the schema cannot tell: `pii`, a measure unit, and the role override.
- No column label is stored or returned; labels are the UI's. Only lookup values are stored.
- A reference (a foreign key that is a dimension or an audit user) is shown, filtered, grouped, and sorted by the
  referenced table's value column, which that table declares once (`categories.label`;
  `user_profiles.display_name` for users). One join rule from the foreign key metadata does it for every column.
- A column with a defined value set carries it in its metadata: an inline list or a lookup. Lookups are declared with
  their values in the schema module and generated into migrations; their value column is unique; inputs and filters
  name values.
- Only domain record tables are datasets. Lookups appear as values; system tables (`iam.*`, `sys.*`) and change
  tables are not datasets. Change tables feed auditable views (a record's history, changes since a time).
- Results carry rows as `{ ref, values }`: `ref` is an opaque row handle (the base64url primary key, unsigned, since
  row-level security already refuses another user's row) that commands take; ids never appear in `values`.

## Consequences

- A new column is visible, typed, and filterable with no metadata written; a new lookup needs only its declaration.
- The query engine joins references, so lists and summaries cost a join per reference column used.
- User names need a home: `iam.user_profiles` holds the display name, marked personal (FR-052 amended).
- The identity user columns become foreign keys to `iam.users`, so they can be resolved.
- Clients keep a label catalog keyed by dataset and column key.

## Alternatives considered

- Opt-in `meta` per column (the first design): hides columns by default and repeats operator lists in every schema.
- Labels in metadata with a UI override: two sources for one UI concern.
- Returning ids with a `display` hint and letting clients look values up: every client reimplements the join, and
  filters and sorts on the server would still use ids.
- A signed `ref`: a secret per service for no gain over row-level security.
