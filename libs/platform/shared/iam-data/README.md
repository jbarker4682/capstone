# platform-shared-iam-data

The `iam` domain and the schema helpers every domain library is built with (spec 011). It defines the `iam` tables
(`users`, `user_profiles`, `apps`, each with its change table), runs a unit of work in a checked request context
(`withDataContext`), and reads `iam`'s part of an audit trail. Its `./schema` subpath holds the helpers a domain's
schema module uses: `domain()`, `table()`, `lookup()`, `column()`, `changesOf()`, and what is derived from them
(column roles, metadata, value schemas, and the helper objects drizzle-kit cannot write). It is an adapter
(`scope:shared`, `type:adapters`, `runtime:node`): browsers never import it.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/e2c203c7-218e-4745-a2d3-238b352e7141/version/v0.1/edit)

```mermaid
flowchart TD
  module["domain schema module<br/>src/schema/*.ts"] --> defs["domain() / table() / lookup() / column()<br/>helpers/domain.ts, table.ts, lookup.ts, column.ts"]
  module --> changes["changesOf()<br/>helpers/history.ts"]
  defs --> roles["columnRoles()<br/>helpers/roles.ts"]
  roles --> meta["datasetMetadata()<br/>helpers/metadata.ts"]
  roles --> values["valueSchema()<br/>helpers/value-schema.ts"]
  roles --> helperSql["helperObjects() / domainHelperObjects()<br/>helpers/helper-sql.ts"]
  changes --> helperSql
  helperSql -->|"HelperObject { key, sql }"| sync(["tools-schema: schema sync<br/>writes migrations/"])
  helperSql --> describe["describeDomain()<br/>helpers/describe-domain.ts"]
  describe --> iamDomain["iamDomain<br/>src/index.ts"]
  iamDomain --> order["orderDomains() / groupsOf()<br/>helpers/describe-domain.ts"]
  order --> migrate(["migration job or test tenant:<br/>bootstrapTenant, migrate() per domain"])
  migrate --> tenant[("tenant database<br/>iam.users, iam.apps, triggers")]
  service([service code]) --> context["withDataContext()<br/>src/context.ts"]
  context -->|"checks user and app, sets ctx.*"| tenant
  changes --> audit["auditDomain()<br/>helpers/audit-domain.ts"]
  auditIam["auditIam()<br/>src/audit-iam.ts"] --> audit
  audit -->|"AuditEvent[]"| auditApp([platform-audit-app])
```

## Interface

`platform-shared-iam-data` (`src/index.ts`):

| Export | Purpose |
|---|---|
| `withDataContext(db, context, work)` | runs `work(tx)` in one transaction for a `RequestContext` (see below) |
| `RequestContext`, `RequestContextError` | the context type; the error names the bad field (`field`), never its value |
| `iamDomain` | `DomainDescriptor` for `iam`: `name`, `dependsOn`, `migrations` (source folder), `groups`, `userDataTables`, `matchedColumns` |
| `orderDomains(domains)`, `groupsOf(domains)`, `DomainDescriptor` | dependency order (`iam` first; refuses duplicates, unknown dependencies, cycles); the sorted union of group roles |
| `REQUIRED_EXTENSIONS` | extensions every tenant needs (`pg_trgm`, from the selected matcher); callers pass them to `migrate()` |
| `auditIam(tx, query)` | `iam`'s audit events for `{ recordId }`, `{ userId }`, or `{ traceId }`; run as `audit_reader` |
| `LOCAL_USER_ID`, `SYSTEM_DB_MIGRATE_USER_ID`, `SYSTEM_AUDIT_USER_ID` | fixed ids the seed migration inserts |
| `users`, `userProfiles`, `apps`, `userChanges`, `userProfileChanges`, `appChanges` | the `iam` Drizzle tables and their change tables |

`platform-shared-iam-data/schema` (`src/helpers/index.ts`):

