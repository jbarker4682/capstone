# Research: PostgreSQL data platform

Decisions for [plan.md](./plan.md). Versions and release dates were read from the npm registry on 2026-10-28. The
owner approved R1 to R4 (the three new dependencies and the tools-test-isolated interface change) on 2026-10-28.
Items marked **Spike (T001)** carry a risk the plan cannot settle by reading: Phase 1's first task proves them, and a
failing spike stops the phase (`AGENTS.md` §0.2) with the listed fallback proposed for approval.

## R1. Driver and query layer (dependency synopsis)

- **Decision**: `pg` (node-postgres) 8.23.1 as the driver, with `@types/pg` 8.23.1 for its types, wrapped by a small
  interface of our own: a `sql` tagged template that builds parameterized statements, typed results through a
  caller-supplied row parser, `transaction`, and `close` ([contracts/postgres-library.md](./contracts/postgres-library.md)).
- **What and why**: the library needs a driver to speak PostgreSQL's wire protocol, with pooling, parameters, and
  transactions (FR-004 to FR-006). Writing a wire-protocol client ourselves is out of proportion; the wrapper on top
  is ours because the spec's rules (no string-built SQL, typed rows, no password in errors) are small and specific.
- **How chosen**: most used and longest maintained Node PostgreSQL driver (MIT, released 2026-09-30, about a month
  old); built-in pool (`pg-pool`); every managed PostgreSQL service documents it; no native code required (the
  optional `pg-native` is not used).
- **Top alternatives**:

  | Option | Pros | Cons |
  |---|---|---|
  | postgres.js (`postgres` 3.4.9) | Tagged-template API that enforces parameters; fast; no dependencies | Unlicense (public domain dedication, less common for audits); last release 2026-04-05; one main maintainer; its own pool and type model to learn |
  | Kysely 0.29.7 (on `pg`) | Type-safe query builder; types checked against declared table types; has a migrator | Pre-1.0; every consumer declares table types in TypeScript beside its SQL migrations (two schema sources); more API than one sample table needs; released 2026-10-17 (11 days old) |
  | Drizzle ORM 0.45.4 (on `pg`) | Schema in TypeScript, SQL-like builder, Drizzle Kit migrations | Pre-1.0; schema-in-TypeScript conflicts with plain forward-only SQL migrations owned by consumers; Drizzle Kit pulls esbuild and tsx |

  Prisma (8.0.0 is still a release candidate; own schema language, generated client, many CLI dependencies) was not
  shortlisted: it is the heaviest option and its schema replaces SQL migrations.
- **Versus rolling our own**: a wire-protocol driver is not worth writing. The query interface on top of `pg` is ours
  (about 100 lines): a query builder would add a second schema source before any real domain exists. A later spec
  can add Kysely on the same `pg` pool if typed queries become worth it.
- **Notes**: `pg` turns a JavaScript array parameter into a PostgreSQL array, not JSON, so JSONB values go through a
  `json()` marker that serializes them (FR-007). `pg` lazily requires `pg-native`; bundling a platform app later may
  need it marked external (first real platform app, not this spec).

## R2. Migrations

- **Decision**: our own forward-only runner in the library (`migrate`), applying plain `.sql` files from a folder
  the consumer passes in. Files are named `<version>_<name>.sql` (version: 4 digits, e.g. `0001_create_sample.sql`).
  History lives in table `schema_migrations` (version, name, SHA-256 checksum, applied time). Each migration runs in
  its own transaction with its history row; the run stops at the first failure (FR-014), and before applying
  anything it compares recorded history with the folder: a recorded version missing from the folder, or a
  checksum that differs, stops the run with a report (FR-015).
- **Rationale**: the spec's rules are few and exact (FR-012 to FR-017); plain SQL keeps one schema source and works
  on every managed PostgreSQL; consumer-owned folders (clarification 1) fit a runner that takes a path.
- **Alternatives**:

  | Option | Pros | Cons |
  |---|---|---|
  | node-pg-migrate 9.0.0 | Mature, SQL or JS migrations, `pg` based | 9.0.0 released 2026-10-22 (6 days old); undo migrations are its model; brings yargs, glob, jiti; checksum checks for FR-015 would need confirming or adding |
  | Kysely Migrator | In-process, simple | Requires Kysely (R1); migrations are TypeScript, not SQL |
  | Drizzle Kit / Prisma Migrate | Generate SQL from a schema | Require their schema language (R1) |

