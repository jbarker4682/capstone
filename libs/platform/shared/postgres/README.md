# platform-shared-postgres

PostgreSQL access for platform (Node) code: a bounded connection pool, parameterized statements built only by the
`sql` tag, typed rows through a parser you pass in, transactions, JSONB values, and a forward-only migration runner
(spec 010). It is an adapter (`type:adapters`, `runtime:node`): browsers never import it. It is built on `pg`, and no
`pg` type appears in its interface, so the driver can change without breaking consumers
([ADR 0032](../../../../docs/adr/0032-data-access-and-migrations.md)).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/6eea3bc1-ec36-4a0a-a1d1-2168392f47d5/version/v0.1/edit)

```mermaid
flowchart LR
  caller([platform code]) --> createDatabase
  caller --> sqlTag["sql / json<br/>(sql.ts)"]
  createDatabase --> config["checkConfig<br/>(config.ts)"]
  createDatabase --> pool["lazy pg.Pool<br/>(database.ts)"]
  sqlTag -->|branded statement| ops["query / execute /<br/>transaction / close"]
  pool --> ops
  ops -->|driver error| map["toDatabaseError"]
  map --> errors["error classes<br/>(errors.ts)"]
  errors --> redact["redact<br/>(redact.ts)"]
  caller --> withSettings["withSettings / setSettings<br/>(settings.ts)"]
  withSettings -->|"transaction + set_config(…, true)"| ops
  caller --> run["run<br/>(run.ts)"]
  run -->|"Drizzle query compiled by PgDialect"| ops
  caller --> bootstrap["bootstrapTenant<br/>(bootstrap.ts)"]
  bootstrap -->|"admin login"| tenant[("tenant database, logins, sys schema")]
  caller --> migrate["migrate<br/>(migrate.ts)"]
  migrate --> files["readMigrations / compareHistory<br/>(migration-files.ts)"]
  migrate --> locked["locked: withSettings + pg_advisory_xact_lock"]
  locked -->|"history table, extensions,<br/>then one pending file per transaction"| ops
  ops --> history[("sys.schema_migrations")]
```

## Settings

`createDatabase(config)` checks every setting before a pool exists and throws `DatabaseConfigError` naming the
setting.

| Setting | Default | Rule |
|---|---|---|
| `url` | none | `postgres:` or `postgresql:` URL with a host and database name; its query (e.g. `?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem` for RDS) is kept and read by `pg` |
| `passwordFile` | none | path to a file holding the login's password (one trailing newline removed); `url` must hold no password when given |
| `maxConnections` | 10 | integer, 1 or more |
| `connectTimeoutMs` | 5000 | integer, 1 or more |
| `statementTimeoutMs` | 30000 | integer, 1 or more; sent as PostgreSQL's `statement_timeout` |

## Exports

| Export | Purpose |
|---|---|
| `createDatabase(config)` | a `Database`; the pool opens on first use |
| `sql` | tagged template; each `${value}` becomes a `$n` parameter, so input never becomes SQL text |
| `json(value)` | sends a value as JSON (for `jsonb`); serialized at call time; rejects `undefined`, functions, symbols, NaN, Infinity, `bigint`, cycles |
| `Queryable` | `query(statement, parse)` returns parsed rows; `execute(statement)` returns the affected row count |
| `Database` | a `Queryable` plus `transaction(work)` and `close()` |
| `withSettings(db, settings, work)` | runs `work(tx)` in a transaction whose request-context settings (`ctx.*`) last for that transaction only |
| `setSettings(tx, settings)` | sets the settings inside a transaction you already hold |
| `run(tx, query, parse)` | runs a Drizzle `SQL`, select, insert, or update query; rows through `parse` |
| `migrate(database, { folder, domain, identity, extensions })` | applies one domain's pending migrations; returns `{ applied }` (file names, empty when nothing was pending) |
| `bootstrapTenant(admin, { tenant, groups, logins })` | creates a tenant's database, logins, and `sys` schema; returns `{ created }` |
| `materializeSsmSecrets({ prefix?, secretsDir?, env?, send? })` | writes each SSM SecureString under the prefix to a password file; returns the folder, or undefined when there is no prefix |
| `isTenantName(name)`, `TENANT_NAME_RULE` | the tenant name check and its rule in words |
| `DB_MIGRATOR_GROUP` | `'db_migrator'`, the group role every tenant's migrator login belongs to |
| `DatabaseConfigError` | invalid setting; `setting` names it |
| `DatabaseQueryError` | failed query; `code` (SQLSTATE) and `constraint` when PostgreSQL gives them |
| `DatabaseConnectionError` | database unreachable, connect timeout, or connection lost mid-query |
| `MigrationError` | failed or mismatched migration; `migration` names the file |
| `SsmSecretsError` | SSM could not be read, or a parameter name is not `admin` or `<tenant>/<login>`; names the parameter, never its value |
| `DatabaseConfig`, `SqlStatement`, `MigrationReport`, `MigrateOptions`, `MigrationIdentity`, `Settings`, `BootstrapOptions`, `MaterializeSsmSecretsOptions`, `SendPage` | types |

