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
  drop -->|"first refuseIfLive: readGoLive as the migrator<br/>(SET LOCAL ROLE), failing closed"| goLive
  drop -->|"admin login: database, then its CONNECT logins"| tenant
  caller --> dropGroups["dropUndeclaredGroupRoles<br/>(drop-undeclared-group-roles.ts)"]
  dropGroups -->|"admin login: the plain NOLOGIN roles it manages<br/>that nothing declares, all or none"| tenant
  caller --> mark["markTenantLive<br/>(mark-tenant-live.ts)"]
  mark -->|"migrator login: one record, once"| goLive[("sys.go_live")]
  caller --> migrate["migrate<br/>(migrate.ts)"]
  migrate --> files["readMigrations / compareHistory<br/>(migration-files.ts)"]
  migrate --> locked["locked: withSettings + pg_advisory_xact_lock"]
  locked -->|"history and go-live record tables, extensions,<br/>then one pending file per transaction"| ops
  ops --> history[("sys.schema_migrations")]
```

## Settings

`createDatabase(config)` checks every setting before a pool exists and throws `DatabaseConfigError` naming the
setting.

| Setting | Default | Rule |
|---|---|---|
| `url` | none | `postgres:` or `postgresql:` URL with a host and database name; its query (e.g. `?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem` for RDS) is kept and read by `pg` |
| `password` | none | the login's password, which the caller reads through its secret source ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)); not empty, and `url` must hold no password when given; percent-encoded into the URL |
| `maxConnections` | 10 | integer, 1 or more |
| `connectTimeoutMs` | 5000 | integer, 1 or more |
| `statementTimeoutMs` | 30000 | integer, 1 or more; sent as PostgreSQL's `statement_timeout` |
| `readOnly` | `false` | `true` sends `default_transaction_read_only = on` with every connection, so every transaction starts read only and PostgreSQL refuses any write (SQLSTATE `25006`) even where the login's grants would allow it; a second control beside the grants for a read-only service (spec 012, `platform-data-mcp-app`'s `fin_rdr_lgn` pool) |

The library reads no environment variable and no secret: the caller hands in every setting, the password included.

## Exports

| Export | Purpose |
|---|---|
| `createDatabase(config)` | a `Database`; the pool opens on first use |
| `lazyDatabase(configOf)`, `LazyDatabase` | `get()` reads the config and makes the `Database` on its first call, and later calls share it; `close()` closes it if one was made (see [Pools made on first use](#pools-made-on-first-use)) |
| `sql` | tagged template; each `${value}` becomes a `$n` parameter, so input never becomes SQL text |
| `json(value)` | sends a value as JSON (for `jsonb`); serialized at call time; rejects `undefined`, functions, symbols, NaN, Infinity, `bigint`, cycles |
| `Queryable` | `query(statement, parse)` returns parsed rows; `execute(statement)` returns the affected row count |
| `Database` | a `Queryable` plus `transaction(work)` and `close()` |
| `withSettings(db, settings, work)` | runs `work(tx)` in a transaction whose request-context settings (`ctx.*`) last for that transaction only |
| `setSettings(tx, settings)` | sets the settings inside a transaction you already hold |
| `run(tx, query, parse)` | runs a Drizzle `SQL`, select, insert, or update query; rows through `parse` |
| `migrate(database, { folder, domain, identity, extensions })` | applies one domain's pending migrations; returns `{ applied }` (file names, empty when nothing was pending) |
| `bootstrapTenant(admin, { tenant, groups, orchestrations?, logins })`, `OrchestratorRoles` | creates a tenant's database, logins, and `sys` schema, and each orchestrator's group, memberships and login (`{ base, members }`); returns `{ created }` |
| `dropTenant(admin, tenant)` | drops a tenant's database and every login granted `CONNECT` on it, and refuses a tenant that has a go-live record; group roles stay; returns `{ database, logins }` (see [Dropping a tenant](#dropping-a-tenant)) |
| `dropUndeclaredGroupRoles(admin, declared)` | drops, in one transaction, every plain `NOLOGIN` role the admin manages that is neither in `declared` nor a platform group, and refuses, dropping none, while any of them has a member or is a member; returns the names dropped, in name order (see [Dropping undeclared group roles](#dropping-undeclared-group-roles)) |
| `markTenantLive(database, identity)`, `GoLive`, `MarkedLive` | marks the tenant live, once: writes its go-live record (`sys.go_live`) as the migrator, with `identity` as the request context; returns `{ since, traceId, already }`, `already` being `true` when an earlier call wrote it (see [Going live](#going-live)) |
| `isTenantName(name)`, `TENANT_NAME_RULE` | the tenant name check and its rule in words (`^[a-z][a-z0-9]{1,4}$`, not `pg`) |
| `roleBase(owner, access)`, `Access` | a role base from its owner and access, each part abbreviated once here: `fin_wrtr` for the `fin` domain's writers (`reader`, `writer`, `migrator` become `rdr`, `wrtr`, `mgrtr`) |
| `orchestratorBase(domains)` | the role base of the orchestrator for two or more domains, sorted: `chat_fin_orc` (ADR 0070) |
| `groupName(base)`, `baseOfGroup(group)` | `fin_wrtr_grp`, the group role for a base, and back |
| `loginName(tenant, base)`, `loginSuffix(base)` | a tenant's login `demo_fin_wrtr_lgn`, the name `bootstrapTenant` gives it; and its name without the tenant, `fin_wrtr_lgn` |
| `loginBases(groups)`, `DB_MIGRATOR_BASE` | the bases of a tenant's logins: the migrator's, `db_mgrtr`, then one per group |
| `tenantRoleNames` | `{ loginBases, loginName }`, for `tools-test-isolated`'s `createTestTenant`, which cannot import this library |
| `tenantLoginUrl(url, base)` | `url` with its user set to the tenant's login for `base`, the tenant being the URL's database name (any user in `url` is replaced), so a service with one URL reaches each of its logins |
| `DB_MIGRATOR_GROUP` | `'db_mgrtr_grp'`, the group role every tenant's migrator login belongs to |
| `AUDIT_READER` | `'audit_rdr_grp'`, the platform group that reads every user's rows, every change table, the migration history and the go-live record; every bootstrap creates it, and `migrate()` grants it its `sys` reads ([ADR 0073](../../../../docs/adr/0073-dependent-domains-declare-their-reads.md)) |
| `DatabaseConfigError` | invalid setting; `setting` names it |
| `DatabaseQueryError` | failed query; `code` (SQLSTATE) and `constraint` when PostgreSQL gives them |
| `DatabaseConnectionError` | database unreachable, connect timeout, or connection lost mid-query |
| `MigrationError` | failed or mismatched migration; `migration` names the file |
| `DatabaseConfig`, `SqlStatement`, `MigrationReport`, `MigrateOptions`, `MigrationIdentity`, `Settings`, `BootstrapOptions`, `Access` | types |

Every error message has the password (from `url` or `password`) replaced with `***`.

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

## Pools made on first use

```ts
import { lazyDatabase, tenantLoginUrl } from 'platform-shared-postgres';

