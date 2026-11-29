# Contract: schema modules, helpers, and generated artifacts

Research R16, R20, R21, R22. A domain's schema module is the single source of its tables and everything derived from
them. *(Amended 2026-11-04, owner: metadata is deduced from every column, lookups are declared with their values, no
column labels, a swappable matcher. Amended 2026-11-08, issue #140 and ADR 0055: helper SQL is a list of keyed,
fingerprinted helper objects that schema sync upgrades in place; every migration file is recorded; `schema add-sql`
takes checked SQL from a file.)*

## Defining a domain

```ts
// libs/platform/shared/fin-data/src/schema/: one file per table (categories.ts, expenses.ts), re-exported with the
// domain by src/schema/index.ts; shown here in one block
import { users } from 'platform-shared-iam-data';      // iam.users (T043)
import { bigint, changesOf, column, date, domain, lookup, numeric, table, text } from 'platform-shared-iam-data/schema';

export { domainHelperObjects, helperObjects, lookupRows, lookupSql, requiredTables } from 'platform-shared-iam-data/schema';
export const fin = domain('fin', { dependsOn: ['iam'] });
export const finSchema = fin.schema;                    // the pgSchema, so drizzle-kit writes CREATE SCHEMA

// A lookup: the table, its unique value column, soft delete, and its rows, all generated (FR-060)
export const categories = lookup(fin, 'categories', {
  columns: { id: text('id').primaryKey(), label: text('label').notNull() },
  value: 'label',                                       // unique; what a reference to it shows
  values: [
    { key: 'food', value: 'Food' }, { key: 'transport', value: 'Transport' }, { key: 'housing', value: 'Housing' },
    { key: 'utilities', value: 'Utilities' }, { key: 'entertainment', value: 'Entertainment' },
    { key: 'health', value: 'Health' }, { key: 'other', value: 'Other' },
  ],
  grants: { fin_reader: ['select'], fin_writer: ['select'], audit_reader: ['select'] },
});
export const categoryChanges = changesOf(categories);   // fin.category_changes

export const expenses = table(fin, 'expenses', {
  kind: 'user-data',                                    // adds owner_user_id, forced RLS, owner policies
  owner: () => users.id,                                // the row owner: owner_user_id references iam.users (id)
  softDelete: true,
  grants: { fin_reader: ['select'], fin_writer: ['select', 'insert', 'update', 'soft-delete'], audit_reader: ['select'] },
  indexes: [['ownerUserId', 'spentOn']],                // expenses_owner_user_id_spent_on_idx
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),   // key (deduced)
    spentOn: date('spent_on').notNull(),                                               // dimension (deduced)
    description: column(text('description').notNull(), {                              // dimension (deduced)
      meta: { pii: 'possible' },
      rules: { minLength: 1, maxLength: 200, trim: true },
    }),
    categoryId: text('category_id').notNull().references(() => categories.id),        // dimension, shown as label
    amount: column(numeric('amount', { precision: 12, scale: 2 }).notNull(), {         // measure (deduced)
      meta: { measure: { unit: 'currency', currency: 'USD' } },
      rules: { minValue: { value: '0', exclusive: true } },
    }),
  },
});
export const expenseChanges = changesOf(expenses);      // fin.expense_changes
```

`meta` holds only what the schema cannot tell: `pii`, a measure unit, and an optional `role` override (one per
column, for example `role: 'dimension'` on a numeric code). It has no `label`, `kind`, `sort`, `filter`, `group`,
`aggregate`, or `display`: those are deduced (below). A table that other tables reference declares its value column
once: a lookup by its `value`; `iam.users` with `value: (): PgColumn => userProfiles.displayName` (stored as
`valueColumn` on the table record), a column of a table with a unique foreign key to it (1:1). `iam.users` also sets
`users: true`, which marks the identity table so its own `*_by_user_id` columns get no self-referential foreign keys.