Every error message has the password (from `url` or `passwordFile`) replaced with `***`.

```ts
import { createDatabase, json, sql } from 'platform-shared-postgres';

const db = createDatabase({ url: process.env.DATABASE_URL ?? '' });

// Rows are unknown until your parser narrows them (a zod schema's parse works too)
const names = await db.query(sql`SELECT name FROM sample_records WHERE id = ${id}`, (row) => {
  if (typeof row === 'object' && row !== null && 'name' in row && typeof row.name === 'string') return row.name;
  throw new TypeError('unexpected row');
});

const inserted = await db.execute(
  sql`INSERT INTO sample_records (name, document) VALUES (${name}, ${json({ kind: 'note', tags: ['a'] })})`,
);

// Commits when work resolves; rolls back and rethrows when it rejects
await db.transaction(async (tx) => {
  await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'first'})`);
  await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'second'})`);
});

await db.close();
```

## Spans

Every statement is a `db.query` client span and every transaction a `db.transaction` span holding its statements'
spans, children of whatever span is active (spec 013 FR-017), made through `platform-shared-tracing`. The only
attribute is `db.system.name: postgresql`: no statement text, since bootstrap statements hold password literals. A
failure sets `ERROR` and `error.type` to the SQLSTATE code (or the error's name), never the message. Without a
registered tracer provider the spans are no-ops.

## Secrets from SSM

```ts
import { materializeSsmSecrets } from 'platform-shared-postgres';

// At cold start, before anything reads SECRETS_DIR
const secretsDir = await materializeSsmSecrets(); // reads SSM_PARAMETER_PREFIX, e.g. /capstone/demo/secrets
```

- Reads every parameter under the prefix (`GetParametersByPath`, recursive, decrypted, every page) through the SSM
  dual-stack endpoint, so an IPv6-only Lambda reaches it (spec 013 research R4).
- Writes `<prefix>/admin` to `<secretsDir>/admin` and `<prefix>/<tenant>/<login>` to `<secretsDir>/<tenant>/<login>`:
  the layout `SECRETS_DIR` already has ([ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md)).
  Folders are mode `0700`, files `0600`, and a second run overwrites them.
- Any other name, or a name that would leave the folder, is refused with an `SsmSecretsError` before anything is
  written. Without a prefix it does nothing and returns undefined.

## Request context

```ts
import { withSettings } from 'platform-shared-postgres';

await withSettings(db, { 'ctx.user_id': userId, 'ctx.trace_id': traceId }, async (tx) => {
  // SQL in here reads them with current_setting('ctx.user_id')
});
```

- Every setting is set with `set_config(name, value, true)`, all in one statement, so it lasts only until the
  transaction ends: a pooled connection never carries it into the next unit of work (spec 011 FR-058).
- Names must match `^ctx\.[a-z_]+$`, or a `TypeError` names the bad one before anything connects. Names and values
  are parameters, never statement text.
- `setSettings(tx, settings)` does the same inside a transaction you already hold; an empty object sends nothing.

## Drizzle queries

`run(tx, query, parse)` runs a query built with Drizzle's query builder. The library compiles it with Drizzle's
`PgDialect`, so identifiers come from the schema module and every value is a `$n` parameter. It accepts a Drizzle
`SQL` value or a select, insert, or update query; anything else (a string, a delete query) throws a `TypeError`.
There is no delete query on purpose: stored data is never hard-deleted. Rows go through `parse`, as with `query`.

## Tenant bootstrap

```ts
import { bootstrapTenant } from 'platform-shared-postgres';

const { created } = await bootstrapTenant(
  { url: adminUrl, passwordFile: adminPasswordFile },
  { tenant: 'acme', groups: ['fin_reader', 'fin_writer', 'audit_reader'], logins: passwords },
);
```

Runs with an admin login and follows spec 011 `contracts/roles.md` "Bootstrap". In order:

1. Creates the group role `db_migrator` (`DB_MIGRATOR_GROUP`) and each of `groups` as `NOLOGIN` roles, once per
   server; an advisory lock stops two bootstraps from racing on them.
2. Creates the database `<tenant>` and revokes `CONNECT` and `TEMPORARY` on it from `PUBLIC`.
3. Creates the logins `<tenant>_migrator` (member of `db_migrator`) and `<tenant>_<group>` (member of that group),
   each `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, and grants each `CONNECT` on the tenant database.
4. In the tenant database: revokes `CREATE` on schema `public` from `PUBLIC`, creates schema `sys` owned by the
   migrator login, and grants the migrator `CREATE` on the database, so migrations can create each domain's schema.

- `logins` maps each login suffix (`migrator` and every group) to its password, and must hold exactly those keys.
  Read the passwords from files; never put them in code.
- Each step is skipped when already done, so a second run changes nothing (`created: false`) and an interrupted run
  resumes. An existing login keeps its password.
- The tenant must match `TENANT_NAME_RULE` (`^[a-z][a-z0-9_]{1,30}$`, not starting with `pg_`); `isTenantName`
  checks it. Group names must match `^[a-z][a-z0-9_]*$`, and no login name may exceed 63 characters. A bad option
  throws a `TypeError` before any SQL runs.
- The admin need not be a superuser: an RDS master user (`rds_superuser`: `CREATEDB` and `CREATEROLE`, holding
  `ADMIN` on the group roles) works too (spec 013 FR-014). PostgreSQL 16 and later let such an admin create a schema
  owned by another role only while it may `SET ROLE` to it, so step 4 first grants the tenant's migrator login to the
  admin `WITH INHERIT FALSE, SET TRUE`: the admin can act as the migrator but does not gain its rights.
- A password is a quoted literal in the `CREATE ROLE` statement, because that statement takes no parameters.
  Statement logging is turned off for that transaction where the admin may do so, and a failure keeps only the
  SQLSTATE code: neither the statement nor the server's message leaves the library.

## Migrations

The library holds the runner only; each domain library owns the folder for its own tables and passes it in.

```ts
import { createDatabase, migrate } from 'platform-shared-postgres';

const report = await migrate(createDatabase(migratorConfig), {
  folder: migrationsFolder,
  domain: 'fin',
  identity: { userId, appId: 'platform-db-migrate-app', appVersion: '1.2.0', traceId },
  extensions: REQUIRED_EXTENSIONS, // from platform-shared-iam-data; [] for none
});
// report.applied: ['0000_create_fin_categories_and_expenses_tables.sql', ...]
```

- Run it as the tenant's migrator login, after `bootstrapTenant` has created the `sys` schema.
- History lives in one table, `sys.schema_migrations`, keyed by `(domain, version)`. A run reads and writes only
  its own `domain`'s rows, so each domain numbers its files on its own. `migrate` creates the table on its first run.
  The table is append-only: triggers refuse `UPDATE`, `DELETE`, and `TRUNCATE` for every role.
- `domain` must match `^[a-z]{3,4}$`. `identity` (`userId` a lowercase uuid, `appId`, `appVersion` a semver,
  `traceId` 32 lowercase hex characters) becomes the request context of every step, so the history rows and any
  seed rows record the same user, app, version, and trace. A bad option throws a `TypeError` before any SQL runs.
- `extensions` are installed with `CREATE EXTENSION IF NOT EXISTS <name> SCHEMA sys` before any file runs, on every
  run, so an upgrade gets an extension added later. No migration file creates them. The migrator can install only
  trusted extensions (it holds `CREATE` on the database from bootstrap step 4).
- Every step takes the same transaction-scoped advisory lock first (`pg_advisory_xact_lock`, a fixed key), so
  concurrent runs on one database wait for each other. Inside the lock, a pending file is checked again and skipped
  if another run has recorded it; `applied` lists only this run's files.
- Files are named `<4-digit version>_<lowercase_words>.sql` (e.g. `0001_create_orders.sql`) and applied in version
  order. Other files in the folder are ignored; a `.sql` file with another name, or a repeated version, stops the run.
- Each file runs in its own transaction together with its row in `sys.schema_migrations` (domain, version, name,
  SHA-256 checksum, trace id, time, and identity). A failing file leaves none of its changes and is not recorded;
  earlier files stay applied. The `MigrationError` names the file and the reason.
- Forward only: there are no undo scripts, and a mistake is fixed by a new migration. Before applying anything, the
  run stops if a recorded file is missing, a recorded file's content changed, or a pending file is older than one
  already applied.
- Statements PostgreSQL refuses inside a transaction (for example `CREATE INDEX CONCURRENTLY`) are not supported.

## Tests

```bash
pnpm nx run platform-shared-postgres:unit         # pure logic, no database
pnpm nx run platform-shared-postgres:functional   # needs Docker Desktop running
```

The functional run starts one PostgreSQL container through `tools-test-isolated`, gives each test file its own
empty database, and removes the container at the end. In CI, JUnit reports are written to
`dist/reports/libs/platform/shared/postgres/{unit,functional}/`; local runs print results to the terminal.

## What it does not do

- No logging: it returns errors with the database's reason, and the calling app logs them.
- No app wiring, connection URL source, or local development database: the first platform app adds those.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md),
[ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md) (passwords from SSM on AWS),
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (spans).

- Implemented:
  - Roles and row-level security per user; migration runner with run history: Built.
  - Tenant bootstrap without a superuser (the RDS master user), TLS settings from the URL: Built.
  - Secrets injected as files, materialized from SSM SecureStrings at cold start: Built.
  - A client span per statement and transaction: Built.
  - PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS: Built; installed and seeded through the
    migration Lambda in T030 (2026-11-13).
- Planned:
  - Backup and restore, a connection pooler: Later, #92, #120.

## Terms

- **SQLSTATE:** PostgreSQL's five-character error code (e.g. `22012`, division by zero).
- **SSM SecureString, dual-stack, rds_superuser, span, RLS, migration:** see
  [docs/glossary.md](../../../../docs/glossary.md).
