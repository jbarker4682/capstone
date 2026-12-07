---

description: "Task list for the PostgreSQL data platform: platform-shared-postgres, Node functional tests and a test database in tools-test-isolated, ADRs"
---

# Tasks: PostgreSQL data platform

**Input**: Design documents from `/specs/010-data-platform/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested by the spec (SC-003: every acceptance scenario of User Stories 1 and 2 has a functional test;
Principle III). Each implementation task includes its unit tests; functional tasks cover the acceptance scenarios.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US3)
- `LIB` = `libs/platform/shared/postgres`; `ISO` = `tools/test/isolated`; `R<n>` = `research.md` item;
  `API` = `contracts/postgres-library.md`; `TDB` = `contracts/test-database.md`; `DM` = `data-model.md`

## Rules for every task

- AGENTS.md §0.1: post the plan and wait for approval before any edit; §0.2: any failing `pnpm nx` /
  `pnpm install` / generator run → STOP and report.
- The library's tests call `tools-test-isolated` only; no consumer imports vitest, testcontainers, or `pg` in tests
  (Principle II). `pg` is imported only inside `LIB/src/database.ts` and `ISO/src/postgres/` (R1, R3).
- Named exports, strict TypeScript, no `any` / casts / `@ts-ignore` / `eslint-disable`; relative self-imports
  (Principle IV). Config files their tool loads as a default export (Vitest) keep it.
- Tests assert our behavior (results, error classes and fields, redaction, history rows), not vendor internals or
  exact vendor message text (memory rule).
- Unit tests go in a `tests/` folder next to the file they test, named `*.unit.ts` (ADR 0029).
- No password in any error, log, or report (FR-009, SC-005); the library writes no log lines (clarification 4).
- Stop for review after each phase; one issue and commit per phase on branch `010-data-platform`, one PR after the
  last phase (milestone workflow).

---

## Phase 1: Setup

**Purpose**: prove the risky integrations, then add the approved dependencies and generate the library.

- [X] T001 Spikes in the scratchpad (outside the repo), each a pass/fail report to the owner; any failure → STOP and propose the fallback (§0.2): (a) R3: in a scratch Node project with `vitest` 5.0.4, `@testcontainers/postgresql` 12.2.1 and `pg` 8.23.1, a Vitest `globalSetup` starts `postgres:17.<minor>-alpine`, calls `project.provide('postgresAdminUrl', url)`; a test file reads it with `inject`, runs `CREATE DATABASE`/`DROP DATABASE` through `pg`, and connects to the new database; after the run `docker ps -a` shows no container from it; with Docker Desktop stopped, the setup's error is caught and rethrown as the TDB message; on WSL with Docker Desktop (fallback: Compose file started from `globalSetup`, with readiness wait and teardown written in the tool); (b) R8: confirm PostgreSQL 17 is offered by Amazon RDS for PostgreSQL, Aurora PostgreSQL, and Snowflake Postgres from each service's documentation, choose the newest `17.<minor>-alpine` image tag on Docker Hub at least as old as the repo's release-age rule, and record the links and the tag in `specs/010-data-platform/research.md` R8 (if a service lacks 17 → STOP and ask).
- [X] T002 Dependencies (R1, R3, approved with the plan): `pnpm-workspace.yaml` catalog adds `pg: 8.23.1`, `'@types/pg': 8.23.1`, `'@testcontainers/postgresql': 12.2.1`; `ISO/package.json` `dependencies` add `@testcontainers/postgresql` and `pg` (`catalog:`), `devDependencies` add `@types/pg` (`catalog:`); then `pnpm install` (if the release-age rule refuses a version, STOP and ask; no `minimumReleaseAgeExclude` additions without approval); confirm `pnpm why pg` shows one version.
- [X] T003 Generate the library (R5): `pnpm nx g tools-workspace-generators:create-library postgres --family platform --group shared --layer adapters`; confirm `LIB/package.json` is `platform-shared-postgres` with tags `scope:shared`, `type:adapters`, `runtime:node`; add `pg` (`catalog:`) to its `dependencies` and `@types/pg` (`catalog:`) to `devDependencies`; `pnpm install`; `pnpm nx run platform-shared-postgres:lint` and `:unit` pass on the generated starter.

**Checkpoint**: spikes pass, dependencies installed, library generated and green.

---

## Phase 2: Foundational

**Purpose**: Node functional tests with a PostgreSQL database in `tools-test-isolated` (TDB, R3, R4); blocks every story.

- [X] T004 `ISO/src/functional/config.ts` + new tests in `ISO/src/functional/tests/config.unit.ts` (the existing co-located `config.unit.ts` stays where it is; co-located tests move under #12, ADR 0029): `FunctionalTestConfigOptions` gains `environment?: 'browser' | 'node'` (default `'browser'`, today's config unchanged) and `database?: 'postgres'`; `'node'` returns a config without the React plugin, browser provider, or `assertBrowserInstalled` call, with `include: ['tests/functional/**/*.test.ts']`, the same `globals`, `watch`, setup file, `attachmentsDir`, and CI reporters; `database: 'postgres'` adds `ISO/src/postgres/global-setup.ts` to `globalSetup`. Unit tests: default and `'browser'` configs equal today's; `'node'` has no `browser` block and the `*.test.ts` include; `database` adds exactly one global setup.
- [X] T005 `ISO/src/postgres/global-setup.ts` + `ISO/src/postgres/tests/global-setup.unit.ts`: starts the pinned image from T001(b) with `PostgreSqlContainer` (fixed local user and password, not secrets), provides the admin URL under one exported key, stops the container in the returned teardown; maps a "no container runtime" failure to an `Error` whose message is exactly the TDB text; the mapping is a pure exported function unit-tested with a sample error and with an unrelated error (rethrown unchanged).
- [X] T006 [P] `ISO/src/postgres/test-database.ts` + `ISO/src/postgres/index.ts` + `ISO/src/postgres/tests/test-database.unit.ts`: `createTestDatabase(): Promise<TestDatabase>` (TDB): reads the admin URL with `inject`; missing → throws naming `database: 'postgres'`; creates `test_<random hex>` with `pg`, returns its URL and `drop()` (closes nothing it did not open, drops `WITH (FORCE)`); the name and URL builders are pure functions with unit tests.
- [X] T007 [P] `ISO/presets/tsconfig.functional.node.json` (`types: ["node", "tools-test-isolated/globals/functional-node"]`) and `ISO/types/functional-node.d.ts` (Vitest globals and the `ProvidedContext` key for the admin URL, no browser-provider types); `ISO/package.json` `exports` add `./postgres` (types `./.out-tsc/postgres/index.d.ts`, default `./src/postgres/index.ts`), `./globals/functional-node`, and `./tsconfig.functional.node.json`.
- [X] T008 `LIB` functional wiring: `LIB/vitest.functional.config.ts` = `createFunctionalTestConfig({ environment: 'node', database: 'postgres' })`; `LIB/tsconfig.functional.json` extending `tsconfig.base.spec.json` and `tools-test-isolated/tsconfig.functional.node.json` (include `src/**/*.ts`, `tests/functional/**/*.ts`; exclude `src/**/*.unit.ts`); `LIB/package.json` scripts `typecheck-functional` and `functional` shaped like `ISO/package.json`'s; `LIB/tests/functional/smoke.test.ts` creates a test database, connects with a plain `SELECT 1` through a temporary helper in the test, drops it (replaced by US1 tests in T016, then deleted). Run `pnpm nx run platform-shared-postgres:functional --skip-nx-cache` and `pnpm nx run design-system:functional --skip-nx-cache` (browser mode unchanged); both pass.

**Checkpoint**: a Node project runs functional tests against a fresh PostgreSQL database with one Nx target; browser functional tests unchanged.

---

## Phase 3: User Story 1 - Read and write data from platform code (Priority: P1) 🎯 MVP

**Goal**: platform code reads and writes rows with parameterized queries, transactions, and JSONB through the library.

**Independent Test**: `pnpm nx run platform-shared-postgres:functional --skip-nx-cache` runs the US1 tests below against a real database (each creates the sample table with a static `sql` statement in `LIB/tests/functional/support/sample-table.ts`, independent of US2).

- [X] T009 [P] [US1] `LIB/src/config.ts` + `LIB/src/tests/config.unit.ts`: `checkConfig(config)` per DM "Connection settings": `url` required, scheme `postgres:` or `postgresql:`, host and database name present, else `DatabaseConfigError` with `setting: 'url'`; `maxConnections` default 10, `connectTimeoutMs` default 5000, `statementTimeoutMs` default 30000, each "1 or more" else `DatabaseConfigError` naming the setting; `redact(text, url)` replaces the URL's password (raw and percent-encoded forms) with `***`. Unit tests for each rule and for redaction of a message that contains the full URL.
- [X] T010 [P] [US1] `LIB/src/sql.ts` + `LIB/src/tests/sql.unit.ts` (API): `sql` tagged template → `SqlStatement` with `$1..$n` placeholders and `values` in order; statements carry a private brand (a module-private `WeakSet` or symbol) so `isSqlStatement(value)` rejects look-alike objects (FR-005); `json(value)` returns a marker that `database.ts` serializes with `JSON.stringify`; values `undefined` and non-JSON-serializable inputs to `json` (functions, `bigint`, cycles) throw at call time. Unit tests: placeholders, value order, a value containing `'; DROP TABLE x; --` stays a value, a plain `{ text, values }` object is rejected, `json` errors.
- [X] T011 [P] [US1] `LIB/src/errors.ts`: `DatabaseConfigError` (`setting`), `DatabaseQueryError` (`code?`, `constraint?`), `DatabaseConnectionError`, `MigrationError` (`migration`), each with `name` set; messages built only through `redact` (T009).
- [X] T012 [US1] `LIB/src/database.ts` + `LIB/src/tests/database.unit.ts`: `createDatabase(config)` runs `checkConfig` first (throws before any pool exists), creates one `pg.Pool` lazily with `max = maxConnections`, `connectionTimeoutMillis = connectTimeoutMs`, `options: -c statement_timeout=<statementTimeoutMs>`; `query(statement, parse)` rejects non-`sql` statements, sends `text`/`values` (JSON markers stringified), returns `rows.map(parse)`; `execute` returns `rowCount ?? 0`; `transaction(work)` checks out one client, `BEGIN`, runs `work` with a `Queryable` bound to that client, `COMMIT` or `ROLLBACK` + rethrow, always releases the client; `close()` ends the pool; error mapping (pure, unit-tested): connection refused / timeout / DNS → `DatabaseConnectionError`; errors with a PostgreSQL `code` → `DatabaseQueryError` keeping `code` and `constraint`; every message redacted. No `pg` type leaves this file.
- [X] T013 [US1] `LIB/src/index.ts`: export exactly the API names that exist after T009–T012 (`createDatabase`, `sql`, `json`, the types, the error classes); delete the generator's starter export and its test if any.
- [X] T014 [P] [US1] `LIB/tests/functional/support/sample-table.ts`: `createSampleTable(db)` runs one static `sql` statement creating `sample_records` exactly as DM "Sample record" (`id integer generated always as identity primary key`, `name text not null unique`, `document jsonb not null default '{}'`, `created_at timestamptz not null default now()`, GIN index on `document`), and a zod-free `parseSampleRecord(row: unknown)` narrowing function.
- [X] T015 [P] [US1] `LIB/tests/functional/queries.test.ts`: scenario 1 (insert then read by key equals what was written); scenario 2 (a name containing `'); DROP TABLE sample_records; --` is stored as data and the table still exists); edge case: inserting a duplicate `name` rejects with `DatabaseQueryError` whose `constraint` is the unique constraint, and the next query on the same `Database` succeeds (connection usable).
- [X] T016 [P] [US1] `LIB/tests/functional/transactions.test.ts`: scenario 3 (two writes, second violates the unique constraint → neither row exists, the error reaches the caller); a successful transaction commits both rows; delete `LIB/tests/functional/smoke.test.ts` from T008.
- [X] T017 [P] [US1] `LIB/tests/functional/json.test.ts`: scenario 4 (three records with different `document.kind`; a query on `document->>'kind' = ${value}` returns only the matches; a nested object and an array read back deep-equal); an array passed through `json()` is stored as a JSON array, not a SQL array; edge case: a value `json()` cannot serialize is rejected before the query and nothing is stored.
- [X] T018 [P] [US1] `LIB/tests/functional/connection.test.ts`: scenario 5 (`maxConnections: 2`, 20 concurrent queries all resolve; afterwards `pg_stat_activity` for the test database shows at most 2 connections from the test's application); scenario 6 (`close()` resolves and the database then shows 0 connections from it); edge cases: `createDatabase({ url: '' })` and a malformed URL throw `DatabaseConfigError` with `setting: 'url'` before any connection; a URL to an unused local port with `connectTimeoutMs: 1000` rejects with `DatabaseConnectionError` within 3 s; that error's message, and a `DatabaseQueryError` message, contain neither the password nor its encoded form (SC-005).

**Checkpoint**: US1 acceptance scenarios 1–6 and the US1 edge cases pass against a real database.

---

## Phase 4: User Story 2 - Change the schema through versioned migrations (Priority: P2)

**Goal**: a forward-only runner applies a consumer's folder of SQL migrations and checks history against it (R2, DM).

**Independent Test**: `LIB/tests/functional/migrations.test.ts` passes on its own against an empty test database.

- [X] T019 [P] [US2] `LIB/src/migration-files.ts` + `LIB/src/tests/migration-files.unit.ts`: `readMigrations(folder)` lists `.sql` files, parses `<version>_<name>.sql` per DM ("`version` is 4 digits, unique in the folder; `name` is lowercase words joined by `_`"), ignores other files, throws `MigrationError` naming a `.sql` file that doesn't match or a duplicate version, sorts ascending, and computes the SHA-256 hex checksum of each file's content; `compareHistory(files, rows)` returns pending files or a mismatch (recorded version missing from the folder; checksum differs). Unit tests with in-memory inputs for each rule.
- [X] T020 [US2] `LIB/src/migrate.ts`: `migrate(database, { folder })` (API): creates `schema_migrations` if missing exactly as DM (`version integer primary key`, `name text not null`, `checksum text not null`, `applied_at timestamptz not null default now()`), reads history, stops with `MigrationError` on any mismatch before applying anything (FR-015), then applies each pending file in its own transaction together with its history row; on failure rolls that migration back, keeps earlier ones, throws `MigrationError` naming the file and keeping the database reason (FR-014); returns `{ applied }` (empty when nothing was pending, FR-013). File content runs through an internal, unexported path in `database.ts` (the public interface still accepts only `sql` statements, FR-005); export `migrate` and `MigrationReport` from `LIB/src/index.ts`. Document in the README (T025) that statements PostgreSQL refuses inside a transaction are not supported (R2).
- [X] T021 [P] [US2] `LIB/tests/functional/fixtures/migrations/0001_create_sample_records.sql`: the same table and GIN index as T014 (DM "Sample record").
- [X] T022 [US2] `LIB/tests/functional/migrations.test.ts` (each case copies fixtures into its own temp folder under the OS temp directory and uses its own test database): scenario 1 (empty database → `applied` is `['0001_create_sample_records.sql']`, `sample_records` exists, `schema_migrations` has one row with the file's checksum); scenario 2 (second run → `applied` empty, row count unchanged, SC-004); scenario 3 (add `0002_good.sql` and `0003_bad.sql` whose second statement fails → `MigrationError` names `0003_bad.sql`, `0002` applied and recorded, nothing from `0003` exists and it is not recorded); scenario 4a (delete an applied file → `MigrationError` names it, nothing applied); scenario 4b (edit an applied file's content → `MigrationError` names it, nothing applied).

**Checkpoint**: US2 acceptance scenarios 1–4 pass; US1 still passes.

---

## Phase 5: User Story 3 - Run the library's tests against a real database (Priority: P3)

**Goal**: the functional target provides its own database, repeatably, and fails clearly without Docker.

**Independent Test**: [quickstart.md](./quickstart.md) rows "Repeatable" and "Docker missing".

- [X] T023 [US3] Repeatability (SC-002, scenario 2): run `pnpm nx run platform-shared-postgres:functional --skip-nx-cache` 10 times in a row, each logged in full to the scratchpad; all pass; afterwards `docker ps -a` shows no container from the runs. Any failure → STOP (§0.2).
- [X] T024 [US3] Docker missing (FR-020, scenario 3): the owner stops Docker Desktop; run the functional target once, logged in full; it fails within 30 s with the TDB message; the owner restarts Docker Desktop. Record the result in the phase report.

**Checkpoint**: US3 scenarios 1–3 confirmed.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T025 [P] `LIB/README.md` (FR-023): purpose, `DatabaseConfig` settings and defaults, the public interface with one example per function, writing and running migrations (file naming, forward only, consumer-owned folder, the in-transaction limit), how to run unit and functional tests (Docker prerequisite), what the library does not do (no logging, no app wiring).
- [X] T026 [P] `ISO/README.md` (new; the project has none): the unit and functional configs, `environment` and `database` options, `createTestDatabase`, the Docker prerequisite and message.
- [X] T027 [P] ADRs from `docs/adrs/0000-template.md` (FR-024, R9): `docs/adrs/records/data-platform-and-schema/0031-postgresql.md` (spec Decisions: PostgreSQL; MySQL, SQLite, DuckDB rejected), `docs/adrs/records/data-platform-and-schema/0032-data-access-and-migrations.md` (R1, R2, R6, R7, clarifications 1, 2, 4), `docs/adrs/records/testing-and-quality/0033-test-database-testcontainers.md` (R3, R4); add three rows to `docs/adrs/README.md`.
- [X] T028 Run [quickstart.md](./quickstart.md) and §5: `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache` (if `affected` covers every project only because `pnpm-lock.yaml` changed, run the same targets with `run-many -p platform-shared-postgres tools-test-isolated design-system` and say so, per the milestone skill); zero new warnings; any failure → STOP (§0.2).

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → Phase 3 (US1) → Phase 4 (US2) → Phase 5 (US3) → Phase 6.
- US2 uses US1's `Database` (T012) to run migrations, so it follows US1; US1 does not depend on US2 (its tests create
  the sample table directly, T014).
- US3 checks the whole functional run, so it follows US1 and US2.
- Within Phase 2: T004 → T005; T006 and T007 in parallel after T004; T008 last.
- Within US1: T009, T010, T011 in parallel → T012 → T013; T014 in parallel with T009–T013; T015–T018 in parallel
  after T013 and T014.
- Within US2: T019 and T021 in parallel → T020 → T022.

## Parallel Example: User Story 1

```text
T009 config.ts   |  T010 sql.ts   |  T011 errors.ts   |  T014 sample-table.ts
then T012 database.ts → T013 index.ts
then T015 queries | T016 transactions | T017 json | T018 connection
```

## Implementation Strategy

- MVP: Phases 1–3 (US1): platform code can use PostgreSQL with tests that prove it.
- Then US2 (migrations), US3 (repeatability and Docker message), Polish (README, ADRs, verification).
- One GitHub issue and commit per phase (milestone workflow); the PR opens after Phase 6.