- **Versus rolling our own**: chosen. About 120 lines plus functional tests, no new dependency beyond `pg`.
- **Known limit**: statements PostgreSQL refuses inside a transaction (for example `CREATE INDEX CONCURRENTLY`) are
  not supported; no migration in this spec needs one. Documented in the README.

## R3. Test database (dependency synopsis)

- **Decision**: Testcontainers (`@testcontainers/postgresql` 12.2.1, which brings `testcontainers` 12.2.1) in
  `tools-test-isolated`. A Vitest global setup starts one PostgreSQL container per functional run and hands its
  admin URL to the tests through Vitest's `provide`/`inject`. A helper, `createTestDatabase()`, creates a uniquely
  named empty database in that container for one test file and drops it afterwards, so no test sees another's data
  (FR-019). The container is removed when the run ends (Testcontainers' cleanup container also removes it if the
  run is killed).
- **What and why**: FR-018 needs a real PostgreSQL started automatically by the functional target; FR-021 puts that
  in a tool project.
- **How chosen**: the standard library for throwaway containers in tests (MIT, released 2026-10-13, about two weeks
  old); random host ports (no clash with anything on 5432); waits until PostgreSQL accepts connections.
- **Top alternatives**:

  | Option | Pros | Cons |
  |---|---|---|
  | Compose file + `docker compose` in global setup | No library; the same file could later serve a dev database | Fixed port can clash; containers left behind when a run is killed; readiness wait and teardown written by us |
  | Our own `docker run` from global setup | No dependency | Re-implements port mapping, readiness, cleanup on kill, and error mapping that Testcontainers already has |
  | A database the developer starts by hand | Simplest tooling | Fails FR-018 ("provided automatically") and SC-001 |

- **Versus rolling our own**: the cleanup-on-kill and readiness logic is what makes runs repeatable (SC-002);
  writing it is more code than this spec's library.
- **Docker missing (FR-020)**: global setup catches Testcontainers' "no container runtime" error and throws one
  message: Docker is not running or not reachable, start Docker Desktop.
- **Admin connection**: `createTestDatabase` uses `pg` (the same catalog version as the library) to run
  `CREATE DATABASE` / `DROP DATABASE`. Tool code never imports the library (tools do not depend on adapters).
- **Spike (T001)**: on WSL with Docker Desktop, start the container from Vitest global setup, connect from a test
  worker, create and drop a database, and confirm the Docker-missing message with Docker Desktop stopped.
  Fallback: Compose file run from global setup, with the cleanup and readiness wait written in the tool.
  **Result 2026-10-28**: pass. Global setup started `postgres:17.11-alpine`, a test worker created a database,
  ran `SELECT 1`, and dropped it (1 test, 19.6 s); no Testcontainers container remained afterwards (the cleanup
  container exits a few seconds after the run). The Docker-stopped capture was skipped (owner, 2026-10-28):
  stopping Docker Desktop made the repository path unreachable from the agent's WSL session, so T005 uses a sample
  error taken from Testcontainers' source and T024 is run by the owner in a terminal.
- **Install scripts**: Testcontainers' Docker client brings three packages with install scripts, set to `false` in
  `pnpm-workspace.yaml` `allowBuilds` after reading them: `ssh2` (optional native crypto binding, falls back to
  JavaScript) and its optional `cpu-features` (native CPU detection) are only for Docker over SSH; `protobufjs`'s
  postinstall only prints a version-prefix warning.

## R4. Node functional tests in tools-test-isolated

- **Decision**: `createFunctionalTestConfig` gains `environment?: 'browser' | 'node'` (default `'browser'`, so
  existing callers are unchanged), mirroring `createUnitTestConfig`'s `environment` option, and
  `database?: 'postgres'`, which adds the R3 global setup. Node mode drops the React plugin, the browser provider,
  and the `assertBrowserInstalled` check; it includes `tests/functional/**/*.test.ts` only, so test helpers and fixtures can sit beside the tests. A new export
  `tools-test-isolated/postgres` provides `createTestDatabase` (and its types) to test files
  ([contracts/test-database.md](./contracts/test-database.md)).
