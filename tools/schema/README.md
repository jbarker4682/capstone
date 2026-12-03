# tools-schema

Keeps a domain library's migrations, `migrations/tables.json`, and `erd.md` in step with its schema. Contract:
[specs/011-agent-chat-app/contracts/schema-dsl.md](../../specs/011-agent-chat-app/contracts/schema-dsl.md); decisions:
[ADR 0046](../../docs/adr/0046-schema-sync-names-migrations.md),
[ADR 0055](../../docs/adr/0055-helper-objects-keyed-and-fingerprinted.md),
[ADR 0097](../../docs/adr/0097-lookup-value-upgrade-migrations.md).

## Use

A domain library (e.g. `libs/platform/shared/fin-data`) devDepends on `tools-schema` and adds scripts, which Nx turns
into targets:

```json
"schema-sync": "schema sync",
"schema-add-sql": "schema add-sql"
```

| Command | Does | Refuses (exit 1, nothing written) |
|---|---|---|
| `schema sync` | Writes the next migration when the schema, its helper objects, or an existing lookup's rows changed, named after the change: drizzle-kit's statements, then the helper objects that were added, changed, or removed, then a created lookup's rows and an existing lookup's added, changed, and retired rows (ADR 0097). Updates `migrations/tables.json` and `erd.md`; prints the files it wrote. | A migration file is not recorded in `tables.json`, changed after it was written, or is missing; two helper objects share a key (a schema helpers bug); a lookup declares a retired key or value again, or two of its rows trade values in one sync (change them in two syncs); a table is dropped and another created in one schema, or a column dropped and another added in one table (a rename: drop in one sync, add in the next); drizzle-kit fails, or tools-schema and drizzle-kit disagree about the change (drizzle-kit also runs when tools-schema finds no table change, and must then write nothing: it notices what `tables.json` does not record, such as an index's operator class or sort order); a table that `requiredTables` names is not exported. |
| `schema add-sql --name <words> --file <path>` | Writes the SQL in `<path>` (seed rows, backfills, grants on objects no schema defines) as the next numbered migration and records it in `tables.json`. | The name is not lowercase words joined by underscores (exit 2); a migration file problem as for sync; the domain has no migration yet; the SQL does not parse as PostgreSQL 17; a statement does what the generators do (below); the SQL fails when applied after every earlier migration. |

`schema add-sql` refuses statements that create, alter, rename, or drop tables, columns, indexes, policies, or schemas;
`DO` blocks (their bodies cannot be checked); and triggers, functions, and grants on the domain's generated tables
and schemas. A function, or a table in a trigger or grant, named without its schema is refused too (it resolves
through `search_path`), and so is a grant or revoke on all tables in one of the domain's schemas. The SQL is read from PostgreSQL's own parse tree
(`libpg-query`), never from the text. The apply runs the library's own
`tests/functional/migration-candidate.test.ts` with `SCHEMA_CANDIDATE_MIGRATIONS` naming a temporary folder that holds
the migrations plus the candidate; the test bootstraps a throwaway tenant and migrates it, so tools-schema imports no
platform library.

**Never create or edit a migration file by hand.** Every file under `migrations/` is written by `schema sync` or
`schema add-sql`, and `tables.json` records each one's sha256; both commands refuse a file that is unrecorded or
changed. To change a migration before go-live, regenerate the domain's migrations (below); after go-live a change is
a new migration.

Functional tests that apply a fixture schema without a migrations folder import `migrationSql(schemaModule)` from
`tools-schema`: the SQL a first migration would hold, drizzle-kit's statements followed by the helper objects and
lookup rows, as sync writes them. It refuses a missing required table the same way.

`schema-sync` writes into the source tree, so the library marks the target uncached. Run it after a schema change and
commit what it writes; a pre-commit hook that runs it is planned (#108) and not built yet.

## Library convention

| Path (library root) | What |
|---|---|
| `src/schema/index.ts` | The schema entry: re-exports one file per table, a `pgSchema`, and `helperObjects(table)`, `domainHelperObjects(tables)`, `lookupSql(table, diff?)` (the seed `INSERT`, or given a `LookupDiff` the upgrade), `lookupRows(table)`, and `requiredTables(table)` (the schema helpers provide all five). A required table must be exported whenever the table that names it is, e.g. a record table's change table (`export const expenseChanges = changesOf(expenses)`) |
| `migrations/NNNN_<name>.sql` | Migrations from `schema sync` and `schema add-sql`, applied in order by `migrate()` |
| `migrations/meta/` | drizzle-kit's journal and snapshots |
| `migrations/tables.json` | tools-schema's record as of the last migration: each migration file and its sha256; the domain's helper objects; each table's columns and other parts as plain data, the migration that created it, its helper objects, a lookup's rows, and the rows its migrations retired (`retiredLookupRows`, left out when none). A helper object is recorded as its key and the sha256 of its SQL |
| `tests/functional/migration-candidate.test.ts` | Applies `SCHEMA_CANDIDATE_MIGRATIONS` to a throwaway tenant for `schema add-sql`; skipped when the variable is not set |
| `erd.md` | The generated Mermaid ERD |

No `drizzle.config.ts`: the tool passes drizzle-kit `--dialect postgresql --schema src/schema/index.ts --out migrations --prefix index`,
and runs it without a terminal. tools-schema imports `src/schema/index.ts` by path at run time, so it has no project
dependency on the libraries that call it.

## Helper objects

The schema helpers describe what drizzle-kit cannot write as a list of objects, each keyed by its PostgreSQL identity:
functions and triggers (separate objects, written with `CREATE OR REPLACE`), `FORCE` row-level security, table
grants, column grants (one per role, privilege, and column), and the domain's schema usage. Sync compares each
object's sha256 with the recorded one and writes, in this order: functions, triggers, dropped triggers, dropped
functions, revokes and `NO FORCE`, re-grants of column grants a table revoke removed, grants and `FORCE`. A removed
object is written from its recorded key; one that drizzle-kit drops with its table or column is not written again.
A domain never revokes `USAGE` on the shared `sys` schema. The matcher's trigram index is one of the table's own
indexes, so drizzle-kit writes it; `migrate()` installs the matcher's extension on every run.

## Migration names

| Change | Name |
|---|---|
| table created | `create_fin_expenses_table` (a required table created with it, such as `fin.expense_changes`, is left out of the name) |
| column added | `add_note_column_to_fin_expenses_table` |
| column type, null, default, primary key, unique, identity, or generated expression changed | `alter_amount_column_in_fin_expenses_table` |
| column removed | `drop_memo_column_from_fin_expenses_table` |
| only indexes, table keys (primary, unique, foreign), checks, policies, or row-level security changed | `alter_fin_expenses_table` |
| table removed | `drop_fin_budgets_table` |
| only helper objects changed | `update_fin_expenses_table_helpers`; only the domain's own objects: `update_fin_schema_helpers` |
| only existing lookups' rows changed | `update_fin_categories_table_lookup` (`lookupMigrationName`); over 80 characters → `update_fin_<n>_tables_lookup` |
| several | joined with `_and_`; over 80 characters → `update_fin_<tables>_tables`, then `update_fin_<n>_tables` |

A text column added with `searchable: true` also gets its trigram index
([ADR 0099](../../docs/adr/0099-opt-in-fuzzy-search-indexes.md)), so it reads as a column add and a table change:
`add_topic_column_to_fxt_notes_table_and_alter_fxt_notes_table`; without the mark it is a column add only
(`add_topic_column_to_fxt_notes_table`).

## Flows

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/a5940f4a-6190-45f8-a292-5e9713e8a4c0/version/v0.1/edit)

```mermaid
flowchart TD
  edit(["Developer edits a table file<br/>libs/platform/shared/fin-data/src/schema/expenses.ts"])
  sync["pnpm nx run platform-shared-fin-data:schema-sync<br/>runs: schema sync (tools-schema bin), by hand<br/>(a pre-commit hook is planned, #108)"]
  out["Written into libs/platform/shared/fin-data/<br/>migrations/0002_add_note_column_to_fin_expenses_table.sql<br/>migrations/meta/ (drizzle-kit journal + snapshots)<br/>migrations/tables.json<br/>erd.md"]
  commit["git commit<br/>the generated files with the schema change"]
  build["pnpm nx run platform-db-migrate-app:build<br/>copies each domain's migrations/ to dist .../migrations/fin"]
  job["db-migrate job, per tenant, at install or upgrade<br/>node main.js migrate"]
  db[("Tenant database<br/>schemas iam, fin; pg_trgm in sys<br/>history in sys.schema_migrations")]
  edit --> sync --> out --> commit --> build --> job
  job -- "migrate() installs the required extensions, then applies only files not yet in sys.schema_migrations, iam then fin" --> db
```

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/beadd92b-7b10-4989-bd01-b6e6946a20eb/version/v0.1/edit)

