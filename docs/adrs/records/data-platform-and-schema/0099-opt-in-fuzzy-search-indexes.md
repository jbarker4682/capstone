# 0099. Fuzzy-search indexes only on columns marked searchable

- Status: Accepted
- Date: 2026-12-02
- Source: the owner's decision D3 on trigram indexes (2026-12-01,
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/52-claude.md` (private `capstone-governance-logs` archive)); agreed by Claude and
  Gemini in `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/` (turns 75-78) and approved by the
  owner; built in the pre-live squash unit of "Batch E: schema and database" (#198), plan
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/77-gemini.md` (private `capstone-governance-logs` archive); amends
  [0049](0049-swappable-fuzzy-matcher.md); corrects spec 011's FR-061

## Terms

- **Searchable column (`searchable: true`):** see the [glossary](../../../glossary.md); in short, a text column marked in
  its `column()` options for the matcher's index and the `like` filter.
- **Matcher (`Matcher`), `pg_trgm`, trigram, GIN index, word similarity:** see the [glossary](../../../glossary.md).
- **Text dimension, reference, value column, measure:** the column roles of spec 011's data model: a dimension is a
  column rows are filtered and grouped by, a reference is a foreign key that shows the referenced table's value column
  (a category's label, a user's display name), and a measure is a number that is summed or averaged.
- **`like`, `contains`:** the dataset filters for a fuzzy match (the matcher's operator) and a substring match
  (`ILIKE`).
- **`sys` schema, `USAGE` on a schema:** the tenant schema the migrator owns, which holds the migration history and
  the matcher's extension; `USAGE` is the privilege to use the objects in a schema, which a role needs to run the
  matcher's operator.
- **FR-061:** a functional requirement of spec 011 (`specs/011-agent-chat-app/spec.md:419-424`).
- **Pre-live baseline (squash):** see [0100](0100-pre-live-baseline-migrations.md).

## Context

- [0049](0049-swappable-fuzzy-matcher.md) put the matcher's GIN trigram index on every text dimension: 42 indexes,
  in iam (9), fin (2), chat (29) and the migration job's test fixture fxt (2).
- Only fin's datasets run filters. The text columns their `like` and `contains` reach are `fin.expenses.description`,
  `fin.categories.label` (what a category reference shows) and `iam.user_profiles.display_name` (what a user
  reference shows, `iam-data/src/schema/users.ts:23`). The other 39 indexes were written on every insert and update
  and served no query.
- Each indexed table also gave its readers `USAGE` on `sys` for the matcher's operator, so chat's writer group held a
  grant it never used.
- The column metadata offered `like` on every text column by its type alone.

## Decision

- **Opt in per column.** `column(builder, { searchable: true })` marks a text dimension. `matchColumns`
  (`libs/platform/shared/iam-data/src/helpers/matcher.ts`) picks a table's own text dimensions that carry the mark; a
  reference is matched through its referenced table's value column, which that table marks. A mark on any other
  column (a measure, a key, a reference, a column that is not text) is refused with a `TypeError` naming the table
  and the column.
- **One rule, three uses.** The marked columns decide the index `table()` declares, the `USAGE` on `sys` the helper
  objects grant (`domainHelperObjects`, `readHelperObjects`), and where the metadata offers `like`: on a column whose
  entered column (the column itself, or a reference's value column) is searchable. `eq`, `in` and `contains` stay on
  every text column.
- **Three marks.** `fin.expenses.description`, `fin.categories.label` and `iam.user_profiles.display_name`. The other
  39 indexes are gone with the pre-live baseline ([0100](0100-pre-live-baseline-migrations.md)), so no migration drops
  them.
- **Checked both ways.** The migration job's whole-schema check
  (`apps/platform/db-migrate/app/tests/functional/schema-rules.ts`) compares each table's trigram indexes with its
  searchable columns: every searchable column has its index, and no other column has one.
- **FR-061 corrected here.** Its sentence "`table()` declares the GIN trigram index on each text dimension"
  (`specs/011-agent-chat-app/spec.md:421-422`) now reads: on each text dimension marked `searchable`. Spec 011's files
  stay closed (owner, Q1, 2026-12-02), so this record is the correction.

## Consequences

- Fin's datasets offer the same operators as before: their three text columns are the three marked.
- Chat's writer group and the fixture's groups no longer get `USAGE` on `sys`; iam's audit reader and fin's groups
  keep it.
- A text column a dataset should fuzzy-match needs `searchable: true`; one schema sync then writes its index and the
  readers' `USAGE` on `sys` (`libs/platform/shared/iam-data/tests/functional/schema-upgrade.test.ts`).
- `contains` on an unmarked column runs without an index, as a scan.
- A domain never revokes `USAGE` on `sys` (`tools/schema/README.md`), so a mark removed after go-live drops its index
  and its `like`, but the table's readers keep the grant.

## Alternatives considered

- Keep an index on every text dimension: 39 indexes that no query uses, each written on every change.
- Derive the indexed columns from what the datasets reach: the schema helpers would depend on the query layer, which
  depends on them.
- Leave `like` on every text column: on a table without a mark, its readers have no `USAGE` on `sys`, so `like` would
  fail with a permission error, and the index and the filter would no longer follow one rule.
- Check the mark when `table()` registers the table: it would repeat the column-role rules in a second place, and miss
  a reference, which a column's own options cannot tell apart from a plain text column.