Helper names (settled in T039, T040; `helperSql` replaced by `helperObjects` and `domainHelperObjects` 2026-11-08): `domain`, `table`, `column`, `changesOf`, `helperObjects`, `domainHelperObjects`, `requiredTables`,
`datasetMetadata`, and Drizzle's column builders re-exported, from `platform-shared-iam-data/schema`; added
2026-11-04: `lookup`, `matcher`, and `recordInfo(table)` (`{ primaryKey, softDelete }`, for generic operations); also
`lookupRows`, `lookupSql`, `valueSchema`, `writableColumns`, `describeDomain`, `orderDomains`, `groupsOf`, and
`auditDomain`. A column is a
plain Drizzle builder, named explicitly in snake_case; `column(builder, { meta, rules })` attaches its metadata and
value rules and returns the builder itself, so Drizzle's types are unchanged. Each rule (`minLength`, `maxLength` with `trim`, `minValue` and `maxValue` (both `{ value, exclusive }`, number
columns only), `pattern`, `oneOf`) becomes one clause of the column's `<table>_<column>_check` constraint and the matching field
constraint, so check SQL is never parsed. A `numeric(p, s)` column's `pattern` constraint comes from its precision and
scale. `grants` privileges are `select`, `insert`, `update` (added 2026-11-04), `soft-delete`, or `{ select: [column keys] }` for a column-list
`SELECT` (`iam.users`); the type has no `DELETE`, `TRUNCATE`, `REFERENCES`, or `TRIGGER`. `indexes` lists
multi-column indexes as column keys, the helpers' own (`ownerUserId`, `createdAt`) included, each named
`<table>_<columns>_idx`; drizzle-kit generates them like any index (T043).

`iam.users`, `iam.user_profiles`, and `iam.apps` use `kind: 'system'`. A user-data table names its row owner's table with
`owner: () => users.id`. The **row owner** is the user a row belongs to (`owner_user_id`); it is not the **table
owner**, the PostgreSQL role that created the table, which is always the tenant migrator.

## What the helpers add to every table

| Table | Change table | Soft delete | Row-level security |
|---|---|---|---|
| `kind: 'user-data'` | yes | with `softDelete: true` | `ENABLE` + `FORCE`, the policies below |
| `lookup()` (e.g. `fin.categories`; replaces `kind: 'reference'`, amended 2026-11-04) | yes | always | none |
| `kind: 'system'` (`iam.users`, `iam.user_profiles`, `iam.apps`) | yes | with `softDelete: true` | none |
| change tables (`changesOf(table)`) | — | — | as their record's table, with `audit_read_every_user`, `history_insert`, and (user data) `read_accessible_changes` |
| `sys.schema_migrations` | — | — | none |

| Applies to | Added automatically |
|---|---|
| every table | identity columns and their defaults; `created_at` index; `BEFORE DELETE` and `BEFORE TRUNCATE` triggers calling `sys.refuse_change()`, so no role, not even the owning migrator, can hard-delete or empty it (FR-045, critique R7-C2); a `BEFORE INSERT` trigger that overwrites the identity columns for every role, the owning migrator included (critique R4-C6); the table's grants, `INSERT` per column and never on identity, `owner_user_id`, or `deleted_*` columns (critique R6-C3); `USAGE` on the schema for every granted role, a helper object of the domain (granted when a table first grants the role, revoked when none does; `USAGE` on `sys` is never revoked) |
| tables with a change table | `changesOf(table)`, the `<record>_changes` Drizzle table (record id, row owner when present, kind, before, after, `trace_id` from `ctx.trace_id`, `span_id` from `ctx.span_id` when set, identity; checks on kind, trace, and span; indexes on `created_at`, the record id, and `trace_id`; for user data, its two policies), which the schema entry must export; the record's `SECURITY DEFINER` change trigger; the change table's refuse-change and refuse-truncate triggers; no opt-out (critique R3-C7) |
| every record table (amended 2026-11-04) | the five `updated_*` columns (null until the first update), the all-or-none check, a `BEFORE UPDATE` trigger that fills them on each update; foreign keys from `created_by_user_id`, `updated_by_user_id`, and `deleted_by_user_id` to `iam.users` |
| `update` grant (added 2026-11-04) | `UPDATE` on the table's dimension and measure columns (from their roles, never keys, identity, or internal columns) for the granted role |
| `softDelete: true` | the five `deleted_*` columns, the all-or-none check, `UPDATE (deleted_at)` for roles granted `soft-delete`, and the `BEFORE UPDATE` trigger that fills the other four from the context and `session_user` |
| `lookup()` (added 2026-11-04) | a unique constraint on the value column; the declared rows, generated into the domain's seed migration and filled with identity by the migration job's context |
| text dimensions (added 2026-11-04; amended 2026-11-08) | the matcher's index (`pg_trgm`: `<table>_<column>_trgm`, `GIN (<column> sys.gin_trgm_ops)`), one of `table()`'s own indexes, so drizzle-kit writes and drops it; `USAGE` on `sys` for the roles that select the table. The extension is not in any migration: `migrate()` installs `REQUIRED_EXTENSIONS` into `sys` on every run |
| `user-data` | `owner_user_id uuid not null default current_setting('ctx.user_id')::uuid references iam.users`; its index; `ENABLE` + `FORCE` row-level security; `read_accessible_non_deleted` (roles granted only `select`), `read_accessible_all` (roles granted `soft-delete`), `insert_own`, `update_accessible` (roles granted `update` or `soft-delete`), and `audit_read_every_user`, for the granted roles; on its change table, `read_accessible_changes` for roles granted only `select` ([roles.md](./roles.md)) |

