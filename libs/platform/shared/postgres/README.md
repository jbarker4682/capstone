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
  caller --> drop["dropTenant<br/>(bootstrap.ts)"]
  drop -->|"admin login: database, then its CONNECT logins"| tenant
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
| `readOnly` | `false` | `true` sends `default_transaction_read_only = on` with every connection, so every transaction starts read only and PostgreSQL refuses any write (SQLSTATE `25006`) even where the login's grants would allow it; a second control beside the grants for a read-only service (spec 012, `platform-data-mcp-app`'s `fin_rdr_lgn` pool) |

The two SSM loaders each read one environment variable (their `env` option replaces `process.env` in tests); see
[Secrets from SSM](#secrets-from-ssm).

| Variable | Read by | Rule |
|---|---|---|
| `SSM_PARAMETER_PREFIX` | `materializeSsmSecrets` | the SSM folder to read, e.g. `/capstone/demo/secrets`; unset or empty: nothing is read |
| `SSM_SECRET_FILES` | `materializeSsmFiles` | a JSON object from parameter name to file path, every path inside `/tmp/secrets`; unset or empty: nothing is read |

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
| `bootstrapTenant(admin, { tenant, groups, orchestrations?, logins })`, `OrchestratorRoles` | creates a tenant's database, logins, and `sys` schema, and each orchestrator's group, memberships and login (`{ base, members }`); returns `{ created }` |
| `dropTenant(admin, tenant)` | drops a tenant's database and every login granted `CONNECT` on it; group roles stay; returns `{ database, logins }` (see [Dropping a tenant](#dropping-a-tenant)) |
| `materializeSsmSecrets({ prefix?, secretsDir?, env?, send? })` | writes each SSM SecureString under the prefix to a password file; returns the folder, or undefined when there is no prefix |
| `materializeSsmFiles({ env?, secretsDir?, send? })`, `SSM_SECRET_FILES` | writes each SSM parameter that `SSM_SECRET_FILES` names to the file it names, with one `GetParameters` call; does nothing when the setting is unset |
| `isTenantName(name)`, `TENANT_NAME_RULE` | the tenant name check and its rule in words (`^[a-z][a-z0-9]{1,4}$`, not `pg`) |
| `roleBase(owner, access)`, `Access` | a role base from its owner and access, each part abbreviated once here: `fin_wrtr` for the `fin` domain's writers (`reader`, `writer`, `migrator` become `rdr`, `wrtr`, `mgrtr`) |
| `orchestratorBase(domains)` | the role base of the orchestrator for two or more domains, sorted: `chat_fin_orc` (ADR 0070) |
| `groupName(base)`, `baseOfGroup(group)` | `fin_wrtr_grp`, the group role for a base, and back |
| `loginName(tenant, base)`, `loginSuffix(base)` | a tenant's login `demo_fin_wrtr_lgn`, the name `bootstrapTenant` gives it; and its name without the tenant, `fin_wrtr_lgn`, which also names its password file and SSM parameter |
| `loginBases(groups)`, `DB_MIGRATOR_BASE` | the bases of a tenant's logins: the migrator's, `db_mgrtr`, then one per group |
| `tenantRoleNames` | `{ loginBases, loginName }`, for `tools-test-isolated`'s `createTestTenant`, which cannot import this library |
| `tenantLoginUrl(url, base)` | `url` with its user set to the tenant's login for `base`, the tenant being the URL's database name (any user in `url` is replaced), so a service with one URL reaches each of its logins |
| `DB_MIGRATOR_GROUP` | `'db_mgrtr_grp'`, the group role every tenant's migrator login belongs to |
| `AUDIT_READER` | `'audit_rdr_grp'`, the platform group that reads every user's rows, every change table and the migration history; every bootstrap creates it, and `migrate()` grants it its `sys` reads ([ADR 0073](../../../../docs/adr/0073-dependent-domains-declare-their-reads.md)) |
| `DatabaseConfigError` | invalid setting; `setting` names it |
| `DatabaseQueryError` | failed query; `code` (SQLSTATE) and `constraint` when PostgreSQL gives them |
| `DatabaseConnectionError` | database unreachable, connect timeout, or connection lost mid-query |
| `MigrationError` | failed or mismatched migration; `migration` names the file |
| `SsmSecretsError` | SSM could not be read, a parameter name is not `admin` or `<tenant>/<login>` (folder read), or `SSM_SECRET_FILES` is malformed, names a file outside the secrets folder, or names a parameter SSM does not have (read by name); names the parameter, never its value |
| `DatabaseConfig`, `SqlStatement`, `MigrationReport`, `MigrateOptions`, `MigrationIdentity`, `Settings`, `BootstrapOptions`, `MaterializeSsmSecretsOptions`, `SendPage`, `MaterializeSsmFilesOptions`, `SendParameters`, `Access` | types |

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
- Writes `<prefix>/admin` to `<secretsDir>/admin` and `<prefix>/<tenant>/<login>` to `<secretsDir>/<tenant>/<login>`,
  where `<login>` is the login's name without its tenant (`fin_wrtr_lgn`, `loginSuffix`): the layout `SECRETS_DIR`
  already has ([ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md)).
  Folders are mode `0700`, files `0600`, and a second run overwrites them.
- Any other name, or a name that would leave the folder, is refused with an `SsmSecretsError` before anything is
  written. Without a prefix it does nothing and returns undefined.

```ts
import { materializeSsmFiles } from 'platform-shared-postgres';

// First thing at cold start, before any setting names a file under /tmp/secrets
await materializeSsmFiles(); // reads SSM_SECRET_FILES, e.g. {"/capstone/demo/context/current":"/tmp/secrets/context/current"}
```

- Reads exactly the parameters `SSM_SECRET_FILES` names, in one `GetParameters` call with decryption, on the same
  dual-stack SSM client as `materializeSsmSecrets`.
- Writes each value to its file, mode `0600` in folders of mode `0700`, as `materializeSsmSecrets` does. Every path
  must be inside `/tmp/secrets` (Lambda's only writable folder); one outside is refused before SSM is read.
- Errors name the parameter, never a value: a setting that is not a JSON object of paths, a path outside the folder,
  a failed call (only the SDK error's name, such as `AccessDeniedException`), or a name SSM reports as invalid.
- Unset or empty, it does nothing, so local runs keep their own files.
- The setting is checked by hand, not with zod (a TypeScript schema library): the library has no schema library, and one flat object of strings
  did not justify adding one.

Why two loaders ([ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 4):
the migration job needs every password in the folder, so it keeps the folder read (`GetParametersByPath`). The chat
and data-mcp services (`platform-chat-app`, `platform-data-mcp-app`) each need only a few parameters, and a folder
grant would also hand them the admin and migrator passwords, since `GetParametersByPath` is not authorized against
each parameter it returns. So each of them reads by name, and its role is granted exactly those names. The context
key the chat service signs with is one of them, so this library now loads a secret that is not a PostgreSQL
password; it stays here because the SSM client and the file writer are here (ADR 0068, Consequences).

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
  { tenant: 'acme', groups: ['fin_rdr_grp', 'fin_wrtr_grp', 'audit_rdr_grp'], logins: passwords },
);
```

Runs with an admin login and follows spec 011 `contracts/roles.md` "Bootstrap", with the names of
[ADR 0070](../../../../docs/adr/0070-unit-of-work-orchestrator.md). In order:

1. Creates the two platform groups, `db_mgrtr_grp` (`DB_MIGRATOR_GROUP`) and `audit_rdr_grp` (`AUDIT_READER`), and
   each of `groups`, as `NOLOGIN` roles, once per server (`createGroupRoles`): in name order, each in a savepoint, so
   a group another bootstrap or test creates at the same moment, from any database, counts as existing, and
   concurrent bootstraps cannot deadlock (#231). The audit group is created even when `groups` lacks it, since
   `migrate()` grants to it; it gets a login only when `groups` names it.
   Each orchestrator's group (`chat_fin_orc_grp`) is created with them. In the same transaction it is granted each of
   its members `WITH INHERIT FALSE, SET TRUE`, in name order, unless it already holds that member that way: it gains
   no member's rights, only the right to switch to one (ADR 0070). No savepoint is needed here: `GRANT` locks the
   role it grants and rereads the catalog after the wait, and a membership that already exists is a notice.
2. Creates the database `<tenant>` and revokes `CONNECT` and `TEMPORARY` on it from `PUBLIC`.
3. Creates the logins `<tenant>_db_mgrtr_lgn` (member of `db_mgrtr_grp`) and, for each group `<base>_grp`,
   `<tenant>_<base>_lgn` (member of that group), each `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, and
   grants each `CONNECT` on the tenant database. Every service login gets a login default role,
   `ALTER ROLE <login> IN DATABASE <tenant> SET role = '<group>'`, so each of its sessions starts as its group:
   `current_user` is the group (`fin_wrtr_grp`), and `created_by_db_role` records the group, not the login. The
   migrator stays itself, so the objects its migrations create are owned by its login.
   Each orchestrator's login, `<tenant>_<base>_lgn`, is created without `IN ROLE`, then granted its group
   `WITH INHERIT FALSE, SET TRUE` in the same transaction. It gets no default role, so it starts with no rights at
   all: `SET ROLE` to a member needs `SET` on every membership of the chain, and `SET LOCAL ROLE NONE` drops back to
   nothing.
4. In the tenant database: revokes `CREATE` on schema `public` from `PUBLIC`, creates schema `sys` owned by the
   migrator login, and grants the migrator `CREATE` on the database, so migrations can create each domain's schema.

- `logins` maps each login base (`db_mgrtr`, one per group and one per orchestrator,
  `loginBases([...groups, ...orchestrator groups])`) to its password, and must hold exactly those keys. Read the
  passwords from files; never put them in code.
- `orchestrations` lists `{ base, members }`, as `platform-shared-iam-data`'s `orchestrationsOf` gives them; each
  member must be one of `groups`, and an orchestrator needs at least one.
- Each step is skipped when already done, so a second run changes nothing (`created: false`) and an interrupted run
  resumes. An existing login keeps its password.
- The tenant must match `TENANT_NAME_RULE` (`^[a-z][a-z0-9]{1,4}$`, not `pg`, since every login would then start
  with `pg_`, which PostgreSQL reserves); `isTenantName` checks it. Each group must be `<base>_grp`, its base two or
  more `^[a-z][a-z0-9]{0,4}$` parts joined by `_`, and no name may exceed 63 bytes, which PostgreSQL would otherwise
  cut silently. A bad option throws a `TypeError` before any SQL runs.
- The admin need not be a superuser: an RDS master user (`rds_superuser`: `CREATEDB` and `CREATEROLE`, holding
  `ADMIN` on the group roles) works too (spec 013 FR-014). PostgreSQL 16 and later let such an admin create a schema
  owned by another role only while it may `SET ROLE` to it, so step 4 first grants the tenant's migrator login to the
  admin `WITH INHERIT FALSE, SET TRUE`: the admin can act as the migrator but does not gain its rights.
- A password is a quoted literal in the `CREATE ROLE` statement, because that statement takes no parameters.
  Statement logging is turned off for that transaction where the admin may do so, and a failure keeps only the
  SQLSTATE code: neither the statement nor the server's message leaves the library.

### Dropping a tenant

```ts
import { dropTenant } from 'platform-shared-postgres';

const { database, logins } = await dropTenant({ url: adminUrl, passwordFile: adminPasswordFile }, 'demo');
```

The inverse of `bootstrapTenant`, run by the same admin, for a tenant whose data may be lost (the migration job's
`recreate`, before go-live only, #254):

1. Reads the tenant's logins: the roles granted `CONNECT` on its database other than its owner. Bootstrap grants
   `CONNECT` to the tenant's own logins only, so this finds them whatever scheme named them, and never another
   tenant's logins (a name prefix would: `demo_` also matches a tenant `demo_x`).
2. `DROP DATABASE <tenant> WITH (FORCE)`, which first ends any session still open on it. The RDS master user may do
   this: `rds_superuser` "can stop any connections by using `pg_terminate_backend`" (RDS User Guide, "Understanding
   the rds_superuser role").
3. Drops those logins in one transaction. A failure names the tenant and the logins and keeps only the SQLSTATE code.

Group roles stay, since they are server-wide and another tenant may use them. With no database there is nothing
to find, so it returns `{ database: false, logins: [] }`; otherwise `{ database: true, logins }`, in name order.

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
- In the step that creates the table, `migrate` also grants `audit_rdr_grp` `USAGE` on `sys` and `SELECT` on
  `sys.schema_migrations`. The migrator owns `sys`, so the grant runs here: the admin that runs the bootstrap does not
  own `sys`, and `sys` belongs to no domain, so no domain's migration grants on it
  ([ADR 0073](../../../../docs/adr/0073-dependent-domains-declare-their-reads.md)). Without a bootstrap, create
  `audit_rdr_grp` first.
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
empty database, and removes the container at the end. `connection.test.ts` includes a `readOnly` pool that reads but
has a write refused with `25006`, inside a transaction too. The unit tests run both SSM loaders against a fake
`send` (`materialize-ssm-secrets.unit.ts`, `materialize-ssm-files.unit.ts`): files and modes, refused names and
paths, and no value in any error. In CI, JUnit reports are written to
`dist/reports/libs/platform/shared/postgres/{unit,functional}/`; local runs print results to the terminal.

## What it does not do

- No logging: it returns errors with the database's reason, and the calling app logs them.
- No app wiring, connection URL source, or local development database: the first platform app adds those.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md),
[ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md) (passwords from SSM on AWS),
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (spans),
[ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (secrets by name),
[ADR 0073](../../../../docs/adr/0073-dependent-domains-declare-their-reads.md) (the platform groups).

- Implemented:
  - Roles and row-level security per user; migration runner with run history. Diagram: the one above
    (`bootstrapTenant`, `migrate`, `sys.schema_migrations`). Rows: "Roles and row-level security per user" and
    "Migration job with run history" in [4. Data](../../../../docs/competencies.md#4-data) (both Built).
  - The platform groups (`db_mgrtr_grp`, `audit_rdr_grp`) defined here and created by every bootstrap, and the audit
    group's reads of the migration history granted by `migrate()` (#231). Diagram: the one above (`bootstrapTenant`,
    `migrate`). Row: "Roles and row-level security per user" in [4. Data](../../../../docs/competencies.md#4-data)
    (Built).
  - Tenant bootstrap without a superuser (the RDS master user), TLS settings from the URL, and its inverse,
    `dropTenant`, which drops a tenant's database and logins as the same admin (#254). Diagram: the one above
    (`checkConfig`, `bootstrapTenant`, `dropTenant`). Row: "Tenant bootstrap and install without a superuser (the RDS master user);
    TLS settings from the URL" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Each orchestrator's group, switch-only memberships and login, created by the bootstrap (#231, ADR 0070).
    Diagram: the one above (`bootstrapTenant`). Row: "Atomic writes across domains, each under its own domain's
    writer group (unit of work)" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Secrets injected as files, materialized from SSM SecureStrings at cold start. Diagram: the overview in
    [docs/competencies.md](../../../../docs/competencies.md#architecture-overview-c4-container-level-draft) (SSM
    Parameter Store). Rows: "Secrets injected as files, never committed" and "SSM SecureStrings materialized as
    password files at cold start" in [8. Security](../../../../docs/competencies.md#8-security) (both Built).
  - A client span per statement and transaction. Row: "Manual OpenTelemetry spans (HTTP server, SQL, model) and a
    SigV4-signed OTLP exporter for X-Ray, no collector" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (Built).
  - PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS: installed and seeded through the migration
    Lambda in T030 (2026-11-13). Diagram: the overview in
    [docs/competencies.md](../../../../docs/competencies.md#architecture-overview-c4-container-level-draft) (RDS
    PostgreSQL). Row: "PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Read-only pools (`readOnly`), a second control for the MCP data service (spec 012 Phase 3, #216). Diagram:
    `platform-data-mcp-app`'s
    [How it fits together](../../../../apps/platform/data-mcp/app/README.md#how-it-fits-together) (the
    `fin_rdr_lgn` pool). Row: "Roles and row-level security per user" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - One login per pool from one URL (`tenantLoginUrl`) (spec 012 Phase 4, #217): the chat service reaches
    `chat_wrtr_lgn`, the orchestrator's `chat_fin_orc_lgn` (#222) and a read-only `fin_rdr_lgn`, and the data service
    its read-only `fin_rdr_lgn`, each from one `DATABASE_URL`. Row: "Roles and row-level security per user" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Secrets read by name (`materializeSsmFiles`), so each service's role names exactly its own parameters: built
    and unit-tested in spec 012 Phase 7 (#221); the chat and data-mcp Lambdas that use it are synthesized in the CDK
    stack, not yet deployed. Diagram: `tools-infra`'s
    [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc). Row: "SSM SecureStrings materialized as
    password files at cold start" in [8. Security](../../../../docs/competencies.md#8-security) (Built).
- Planned:
  - The chat and data-mcp services reading their secrets by name on AWS: 12-1, deployed when spec 012 merges
    (ADR 0068). Diagram: `tools-infra`'s [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc). Row:
    "Chat in the VPC with Bedrock and X-Ray interface endpoints, a data-mcp Lambda only chat may call, secrets by name
    and a rotatable context key" in [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd) (12-1).
  - Backup and restore, a connection pooler: Later, #92, #120. Row: "Backup and restore, pooler, upgrade migrations
    after go-live" in [4. Data](../../../../docs/competencies.md#4-data) (Later).

## Terms

- **SQLSTATE:** PostgreSQL's five-character error code (e.g. `22012`, division by zero; `25006`, a write in a
  read-only transaction).
- **Read-only pool:** a pool whose every transaction starts read only (`default_transaction_read_only`).
- **Savepoint:** see the [glossary](../../../../docs/glossary.md).
- **Deadlock:** two transactions each waiting for something the other holds; PostgreSQL aborts one of them.
- **Tenant login, group role, login, role base, login default role, orchestrator, platform group:** see the glossary.
- **`USAGE` (on a schema):** the privilege to look up the objects in a schema; a table grant is useless without it.
- **`WITH INHERIT FALSE, SET TRUE` (a membership):** the member does not get the role's rights by itself, but may
  switch to the role with `SET ROLE` and then has them.
- **MCP, ADR:** see the glossary.
- **SSM SecureString, SSM Parameter Store, dual-stack, cold start, Lambda, rds_superuser, span, RLS, migration,
  migration job:** see [docs/glossary.md](../../../../docs/glossary.md).
- **OpenTelemetry, OTLP, SigV4, X-Ray, RDS, VPC, interface VPC endpoint, Amazon Bedrock, CDK, synth (synthesized):**
  see the glossary.
- **Collector (OpenTelemetry):** a separate process that receives spans and forwards them; these spans go without one.
- **TLS:** encryption of the connection to the database, set by the URL's `sslmode`.
- **Superuser:** a PostgreSQL role that passes every permission check.
- **`GetParameters`, `GetParametersByPath`:** the SSM calls that read parameters by their names, or every parameter
  under a folder.
- **Grant (IAM):** a permission in a role's policy; here, which SSM parameters a Lambda may read.
- **CONNECT grant, go-live:** see the glossary; `dropTenant` finds a tenant's logins by their CONNECT grant.
- **`WITH (FORCE)` (on `DROP DATABASE`):** ends every other session on the database first, then drops it.