```mermaid
flowchart LR
  subgraph inputs["Inputs, in libs/platform/shared/fin-data/"]
    schema["src/schema/index.ts + one file per table<br/>the tables and helper objects as written now"]
    snap["migrations/meta/ latest snapshot<br/>the tables as of the last migration<br/>(drizzle-kit's record)"]
    rec["migrations/tables.json<br/>files, tables, and helper fingerprints<br/>as of the last migration (tools-schema's record)"]
  end
  subgraph tool["tools-schema: schema sync"]
    cmp["compare tables: what changed<br/>gives the name"]
    dk["drizzle-kit generate<br/>compares: gives the SQL"]
    helper["compare helper objects by key and sha256<br/>gives the added, changed, and removed ones"]
    erdw["ERD writer"]
  end
  subgraph outputs["Outputs, in libs/platform/shared/fin-data/"]
    sql["migrations/0002_add_note_column_to_fin_expenses_table.sql"]
    snap2["migrations/meta/ new snapshot + journal"]
    rec2["migrations/tables.json"]
    erd["erd.md"]
  end
  schema --> cmp
  rec --> cmp
  schema --> dk
  snap --> dk
  cmp -- name --> dk
  dk --> sql
  dk --> snap2
  schema --> helper
  rec --> helper
  helper -- statements --> sql
  cmp --> rec2
  helper -- fingerprints --> rec2
  schema --> erdw --> erd
```

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/c125d2be-142f-4147-bef8-893c84133fdb/version/v0.1/edit)