Trigger SQL is generated into the domain's migration with the rest (FR-039). drizzle-kit writes the schemas, tables
(change tables included, since they are exported Drizzle tables), columns, indexes (the matcher's included), foreign
keys, `ENABLE` row-level security, and policies; drizzle-orm 0.45 cannot express `FORCE` row-level security,
functions, or triggers (research R16, re-check T030). The schema helpers describe those as **helper objects**: the
schema entry's `helperObjects(table)` and `domainHelperObjects(tables)` exports return `{ key, sql }` items, each
keyed by its PostgreSQL identity (function, trigger, `FORCE` row-level security, table grant, column grant per role,
privilege, and column, schema usage). Functions and their triggers are separate objects written with `CREATE OR
REPLACE`. `tables.json` records each object's key and the sha256 of its SQL; `schema sync` writes only the objects
that were added, changed, or removed, in the same migration as drizzle-kit's changes and after them: functions,
triggers, dropped triggers, dropped functions, revokes and `NO FORCE`, re-grants of column grants a revoke removed,
grants and `FORCE`, then a created lookup's rows. Removals are written from the recorded key; objects drizzle-kit
drops with their table or column are not written again; two objects with one key are refused (ADR 0055). A
**required table** is one that must be exported whenever another is: the entry's `requiredTables(table): readonly
PgTable[]` export names them (a record table's change table), and `schema sync` refuses when one is missing.
Existing roles are declared with `pgRole(name).existing()`.
Hand-written migrations are only for seed rows, backfills, and grants on objects no schema module defines (the `iam`
seed's grants on `sys`), written with `schema add-sql --file`, numbered in the same sequence, and covered by the
checksum history. **Developers never create or edit migration files by hand**: `tables.json` records every file's
sha256, and both commands refuse a file that is unrecorded, changed, or missing.

A table definition without `kind`, or a user-data table without an `owner`, does not type-check.

Change tables:

- **Names** come from the singular record name: a name ending in `ies` ends in `y` instead, any other drops its
  final `s` (`fin.categories` → `fin.category_changes`, `fin.expenses` → `fin.expense_changes`). So `table()` refuses
  a name that is not plural, and a table without exactly one primary-key column, which `<record>_id` references.
- **Kinds** are `created`, `updated`, and `soft_deleted` (amended 2026-11-04), the same words as audit actions; the
  `kind` column declares them as an inline value list.
- **Images**, the `before` and `after` row snapshots, are `jsonb` objects that hold every value as text (or null),
  so no value passes through a number (`"0.10"` stays `"0.10"`).
- **Updates** that change dimension or measure columns write kind `updated` (amended 2026-11-04); an update that
  changes a key or identity column raises `feature_not_supported`, so no change goes unrecorded.
- **Reading**: readers (the audit trail) query the exported Drizzle table, e.g. `expenseChanges`; `changesOf` returns
  the same object for the same record table.
- **Loops over the schema entry's exports** (e.g. `finDatasets`) skip change tables: they are not record tables.

## Metadata (read by spec 012's tools and the result shape; amended 2026-11-04)

Deduced for every column of a dataset by fixed rules (data-model.md "Column roles"): `role` (dimension, measure,
audit time, audit user, key, internal), `type` (`text`, `date`, `timestamp`, `decimal`, `integer`), `filters`
(operators from the type: text `eq` `in` `contains` `like`; date and timestamp `eq` `range`; numbers `eq` `in`
`range`), `sortable`, `group` (dimensions: `true`, or `month` and `year` for dates and timestamps), `aggregates`
(measures: `sum`, `avg`, `min`, `max`; `count` is always available), `values` (the value set: an inline list from a
`oneOf` rule, or a lookup's declared values, which are static because the lookup is declared in code; null for an
open set such as user names), `measure` (the unit, from `meta`), `pii` (from `meta`), and `constraints` (`FieldConstraints`:
`{ required, minLength, maxLength, trim, minValue, maxValue, pattern }`, from the column definition and its rules). Only visible columns are listed: keys and
internal columns (the soft-delete columns `deleted_at` and `deleted_by_user_id` among them, amended 2026-11-28, #326)
are left out. A reference column is listed under its own key with the referenced value column's
type and value set (`categoryId`: text, the seven category values). No `label`: the UI owns labels. Exported per
domain as `finDatasets`, one entry per dataset (domain record table), plain data with no Drizzle types. The same
definitions give the domain's value schemas (`drizzle-zod` plus the rules), which the server always uses; the
constraints are a convenience for clients, never a substitute.

## Matcher (the `like` operator; added 2026-11-04, research R22)

```ts
// libs/platform/shared/iam-data/src/helpers/matcher.ts
export interface Matcher {
  readonly name: string;                                   // e.g. 'pg_trgm'
  readonly extension: string;                              // 'pg_trgm', installed into sys by migrate() (2026-11-08)
  index(table: string, column: ExtraConfigColumn): IndexBuilder; // <table>_<column>_trgm USING gin (<column> sys.gin_trgm_ops)
  condition(column: SQLWrapper, term: string): SQL;        // <column> OPERATOR(sys.%) $1, which the index can use
}
export const matcher: Matcher = pgTrgmMatcher;             // the one selection line
export const REQUIRED_EXTENSIONS: readonly string[] = [matcher.extension]; // passed to migrate() by the job
```

The query engine calls `condition()` directly (no wrapping database function), so PostgreSQL inlines it and uses the
index. Swapping the matcher means writing another `Matcher` and changing the selection line; `table()` then builds
the new indexes, `schema sync` writes the migration that replaces them, and `migrate()` installs the new extension. Operators, metadata, and results do not change. One shared test
suite runs against the selected matcher: a typo matches, an unrelated word does not, `%` and `_` are literal.

## Generated artifacts and bins (`tools-schema`)

Usage, naming rules, and flow diagrams: [tools/schema/README.md](../../../tools/schema/README.md); decision: ADR 0046.

Library convention, at each domain library's root:

| Path | What |
|---|---|
| `src/schema/index.ts` | the schema entry: re-exports one file per table (with each record table's change table), the domain's `pgSchema`, `helperObjects`, `domainHelperObjects`, `lookupRows`, `lookupSql`, and `requiredTables` |
| `migrations/NNNN_<name>.sql` | migrations written by `schema sync` and `schema add-sql`, applied in order by `migrate()` |
| `migrations/meta/` | drizzle-kit's journal and snapshots, which the next `generate` diffs against |
| `migrations/tables.json` | tools-schema's record as of the last migration: `migrations` (each file and its sha256), `helpers` (the domain's helper objects), and `tables` (each table's columns and other parts as plain data, the migration that created it, its `helpers`, and a lookup's rows); a helper object is recorded as `{ key, sha256 }` |
| `tests/functional/migration-candidate.test.ts` | applies the folder in `SCHEMA_CANDIDATE_MIGRATIONS` to a throwaway tenant for `schema add-sql`; skipped when it is not set |
| `erd.md` | the Mermaid `erDiagram` from the tables' columns, keys, and references |

There is no `drizzle.config.ts`: the tool passes drizzle-kit `--dialect postgresql --schema src/schema/index.ts --out
migrations --prefix index`. tools-schema imports `src/schema/index.ts` by path at run time (tables are the exports
`is(value, PgTable)` accepts, read with `getTableConfig`), so it has no project dependency on the domain libraries
and no cycle (critique R7-C5, R4-C17).

| Command (`schema` bin) | Does | Fails when |
|---|---|---|
| `schema sync` | compares the schema with `tables.json`; when tables changed, runs `drizzle-kit generate --name <derived>` (never with a terminal); when only helper objects changed, `drizzle-kit generate --custom --name <derived>`; writes the helper objects that changed and a created lookup's rows after drizzle-kit's SQL; updates `tables.json` and `erd.md`; prints the files written | a migration file is unrecorded, changed, or missing; two helper objects share a key; a lookup's rows would change (#121); a table is dropped and another created in one schema, or a column dropped and another added in one table (renames are not supported: drop in one sync, add in the next); drizzle-kit exits non-zero or writes to stderr; tools-schema and drizzle-kit disagree about whether there is a change (drizzle-kit runs even when tools-schema finds no table change, and must then write nothing); a table that `requiredTables` names is not exported (exit 1, nothing written) |
| `schema add-sql --name <words> --file <path>` | the SQL in `<path>` (seed rows, backfills) as the next numbered migration, recorded in `tables.json` | the name is not lowercase words joined by underscores (exit 2); a migration file problem as for sync; no migration yet; the SQL does not parse as PostgreSQL 17 (`libpg-query`); a statement creates, alters, renames, or drops a table, column, index, policy, or schema, is a `DO` block, or creates a trigger, function, or grant on the domain's generated tables or schemas, on a table or function named without its schema, or on all tables in one of the domain's schemas; the SQL fails when applied after every earlier migration (the library's candidate test) |

Migration names come from what changed: `create_fin_expenses_table`, `add_note_column_to_fin_expenses_table`,
`alter_amount_column_in_fin_expenses_table`, `drop_memo_column_from_fin_expenses_table`, `alter_fin_expenses_table`
(indexes, keys, or policies), joined with `_and_`; a change table created with its record table is not named, so
the first `fin` migration is `create_fin_categories_and_expenses_tables`; past 80 characters `update_fin_<tables>_tables`, then
`update_fin_<n>_tables`. A migration that changes only helper objects is `update_fin_expenses_table_helpers`, or
`update_fin_schema_helpers` for the domain's own objects. Which file a table is defined in plays no part.

Each domain library has a `schema-sync` script (`schema sync`), its own Nx target, marked uncached because it writes
into the source tree; it is not part of `lint`. A pre-commit hook that runs `pnpm nx affected -t schema-sync` and
fails the commit when sync changed files (FR-040) is planned (#108) and not built yet; until then sync is run by hand. Generated migrations, `meta/`, `tables.json`, and `erd.md` are committed; migrations are reviewed
like code, and never edited after they are applied (spec 010 checksum rule).

*(Added 2026-11-04, owner; amended 2026-11-08, issue #140.)* Before go-live, a schema change may regenerate the
domain's migrations from scratch (delete `migrations/`, run `schema sync`, then `schema add-sql --file` for the
hand-written seeds) and local tenants are reinstalled. `schema sync` also upgrades an applied schema: a column added
to a table with rows is one migration holding drizzle-kit's change, the replaced functions, and the new column's
grants (`libs/platform/shared/iam-data/tests/functional/schema-upgrade.test.ts`). Changing a lookup's rows is still
refused and tracked by #121.