// secrets is the service's secret source; the password is read when the first query needs the pool
const database = lazyDatabase(async () => ({
  url: tenantLoginUrl(databaseUrl, 'fin_rdr'),
  password: await secrets.get(passwordSecret),
  readOnly: true,
}));

const db = await database.get();
```

- The first `get()` calls `configOf` and makes the pool; every later call, and calls made while the first is still
  waiting, share that one pool. So a service starts, and answers its health check, before its secrets are
  reachable ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)).
- A failed read, or a config `createDatabase` refuses (an empty password, say), is not kept: the next `get()` tries
  again.
- `close()` closes the pool if one was made and does nothing otherwise; a `get()` after it makes a new pool.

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
  { url: adminUrl, password: adminPassword },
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
  passwords through the secret source; never put them in code.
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
- A login is created from its password's SCRAM-SHA-256 verifier, computed here (`scram-sha256-verifier.ts`), which
  PostgreSQL stores as given ([`CREATE ROLE`](https://www.postgresql.org/docs/17/sql-createrole.html)): the password
  itself never reaches the server, its logs or its statistics (#146). The verifier is a quoted literal in the
  statement, because `CREATE ROLE` takes no parameters.
- A password must be printable ASCII (space to `~`), refused otherwise before anything is created. Both ends hash
  such a password unchanged: PostgreSQL's SASLprep returns pure ASCII as it is, and `pg`'s only maps non-ASCII
  characters, so the verifier computed here is the one both would compute. For other characters the two differ
  (PostgreSQL falls back to the raw bytes on a prohibited character, `pg` does not), so no verifier could match both.
  Every password this repo generates already is printable ASCII.
- A verifier still lets someone test password guesses offline, so statement logging is turned off for that
  transaction where the admin may do so, and a failure keeps only the SQLSTATE code: neither the statement nor the
  server's message leaves the library.

### Dropping a tenant

```ts
import { dropTenant } from 'platform-shared-postgres';