```mermaid
flowchart TD
  start(["schema sync<br/>run from the domain library root, e.g. libs/platform/shared/fin-data/"])
  load["import src/schema/index.ts<br/>tables: exports where is(value, PgTable)<br/>described with getTableConfig<br/>helperObjects, domainHelperObjects, requiredTables"]
  required{"Every table that requiredTables names<br/>is exported?"}
  rec["read migrations/tables.json<br/>(empty before the first migration)"]
  files{"Every .sql file recorded, unchanged,<br/>and every recorded file present?"}
  dup{"Every helper object key unique?"}
  rows{"Each existing lookup's rows, compared by key:<br/>no retired key or value declared again,<br/>no two values traded?"}
  diff["compare current tables with tables.json"]
  rename{"A table dropped and one created in a schema,<br/>or a column dropped and one added in a table?"}
  helpers["compare helper objects with their fingerprints"]
  changed{"Tables changed?"}
  plain["drizzle-kit generate (no name, no terminal)"]
  plainok{"drizzle-kit succeeded and wrote nothing?"}
  stray(["exit 1: a change tools-schema does not record<br/>restore migrations/ from git"])
  hchanged{"Helper objects or lookups' rows changed?"}
  name["name from the change<br/>e.g. add_note_column_to_fin_expenses_table"]
  hname["name from the owners, else the lookups<br/>e.g. update_fin_expenses_table_helpers,<br/>update_fin_categories_table_lookup"]
  dk["drizzle-kit generate --name (no terminal)"]
  custom["drizzle-kit generate --custom --name<br/>an empty file the journal numbers"]
  agree{"drizzle-kit succeeded and wrote<br/>exactly one new file with that name?"}
  append["write the helper statements, then created lookups' rows,<br/>then existing lookups' retired, changed, and added rows<br/>after drizzle-kit's SQL"]
  write["write migrations/tables.json<br/>files and sha256, tables, helper fingerprints,<br/>lookups' rows and retired rows"]
  erd["write erd.md from the tables"]
  fail(["exit 1: says why<br/>nothing written"])
  done(["exit 0, print the files written<br/>(none when nothing changed)"])
  start --> load --> required
  required -- no --> fail
  required -- yes --> rec --> files
  files -- no --> fail
  files -- yes --> dup
  dup -- no --> fail
  dup -- yes --> rows
  rows -- no --> fail
  rows -- yes --> diff --> rename
  rename -- yes --> fail
  rename -- no --> helpers --> changed
  changed -- yes --> name --> dk --> agree
  changed -- no --> plain --> plainok
  plainok -- no --> stray
  plainok -- yes --> hchanged
  hchanged -- yes --> hname --> custom --> agree
  hchanged -- no --> write
  agree -- no --> fail
  agree -- yes --> append --> write
  write --> erd --> done
```

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/caa0948c-64ef-47cf-a244-d0b5765b7a31/version/v0.1/edit)

