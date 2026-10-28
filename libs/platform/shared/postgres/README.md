# platform-shared-postgres

PostgreSQL access for platform (Node) code: a bounded connection pool, parameterized statements built only by the
`sql` tag, typed rows through a parser you pass in, transactions, JSONB values, and a forward-only migration runner
(spec 010). It is an adapter (`type:adapters`, `runtime:node`): browsers never import it. It is built on `pg`, and no
`pg` type appears in its interface, so the driver can change without breaking consumers
([ADR 0032](../../../../docs/adr/0032-data-access-and-migrations.md)).

## How it fits together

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
  caller --> migrate["migrate<br/>(migrate.ts)"]
  migrate --> files["readMigrations / compareHistory<br/>(migration-files.ts)"]
  migrate -->|"fileStatement + transaction<br/>per pending file"| ops
  ops --> history[("schema_migrations")]
```

## Settings

`createDatabase(config)` checks every setting before a pool exists and throws `DatabaseConfigError` naming the
setting.

| Setting | Default | Rule |
|---|---|---|
| `url` | none | `postgres:` or `postgresql:` URL with a host and database name |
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
| `migrate(database, { folder })` | applies pending migrations; returns `{ applied }` (file names, empty when nothing was pending) |
| `DatabaseConfigError` | invalid setting; `setting` names it |
| `DatabaseQueryError` | failed query; `code` (SQLSTATE) and `constraint` when PostgreSQL gives them |
| `DatabaseConnectionError` | database unreachable, connect timeout, or connection lost mid-query |
| `MigrationError` | failed or mismatched migration; `migration` names the file |
| `DatabaseConfig`, `SqlStatement`, `MigrationReport` | types |

Every error message has the URL's password replaced with `***`.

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

## Migrations

The library holds the runner only; each app or domain library owns the folder for its own tables and passes it in.

```ts
import { createDatabase, migrate } from 'platform-shared-postgres';

const report = await migrate(createDatabase({ url }), { folder: new URL('./migrations', import.meta.url).pathname });
// report.applied: ['0001_create_orders.sql', ...]
```

- Files are named `<4-digit version>_<lowercase_words>.sql` (e.g. `0001_create_orders.sql`) and applied in version
  order. Other files in the folder are ignored; a `.sql` file with another name, or a repeated version, stops the run.
- Each file runs in its own transaction together with its row in `schema_migrations` (version, name, SHA-256
  checksum, time applied). A failing file leaves none of its changes and is not recorded; earlier files stay applied.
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