const { database, logins } = await dropTenant({ url: adminUrl, password: adminPassword }, 'demo');
```

The inverse of `bootstrapTenant`, run by the same admin, for a tenant whose data may be lost (the migration job's
`recreate`, #254), and refused for a live one
([ADR 0095](../../../../docs/adr/0095-per-tenant-go-live-flag.md)):

1. Refuses a live tenant (`refuseIfLive`). It connects to the tenant database as the admin and, in one transaction,
   switches to the tenant's migrator login (`SET LOCAL ROLE`) and reads its go-live record (`sys.go_live`), since the
   migrator owns `sys` and the admin cannot read it as itself. The admin holds that login switch-only (bootstrap step
   4 grants it again on every run), so no migrator password is needed, and `recreate` still repairs a tenant whose
   migrator password is out of step with its secret.
   - A record refuses: `dropping <tenant> is refused: it is live since <iso>, and a live tenant is never dropped`.
   - It fails closed: a missing table (a tenant bootstrapped but never migrated: run `migrate` first), a failed switch
     or any other read error refuses too, as a `DatabaseQueryError` with the reason and, for a database error, its
     SQLSTATE code.
   - The connection closes before step 3, whose `FORCE` would end it.
2. Reads the tenant's logins: the roles granted `CONNECT` on its database other than its owner. Bootstrap grants
   `CONNECT` to the tenant's own logins only, so this finds them whatever scheme named them, and never another
   tenant's logins (a name prefix would: `demo_` also matches a tenant `demo_x`).
3. `DROP DATABASE <tenant> WITH (FORCE)`, which first ends any session still open on it. The RDS master user may do
   this: `rds_superuser` "can stop any connections by using `pg_terminate_backend`" (RDS User Guide, "Understanding
   the rds_superuser role").
4. Drops those logins in one transaction. A failure names the tenant and the logins and keeps only the SQLSTATE code.

Group roles stay, since they are server-wide and another tenant may use them. With no database there is nothing
to check or find, so it returns `{ database: false, logins: [] }`, and an interrupted `recreate` resumes; otherwise
`{ database: true, logins }`, in name order.

### Dropping undeclared group roles

```ts
import { dropUndeclaredGroupRoles } from 'platform-shared-postgres';

const dropped = await dropUndeclaredGroupRoles({ url: adminUrl, password: adminPassword }, declaredGroups);
```

Removes the group roles nothing declares any more, such as the names a rename left on a server (the migration job's
`drop-undeclared-groups`, #256). `dropTenant` keeps group roles, since they are server-wide; this drops the ones no
caller declares. Run by the same admin, in one transaction:

1. Reads the candidates, in name order: every plain `NOLOGIN` role (no login, superuser, `CREATEDB`, `CREATEROLE`,
   replication or `BYPASSRLS` attribute) that the admin holds `ADMIN OPTION` on through its own row in
   `pg_auth_members`, whose name starts with neither `pg_` (PostgreSQL reserves it for its own roles) nor `rds`
   (Amazon RDS's own roles), and that is neither in `declared` nor a platform group (`db_mgrtr_grp`,
   `audit_rdr_grp`, added here, as `bootstrapTenant` creates them).
2. Refuses, dropping none, while any candidate has a member other than the admin or is a member of a role:
   `undeclared group role <name> is refused: it still has role memberships`. `DROP ROLE` would remove those
   memberships itself, so the check is ours.
3. Drops each. PostgreSQL refuses a role that still holds a right in any database (SQLSTATE `2BP01`); the failure is
   `dropping group role <name> failed` with only that code, and the transaction undoes the drops made before it.

- Why the `ADMIN OPTION` scope: an admin with `CREATEROLE` that is not a superuser is granted `ADMIN OPTION` on each
  role it creates (PostgreSQL 16 and later), so RDS's master user reaches the roles our tooling made on that server,
  and no others. A superuser gets no such row, so a local run, whose admin is the container's superuser, drops
  nothing.
- All or none: it returns the names dropped, and a second run returns none.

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
- In the same step, on its own check, `migrate` creates the go-live record table, `sys.go_live`, when it is missing,
  so a database migrated before the table existed gets it on its next run. It is a singleton table (a `boolean`
  primary key, `singleton`, that can only be `true`), with `trace_id`, `created_at` (indexed) and the same identity
  columns as the history; the same triggers refuse `UPDATE`, `DELETE` and `TRUNCATE` for every role, and
  `audit_rdr_grp` may `SELECT` it. It stays empty until `markTenantLive` writes it ([Going live](#going-live)).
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

## Going live

```ts
import { createDatabase, markTenantLive } from 'platform-shared-postgres';