```mermaid
flowchart TD
  start(["schema add-sql --name seed_users_profiles_and_apps --file seed.sql<br/>run from libs/platform/shared/iam-data/"])
  check{"name is lowercase_words?"}
  refuse2(["exit 2, nothing written"])
  files{"Migration files recorded and unchanged,<br/>and the domain has a migration?"}
  parse{"seed.sql parses as PostgreSQL 17<br/>(libpg-query)?"}
  owned{"No statement does what the generators do?"}
  apply["copy migrations/ to a temporary folder, add seed.sql as the next number<br/>run tests/functional/migration-candidate.test.ts<br/>with SCHEMA_CANDIDATE_MIGRATIONS = that folder"]
  applied{"Applied after every earlier migration?"}
  dk["drizzle-kit generate --custom --name seed_users_profiles_and_apps<br/>numbers the file, adds a journal entry"]
  write["write seed.sql into the file<br/>record its sha256 in migrations/tables.json"]
  refuse(["exit 1, says why, nothing written"])
  done(["exit 0, print the files written"])
  start --> check
  check -- no --> refuse2
  check -- yes --> files
  files -- no --> refuse
  files -- yes --> parse
  parse -- no --> refuse
  parse -- yes --> owned
  owned -- no --> refuse
  owned -- yes --> apply --> applied
  applied -- no --> refuse
  applied -- yes --> dk --> write --> done
```

## Competencies

- Implemented:
  - Schema as code with generated, fingerprinted migrations: migrations named after the change, helper objects
    keyed and fingerprinted, every migration file recorded, and `schema add-sql` checked by PostgreSQL's own parser
    ([ADR 0046](../../docs/adr/0046-schema-sync-names-migrations.md),
    [ADR 0055](../../docs/adr/0055-helper-objects-keyed-and-fingerprinted.md)). Diagrams: the four under "Flows"
    above. Row: "Schema as code, generated and fingerprinted migrations" in
    [4. Data](../../docs/competencies.md#4-data) (Built).
  - Upgrade migrations after go-live: changed helper objects replaced by fingerprint, and an existing lookup's added,
    changed and retired rows compared by key and written as audited statements, with retired rows recorded
    ([ADR 0097](../../docs/adr/0097-lookup-value-upgrade-migrations.md), #120, Unit 7 of Batch E, #198). Diagram:
    the `schema sync` decision flow under "Flows" above. Row: "Upgrade migrations after go-live (helper function
    replacement and lookup value diffs)" in [4. Data](../../docs/competencies.md#4-data) (Built).
- Planned:
  - A pre-commit hook that runs `schema-sync`: Later, #108. Diagram: the first flow under "Flows" above (by hand
    today). Row: "Schema as code, generated and fingerprinted migrations" in
    [4. Data](../../docs/competencies.md#4-data) (Built).
  - Backfills on user-data tables, an audited path under forced row-level security: Backlog, #372, designed when the
    first one is needed. Row: "Upgrade migrations after go-live (helper function replacement and lookup value diffs)"
    in [4. Data](../../docs/competencies.md#4-data) (Built; the deferral is in its evidence).

## Terms

- **Migration, lookup, soft delete, change table, ERD (entity-relationship diagram), Mermaid:** see the
  [glossary](../../docs/glossary.md).
- **Lookup value diff (`LookupDiff`), retired lookup row:** see the [glossary](../../docs/glossary.md); what changed in
  a lookup's declared rows since its last migration, and a row a migration retired by a soft delete.
- **Helper objects, fingerprint:** what the schema builder cannot express (functions, triggers, `FORCE` row-level
  security, grants, schema usage), each keyed by its PostgreSQL identity, and the sha256 of its SQL that a later sync
  compares.
- **drizzle-kit, journal, snapshot, custom migration:** the Drizzle tool that writes table changes as SQL; its
  `meta/_journal.json`, which numbers the migrations, and `meta/` snapshots of the tables; and the empty file
  `drizzle-kit generate --custom` adds for SQL it does not write itself.
- **`libpg-query`:** a library that parses SQL with PostgreSQL's own parser.
- **Go-live:** the point after which a tenant's migrations are never regenerated, only added to.
- **Backfill:** a migration that updates existing rows after a schema change. **Forced row-level security:** row-level
  security that applies to a table's owner too.
- **Pre-commit hook:** a script git runs before each commit, which can refuse it.
