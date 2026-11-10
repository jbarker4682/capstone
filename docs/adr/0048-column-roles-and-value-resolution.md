# 0048. Column roles and value resolution from metadata

- Status: Accepted
- Date: 2026-11-04
- Source: spec 011 owner decisions (research R21; FR-038, FR-055, FR-057, FR-060, FR-062); refines
  [0035](0035-schema-as-code.md) and [0042](0042-generic-results-and-presentational-table.md)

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
