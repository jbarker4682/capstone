# 0055. Helper SQL as keyed, fingerprinted objects; every migration file recorded

- Status: Accepted
- Date: 2026-11-08
- Source: issue #140 (owner decisions of 2026-11-08 after the T059 acceptance consult,
  `specs/011-agent-chat-app/consults/t059-helper-migrations-acceptance/`; experiments in
  `specs/011-agent-chat-app/issues/140-helper-sql-migrations/experiments.md`); amends
  [0046](0046-schema-sync-names-migrations.md) and [0049](0049-swappable-fuzzy-matcher.md)

## Context

`schema sync` ([0046](0046-schema-sync-names-migrations.md)) appended one block of helper SQL (functions, triggers,
`FORCE` row-level security, grants) for each table a migration created, and refused when an existing table's block
would change. So adding a column to a table that already had rows could not be generated: the update and
change-record functions list the columns, and the new column needs its grants (T059). Rewriting a table's whole
block on every change was rejected by the owner. The matcher's setup and indexes ([0049](0049-swappable-fuzzy-matcher.md))
were also helper SQL, and fin's `USAGE` on `sys` was a hand-written migration. `schema add-sql` wrote an empty file
for hand-written SQL, which nothing checked, and nothing stopped a migration file from being edited after it was
written.

Experiments on PostgreSQL 17.11 and drizzle-kit 0.31.11 (issue #140) showed: the migrator can create the trusted
`pg_trgm` extension; `drizzle-kit generate --custom` numbers from its journal; drizzle-kit writes a table rename as
`ALTER TABLE ... RENAME TO`, which keeps the triggers pointing at the old function; dropping a function before the
trigger that uses it is replaced fails (2BP01), and creating an existing trigger fails (42710); a table-wide
`REVOKE` also removes that privilege's column grants.

## Decision

- **Helper objects.** The schema helpers export `helperObjects(table)` and `domainHelperObjects(tables)`: a list of
  objects, each with a key naming its PostgreSQL identity (function, trigger, `FORCE` row-level security, table
  grant, column grant, schema usage) and the SQL that creates it. Functions and their triggers are separate objects,
  written with `CREATE OR REPLACE`; grants are one object per role, privilege, and column; schema usage belongs to
  the domain, not to a table.
- **Fingerprints.** `migrations/tables.json` records each object's key and the sha256 of its SQL, per table and for
  the domain. A sync writes only the objects that were added, changed, or removed, in one migration with
  drizzle-kit's changes, in this order: functions, triggers, dropped triggers, dropped functions, revokes and
  `NO FORCE`, re-grants of column grants a revoke removed, grants and `FORCE`, then lookup rows. Removals are
  written from the recorded key. Objects that drizzle-kit drops with their table or column are not written again.
  A domain never revokes `USAGE` on the shared `sys` schema. When only helper objects changed, the file comes from
  `drizzle-kit generate --custom`, so the journal numbers it. Two objects with one key are a generator bug: sync
  refuses and writes nothing.
- **Renames are refused.** A table dropped and another created in one schema, or a column dropped and another added
  in one table, is refused before drizzle-kit runs; the developer drops in one sync and adds in the next. drizzle-kit
  therefore never needs a terminal, and always runs without one.
- **Matcher.** The trigram index is part of `table()`'s own indexes, so drizzle-kit writes and drops it. `migrate()`
  takes a required `extensions` list and installs each one into `sys` (`CREATE EXTENSION IF NOT EXISTS ... SCHEMA
  sys`) on every run; the migration job passes `REQUIRED_EXTENSIONS` from the schema helpers.
- **Migration files.** Every migration file is recorded in `tables.json` with its sha256. `schema sync` and `schema
  add-sql` refuse when a `.sql` file is not recorded, changed after it was written, or is recorded but missing.
  Developers never create or edit migration files by hand.
- **`schema add-sql --name <words> --file <path>`** takes the SQL from a file and refuses, writing nothing, SQL that
  does not parse as PostgreSQL 17 (`libpg-query`, PostgreSQL's own parser), SQL that does what the generators do
  (tables, columns, indexes, policies, schemas, `DO` blocks, and triggers, functions, or grants on the domain's
  generated tables and schemas, or on a table or function named without its schema), and SQL that fails when applied after every earlier migration. The apply runs the
  library's own `tests/functional/migration-candidate.test.ts` with `SCHEMA_CANDIDATE_MIGRATIONS` naming a temporary
  copy of the migrations plus the candidate, so the tool imports no platform library (AGENTS.md §1).

## Consequences

- A column added to a table with rows is one generated migration: drizzle-kit's `ADD COLUMN` and index, the replaced
  functions, and the new column's grants (`libs/platform/shared/iam-data/tests/functional/schema-upgrade.test.ts`).
- fin's hand-written `0001_grant_sys_usage_for_matcher.sql` is gone; that grant is generated. The iam and fin
  migrations were regenerated (pre-live), so local tenants are reinstalled.
- Renaming a table or column loses its data unless it is done another way; no spec needs one yet.
- `tools-schema` depends on `libpg-query`. A domain library needs a candidate test file for `schema add-sql`.
- Changing a lookup's rows is still refused (#121).

## Alternatives considered

- Rewrite a table's whole helper block whenever any part changes: simple, but replaces and re-grants objects that did
  not change, and the owner rejected it.
- Let drizzle-kit handle renames through its interactive question: needs a terminal, and a rename would leave the
  helper objects' keys (which name the table) pointing at the old name.
- Install `pg_trgm` in a migration or in bootstrap: a migration runs once per tenant and is not re-run if the
  extension is removed; bootstrap's `sys` step runs only when `sys` is new.
- Check add-sql's SQL by text or regular expressions: ruled out; the parse tree is exact.
- Other parsers (`@supabase/pg-parser`, `pgsql-ast-parser`, `node-sql-parser`): a 0.x release, a hand-written
  grammar with DDL gaps, and the weakest PostgreSQL DDL coverage respectively.
- tools-schema starts its own PostgreSQL for the apply: needs a new tools-test interface and new schema-entry
  exports, where the library's functional setup already bootstraps and migrates.
