# 0097. Lookup value changes after go-live are generated upgrade migrations

- Status: Accepted
- Date: 2026-12-02
- Source: issue "schema sync: upgrade migrations after go-live" (#120), its lookup item (the lookup half of "schema
  sync: upgrade logic for helper SQL and lookup values", #121, closed 2026-11-13); agreed by Claude and Gemini in
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/` (turns 43-54) and approved by the owner; built
  as Unit 7 of "Batch E: schema and database" (#198), plan
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/53-gemini.md` (private `capstone-governance-logs` archive); amends
  [0055](0055-helper-objects-keyed-and-fingerprinted.md)

## Terms

- **Lookup, soft delete, change table, migration:** see the [glossary](../../../glossary.md); in short, a lookup is a table
  of shared rows declared in code with `lookup()`, a soft delete marks a row deleted instead of removing it, and a
  change table records every insert, update and soft delete of its table's rows.
- **Lookup value diff (`LookupDiff`), retired lookup row:** see the [glossary](../../../glossary.md).
- **Schema sync, `tables.json`:** `tools-schema`'s command that writes a domain's next migration from its schema code,
  and the file in the migrations folder where it records what each migration left
  ([0046](0046-schema-sync-names-migrations.md), [0055](0055-helper-objects-keyed-and-fingerprinted.md)).
- **Custom migration:** an empty migration file that `drizzle-kit generate --custom` numbers in its journal, for SQL
  drizzle-kit does not write itself.
- **Go-live:** the point after which a tenant's migrations are never regenerated, only added to
  ([0095](../data-governance-and-audit/0095-per-tenant-go-live-flag.md)).
- **Cycle:** two or more rows that each take another's current value in one change (`a: X -> Y`, `b: Y -> X`).
- **Backfill:** a migration that updates existing rows after a schema change.

## Context

- A lookup's rows are declared in code and inserted by the migration that creates the lookup
  ([0090](../data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)). Committed migrations never change, so once a lookup existed,
  schema sync refused any change to its rows (#121): before go-live the domain's migrations were regenerated, but
  after go-live adding a role, renaming a category, or retiring a title had no generated path.
- The value column is unique and the unique constraint covers soft-deleted rows; a soft delete cannot be undone
  (the soft-delete trigger refuses it, critique R5-C5).
- The comparison was by position, so declaring the same rows in another order also counted as a change.

## Decision

- **Compared by key.** Schema sync compares each existing lookup's declared rows with the rows `tables.json` recorded,
  by key and in any order: a new key is added, a key whose value changed is updated, and a key no longer declared is
  retired.
- **Written as audited statements.** The schema helpers' `lookupSql(table, diff)` writes the change: each retired
  row's soft delete (`SET deleted_at`), each changed row's new value, then one `INSERT` of the added rows. Each
  statement touches live rows only and goes through the lookup's triggers, so the change table records it with the
  migration's user and trace id. Without a diff, `lookupSql(table)` still writes the creating migration's `INSERT`.
- **Updates ordered.** When one row takes the value another row is giving up, the row giving it up moves first. A
  cycle has no such order and is refused: the change takes two syncs.
- **Retired rows recorded.** `tables.json` keeps each lookup's retired rows (`retiredLookupRows`, left out when there
  are none, so existing records do not change). Declaring a retired key again, or using a retired value again, is
  refused.
- **One migration.** The upgrade follows any helper objects in the sync's migration. When nothing but lookups' rows
  changed, the file is a custom migration named after the lookups (`update_<schema>_<table>_table_lookup`,
  `lookupMigrationName`). A refusal writes nothing.

## Consequences

- Adding a role after go-live is a code change and one schema sync: no hand-written SQL
  (`libs/platform/shared/iam-data/tests/functional/schema-upgrade.test.ts` adds, changes and retires a lookup's rows
  on PostgreSQL and checks their change rows).
- A retired key or value is used up for good; a new key and a new value are needed instead.
- Swapping two values takes two syncs, through a value neither held.
- Reordering a lookup's declared rows writes no migration; `tables.json` records the new order.
- The other parts of #120 are decided separately: swapping the fuzzy matcher closed as not planned (owner,
  2026-12-02), and backfills on user-data tables are deferred until one is needed (#372).

## Alternatives considered

- Delete retired rows: references to them would break, and stored data is never removed once live.
- Undelete a retired key when it is declared again: the soft-delete trigger refuses an undelete, so the history of a
  row reads in one direction.
- Write lookup changes by hand with `schema add-sql`: `tables.json` would still record the old rows, so sync would keep
  refusing, and nothing would check that the SQL matches the declared rows.
- Swap values in one sync through a temporary value the tool picks: a value no one declared would enter the change
  history.
- Keep comparing by position: a reorder would look like a change to every row it moved.
