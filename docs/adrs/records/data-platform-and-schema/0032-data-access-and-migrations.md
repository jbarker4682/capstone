# 0032. Data access through pg with our own interface; consumer-owned, forward-only SQL migrations

- Status: Accepted; partly superseded by 0035
- Date: 2026-10-28
- Source: spec 010 research R1, R2, R6, R7; clarifications 1, 2, and 4; plan critique R1-C2, R1-C3

## Terms

- **Connection pool, Migration, Forward only:** see the [glossary](../../../glossary.md) (Forward only is under Roll
  forward, down migration, compensating change).
- **`pg` (node-postgres), `platform-shared-postgres`, CLI (command-line interface), Domain library, esbuild, JSONB
  (`jsonb`), Platform app, Spec (FR, SC, research R), Supersede:** see the [ADR index](../../README.md#terms).
- **Managed service:** see the [Data Platform and Schema terms](../../data-platform-and-schema-000.md#terms).
- **Parameterized statement:** an SQL statement whose values travel apart from its text, so a value is never run as
  SQL.
- **`sql` tagged template, `SqlStatement`:** a JavaScript template function that turns SQL text and the values placed
  in it into the library's parameterized statement object.
- **Brand (module-private symbol):** a hidden marker that only the defining module can attach to an object, proving
  the module made it.
- **zod:** a TypeScript library that checks at run time that a value has a declared shape.
- **`schema_migrations`:** the table where the migration runner records each applied file's version, name, checksum
  and time.
- **SHA-256 checksum:** a fixed-length fingerprint computed from a file's bytes; any change to the file changes it.

## Context

Spec 010 requires parameterized statements only (no SQL built from strings), typed rows without `any`, transactions,
JSONB values, a bounded pool with timeouts, no password in any error, and no logging inside the library. Schema
changes must be versioned files applied in order, owned by the app or domain library whose tables they create,
moving forward only, and checked against what the database has recorded.

## Decision

- **Driver**: `pg` (node-postgres), wrapped by our own small interface in `platform-shared-postgres`. No `pg` type
  appears in that interface.
- **Statements**: only the `sql` tagged template creates a `SqlStatement`; a module-private symbol brands it, so a
  look-alike object fails both the type check and the run-time check. `json(value)` serializes JSONB values at call
  time, so arrays are not sent as SQL arrays.
- **Typed rows**: `query(statement, parse)` passes each row through a caller-supplied function (a zod schema's
  `parse` or a narrowing function); the library has no validation dependency.
- **Settings and errors**: `url`, `maxConnections` (10), `connectTimeoutMs` (5000), `statementTimeoutMs` (30000),
  checked before a pool exists. Errors are the library's own classes, each redacting the URL's password in its
  constructor. A connection that stops answering is ended by a client-side timeout one second past the server's,
  and a client that can't roll back is destroyed instead of returned to the pool.
- **No logging**: the library returns errors with the database's reason; the calling app logs them.
- **Migrations**: our own runner, `migrate(database, { folder })`. Files are `<4-digit version>_<name>.sql`, applied
  in order, each in one transaction with its `schema_migrations` row (version, name, SHA-256 checksum, time).
  Before applying anything, the run stops if a recorded file is missing or changed, or a pending file is older than
  one already applied. Forward only: no undo scripts.

## Consequences

- Consumers write plain SQL, both in queries and in migrations: one schema source, portable to every managed service.
- Statements PostgreSQL refuses inside a transaction (for example `CREATE INDEX CONCURRENTLY`) can't be migrations.
- A later spec can add a typed query builder (for example Kysely) on the same `pg` pool if it becomes worth it.
- Bundling a platform app may need `pg-native` (lazily required by `pg`) marked external.

## Alternatives considered

- postgres.js: enforces parameters through tagged templates, but Unlicense, one main maintainer, and its own pool
  and type model.
- Kysely: type-safe builder with a migrator, but pre-1.0, a second schema source in TypeScript, and more API than
  one sample table needs.
- Drizzle ORM and Drizzle Kit: pre-1.0; schema in TypeScript conflicts with plain SQL migrations; pulls esbuild and tsx.
- Prisma: the heaviest option (own schema language, generated client); its schema replaces SQL migrations.
- node-pg-migrate: mature, but undo migrations are its model, it brings several CLI dependencies, and the checksum
  checks would need confirming or adding.
- A generic `query<T>()` with an unchecked cast: an unchecked assertion, against strict TypeScript.