- **Rationale**: functional config is browser-only today, and no Node project has functional tests yet. One factory
  with an option matches the unit config; a database option keeps the container out of every other run.
- **Alternatives**: a separate `createNodeFunctionalTestConfig` (a second factory to keep in step with the first);
  a new `tools/test/database` project (a tool for one global setup; ADR 0009 groups test tools by execution model,
  and this is the isolated model).
- **Approval**: this changes `tools-test-isolated`'s public interface (`AGENTS.md` §4, ask first); the plan's
  approval covers it.

## R5. Library location and name

- **Decision**: `libs/platform/shared/postgres`, project `platform-shared-postgres`, tags `scope:shared`,
  `type:adapters`, `runtime:node`, generated with
  `pnpm nx g tools-workspace-generators:create-library postgres --family platform --group shared --layer adapters`,
  then functional-test files added by hand (the generator gives platform libraries unit tests only).
- **Rationale**: any platform app may use it (`scope:shared`); `adapters` is the layer for infrastructure access
  (ADR 0026, same as `ollama-lib`); `runtime:node` keeps browser code from importing it (FR-001). Named after the
  technology it adapts, like `ollama`.
- **Alternatives**: a group such as `libs/platform/data/postgres` (`scope:data`: apps in other scopes could not import
  it); the name `database` (hides which database the adapter speaks).

## R6. Typed results

- **Decision**: `query(statement, parse)` takes a `(row: unknown) => T` function and returns `T[]`; callers pass a
  zod schema's `parse` or a hand-written narrowing function. The library has no validation dependency.
- **Rationale**: FR-008 (no `any`; rows narrowed or validated); keeps the adapter free of a schema library choice.
- **Alternatives**: generic `query<T>()` with an unchecked cast (an unchecked assertion, against Principle IV);
  bundling zod into the library's interface (forces one validator on every consumer).

## R7. Configuration, timeouts, and password redaction

- **Decision**: `createDatabase({ url, maxConnections = 10, connectTimeoutMs = 5000, statementTimeoutMs = 30000 })`.
  The URL is checked with `new URL()` (scheme `postgres:` or `postgresql:`, host and database present) before a
  pool exists; failures throw `DatabaseConfigError` naming the setting (FR-003). Every error the library creates
  passes through one redaction function that replaces the URL's password with `***` (FR-009, SC-005). Timeouts map
  to `pg`'s `connectionTimeoutMillis` and PostgreSQL's `statement_timeout` (FR-010).
- **Rationale**: defaults suit local work; all three are settings so a later app can tune them.

## R8. PostgreSQL version

- **Decision**: PostgreSQL 17, image `postgres:17.<minor>-alpine`, pinned to the exact minor tag current when the
  task runs (FR-022).
- **Rationale**: 17 is supported across RDS, Aurora PostgreSQL, and Snowflake Postgres as far as can be read today;
  18 is newer and its support on every named service is less certain. Task T001 confirms support for the chosen
  version on each service's documentation page and records the links here.
- **Result 2026-10-28**: image tag `postgres:17.11-alpine` (newest 17 tag on Docker Hub). PostgreSQL 17 is offered
  by every named service:
  - Amazon RDS for PostgreSQL, latest 17.11:
    https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-versions.html
  - Aurora PostgreSQL, compatible with 17.11 (17.11.1):
    https://docs.aws.amazon.com/AmazonRDS/latest/AuroraPostgreSQLReleaseNotes/AuroraPostgreSQL.Updates.html
  - Snowflake Postgres, majors 16 to 18, latest 17.9: https://docs.snowflake.com/en/user-guide/snowflake-postgres/about
  Minor releases within a major are bug fixes, so the Snowflake lag does not affect the features the library uses.

## R9. Constitution and ADRs

- **Constitution**: no amendment. The Technology section lists the development stack; PostgreSQL is a runtime
  dependency of one library, and Docker is a developer prerequisite like the browsers Playwright installs.
- **ADRs**: `0031-postgresql.md` (FR-024: PostgreSQL and the rejected databases); `0032-data-access-and-migrations.md`
  (R1, R2, R6: `pg` with our own query interface, consumer-owned forward-only SQL migrations, no logging in the
  adapter); `0033-test-database-testcontainers.md` (R3, R4).