const marked = await markTenantLive(createDatabase(migratorConfig), {
  userId,
  appId: 'platform-db-migrate-app',
  appVersion: '1.2.0',
  traceId,
});
// marked: { since: '2026-12-01T10:00:00.000Z', traceId: '<the run that wrote it>', already: false }
```

A tenant goes live once, and from then on `dropTenant` refuses it
([ADR 0095](../../../../docs/adr/0095-per-tenant-go-live-flag.md)):

- Run it as the tenant's migrator login, after `migrate` has created `sys.go_live`. Without the table it refuses with
  `sys.go_live does not exist: run install or migrate first`.
- One transaction, with `identity` as its request context under the same rules as `migrate`'s (a bad value throws a
  `TypeError` before any SQL). It runs `INSERT ... ON CONFLICT (singleton) DO NOTHING RETURNING`, so the insert
  decides: a row written returns `already: false`; none means an earlier call wrote the record, which comes back with
  `already: true`. Two calls at once cannot both report writing it.
- `since` is the record's `created_at` as an ISO 8601 string, and `traceId` is the trace id of the run that wrote it.
- Nothing here removes or changes the record, and the table refuses updates, deletes and `TRUNCATE` for every role.
- A guard against our own tooling's accidents, not a security control: whoever owns the database, or a superuser,
  can still drop it ("Protect live tenant databases from deliberate drops", #367).

## Tests

```bash
pnpm nx run platform-shared-postgres:unit         # pure logic, no database
pnpm nx run platform-shared-postgres:functional   # needs Docker Desktop running
```

The functional run starts one PostgreSQL container through `tools-test-isolated`, gives each test file its own
empty database, and removes the container at the end. `connection.test.ts` includes a `readOnly` pool that reads but
has a write refused with `25006`, inside a transaction too. `migrations.test.ts` covers the go-live record table
(created empty with the audit group's read, added to a database migrated before it, `UPDATE`, `DELETE` and `TRUNCATE`
refused) and `markTenantLive` (one record with the identity, a repeat and two calls at once reporting it, a missing
table refused); `bootstrap.test.ts` has `dropTenant`, as an RDS-like admin, refuse a live tenant and one without the
table and leave both whole, and `dropUndeclaredGroupRoles`, as an RDS-like admin, drop two undeclared roles it created
and keep the declared groups, an `rds_t_` role and a role the superuser made (a second call drops none), and refuse an
undeclared role that has a member, is a member or still holds `CONNECT` on a database, dropping none (#256); its every
login connects through a verifier the library computed, a password holding a quote and a backslash included. The
unit tests check the verifier against RFC 7677's example exchange, as a server checks it
(`scram-sha256-verifier.unit.ts`), that every `CREATE ROLE ... LOGIN` carries a verifier and no password and that a
non-ASCII password is refused (`bootstrap.unit.ts`), the password setting
(`config.unit.ts`: percent-encoded into the URL, an empty one and a URL already holding one refused, neither named
in the message) and `lazyDatabase` (`lazy-database.unit.ts`: the config read once and the pool shared, a failed
read or refused config tried again, a new pool after `close`), on generated values. In CI, JUnit reports are written to
`dist/reports/libs/platform/shared/postgres/{unit,functional}/`; local runs print results to the terminal.

## What it does not do

- No logging: it returns errors with the database's reason, and the calling app logs them.
- No secret reading: the calling app reads each password through its secret source and passes it in.
- No app wiring, connection URL source, or local development database: the first platform app adds those.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md) (secrets off the file
system, superseding [ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md) for files),
[ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md) (AWS demo hosting),
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (spans),
[ADR 0073](../../../../docs/adr/0073-dependent-domains-declare-their-reads.md) (the platform groups),
[ADR 0095](../../../../docs/adr/0095-per-tenant-go-live-flag.md) (the go-live record).

- Implemented:
  - Roles and row-level security per user; migration runner with run history. Diagram: the one above
    (`bootstrapTenant`, `migrate`, `sys.schema_migrations`). Rows: "Roles and row-level security per user" and
    "Migration job with run history" in [4. Data](../../../../docs/competencies.md#4-data) (both Built).
  - The platform groups (`db_mgrtr_grp`, `audit_rdr_grp`) defined here and created by every bootstrap, and the audit
    group's reads of the migration history granted by `migrate()` (#231). Diagram: the one above (`bootstrapTenant`,
    `migrate`). Row: "Roles and row-level security per user" in [4. Data](../../../../docs/competencies.md#4-data)
    (Built).
  - Tenant bootstrap without a superuser (the RDS master user), TLS settings from the URL, and its inverse,
    `dropTenant`, which drops a tenant's database and logins as the same admin (#254), and refuses a live one
    (ADR 0095). Diagram: the one above
    (`checkConfig`, `bootstrapTenant`, `dropTenant`). Row: "Tenant bootstrap and install without a superuser (the RDS master user);
    TLS settings from the URL" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - The group roles nothing declares dropped as the same admin, `dropUndeclaredGroupRoles`: only the plain roles it
    manages, all or none, refused while one has a member or is a member (#256, on the Batch E branch, #198).
    Diagram: the one above (`dropUndeclaredGroupRoles`). Row: "Tenant bootstrap and install without a superuser (the
    RDS master user); TLS settings from the URL" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - A live tenant is never dropped by our tooling: the go-live record (`sys.go_live`, created by `migrate()`,
    append-only, one row at most), `markTenantLive`, which writes it once, and `dropTenant`'s guard, which reads it as
    the migrator through the admin's switch-only membership and fails closed (#366, ADR 0095, on the Batch E branch,
    #198). Diagram: the one above (`markTenantLive`, `dropTenant`, `sys.go_live`). Row: "A live tenant is never dropped
    by our tooling" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Each orchestrator's group, switch-only memberships and login, created by the bootstrap (#231, ADR 0070).
    Diagram: the one above (`bootstrapTenant`). Row: "Atomic writes across domains, each under its own domain's
    writer group (unit of work)" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - The password handed in by the caller, never read from a file (`password`), and pools made on first use
    (`lazyDatabase`), so a service starts before its secrets are reachable (#272 commit 4, ADR 0089). Diagram: the
    one above (`checkConfig`). Rows: "Secrets never committed and never in a file" (Built) and
    "Secrets read through one injected secret source" (12-1) in
    [8. Security](../../../../docs/competencies.md#8-security).
  - Database login passwords sent only as SCRAM-SHA-256 verifiers: computed by `scramSha256Verifier`, printable
    ASCII only (#146, on the Batch E branch, #198). Diagram: the one above (`bootstrapTenant`). Row: "Database login
    passwords sent only as SCRAM-SHA-256 verifiers" in [8. Security](../../../../docs/competencies.md#8-security)
    (Built).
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
- Planned:
  - Backup and restore, a connection pooler: Later, #92. Row: "Backup and restore, connection pooler" in
    [4. Data](../../../../docs/competencies.md#4-data) (Later).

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
- **Lambda, rds_superuser, span, RLS, migration, migration job:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Secret source:** the one injected interface every secret is read through; see the glossary.
- **OpenTelemetry, OTLP, SigV4, X-Ray, RDS:** see the glossary.
- **Collector (OpenTelemetry):** a separate process that receives spans and forwards them; these spans go without one.
- **TLS:** encryption of the connection to the database, set by the URL's `sslmode`.
- **Superuser:** a PostgreSQL role that passes every permission check.
- **CONNECT grant, go-live:** see the glossary; `dropTenant` finds a tenant's logins by their CONNECT grant.
- **Go-live record, singleton table, `SET LOCAL ROLE`, fail closed, append-only table:** see the glossary; the record
  is a tenant's one `sys.go_live` row, and failing closed means a check that cannot tell refuses.
- **ISO 8601:** the standard text form of a date and time, such as `2026-12-01T10:00:00.000Z`.
- **`WITH (FORCE)` (on `DROP DATABASE`):** ends every other session on the database first, then drops it.
- **SCRAM-SHA-256 verifier, SASLprep:** see the glossary.
- **Printable ASCII:** the characters from space to `~` (U+0020 to U+007E), with no control characters.
- **RFC 7677:** the standard for SCRAM-SHA-256; its section 3 gives an example exchange with known values.
- **Declared group, undeclared group role:** see the glossary.
- **`NOLOGIN`, `CREATEROLE`, `ADMIN OPTION`, `pg_auth_members`:** a `NOLOGIN` role cannot sign in; `CREATEROLE` is
  the attribute that lets a role create roles; `ADMIN OPTION` on a role lets its holder grant the role to others and,
  with `CREATEROLE`, drop it; `pg_auth_members` is PostgreSQL's table of role memberships, one row per member, with
  whether it holds `ADMIN OPTION`.