| Export | Purpose |
|---|---|
| `bigint`, `boolean`, `date`, `integer`, `numeric`, `smallint`, `text`, `timestamp`, `uuid`, `PgColumn` | Drizzle's column builders, so a schema module imports from one place |
| `domain(name, { dependsOn? })`, `Domain` | one domain: a PostgreSQL schema per tenant; names match `^[a-z]{3,4}$` |
| `table(domain, name, options)` and its option types | a record table: `kind` `user-data` (needs `owner`) or `system`; `softDelete`, `grants`, `columns`, `indexes` |
| `lookup(domain, name, { columns, value, values, grants })`, `lookupRows`, `lookupSql` | shared rows declared in code; their seed `INSERT` |
| `column(builder, { meta, rules })` and `ColumnMeta`, `ColumnRules`, `ColumnOptions`, `ValueBound` | attaches metadata (`pii`, `measure`, `role`) and value rules; returns the builder unchanged |
| `changesOf(table)`, `isChangeTable`, `requiredTables` | a record table's `<record>_changes` table; which tables an entry must export |
| `helperObjects(table)`, `domainHelperObjects(tables)`, `HelperObject`, `HelperKey` | the keyed SQL objects schema sync writes |
| `describeDomain(domain, migrations, exported)`, `orderDomains`, `groupsOf`, `DomainDescriptor` | a domain descriptor from its schema module |
| `columnRoles(table)`, `ColumnInfo`, `recordInfo(table)` | each column's role; a table's primary key and soft-delete flag |
| `datasetMetadata(table)` | the visible columns as plain `ColumnMetadata` |
| `valueSchema(table)`, `writableColumns(table)`, `ValueSchema` | the zod schema of the values a user may write |
| `matcher`, `Matcher`, `matchedColumns(exported)` | the `like` matcher (`pg_trgm`) and the columns it indexes |
| `compareDecimal(a, b)` | compares decimal strings digit by digit, never through a JavaScript number |
| `auditDomain(tx, source, input)`, `auditQuery`, `AuditQuery`, `AuditQueryError`, `AuditSource`, `AuditProfiles` | one domain's part of an audit trail |
| `Grants`, `Privilege` | `select`, `insert`, `update`, `soft-delete`, or `{ select: [column keys] }` |

`src/schema/index.ts` is the schema entry tools-schema and drizzle-kit read by path; it is not a package export.

## What the helpers add

- Every table: the five `created_*` identity columns, the five `updated_*` columns, a `created_at` index, a CHECK
  constraint per column with rules, and the matcher's index on each text dimension.
- `softDelete: true`: the five `deleted_*` columns. `kind: 'user-data'`: `owner_user_id` with its index, row-level
  security policies built from the grants, and `FORCE ROW LEVEL SECURITY`.
- Helper objects (`helperObjects`): triggers that fill identity, update, and soft-delete columns from the request
  context; `BEFORE DELETE` and `BEFORE TRUNCATE` refusals for every role; one grant per role, privilege, and column;
  and a `SECURITY DEFINER` trigger that writes each change row. `domainHelperObjects` adds `USAGE` on the domain's
  schema, and on `sys` for roles that read a table the matcher indexes.
- Rules are declared once: the same `rules` give the CHECK constraint, the metadata constraints, and `valueSchema`.

## Request context

`withDataContext(db, context, work)` checks `context` before connecting: `userId` (UUID), `appId`
(`^[a-z][a-z0-9-]*$`), `appVersion` (semver), `traceId` (32 lowercase hex, not all zero), optional `spanId` (16 hex).
A malformed field throws `RequestContextError`. It then opens a transaction, checks that the user and app exist and are
not soft-deleted (else `RequestContextError` and a rollback before `work` runs), and sets `ctx.user_id`,
`ctx.app_id`, `ctx.app_version`, `ctx.trace_id`, and `ctx.span_id` for that transaction only. The triggers read
these settings. It all runs inside `platform-shared-logging`'s `withRequestContext(traceId, …)`, so log lines carry
the trace id. `work` gets the transaction; it commits when `work` resolves.

## Settings

None. The library reads no environment variables; callers pass a `Database` from `platform-shared-postgres`. The
functional test `migration-candidate.test.ts` reads `SCHEMA_CANDIDATE_MIGRATIONS`, which only `schema add-sql` sets.

## Migrations

`migrations/` is written by tools-schema, never by hand: `0000_create_iam_apps_and_user_profiles_and_users_tables.sql`
(schema sync) and `0001_seed_users_profiles_and_apps.sql` (`schema add-sql`). `migrations/tables.json` records each
file's sha256 and each helper object; `erd.md` is the generated diagram. Usage: [tools/schema/README.md](../../../../tools/schema/README.md).

## How to run and test

```bash
pnpm nx run platform-shared-iam-data:lint
pnpm nx run platform-shared-iam-data:typecheck              # also writes .out-tsc/, the types consumers resolve
pnpm nx run platform-shared-iam-data:typecheck-unit
pnpm nx run platform-shared-iam-data:unit                   # src/**/tests/*.unit.ts, no database
pnpm nx run platform-shared-iam-data:typecheck-functional
pnpm nx run platform-shared-iam-data:functional             # tests/functional/*.test.ts; needs Docker Desktop running
pnpm nx run platform-shared-iam-data:schema-sync            # uncached; brings migrations/, tables.json, erd.md up to date
```

The `schema-add-sql` target runs `schema add-sql`, which takes `--name <words> --file <path>`.

The functional run uses `tools-test-isolated` with `database: 'postgres'`. Test files make a throwaway tenant with
`createTestTenant` and `bootstrapTenant`, then `migrate()`. `context.test.ts` and `audit-iam.test.ts` use the real
`iam` migrations; `helpers.test.ts` uses a fixture domain (`fxt`, `tests/functional/fixtures/schema.ts`) to run the
helpers' generated SQL as the migrator, reader, writer, and auditor logins; `matcher.test.ts` runs the shared matcher suite against the selected matcher;
`schema-upgrade.test.ts` adds a column to a table that already has rows, through `schema sync` and `migrate()`.
