# Feature Specification: PostgreSQL data platform

**Feature Branch**: `010-data-platform`

**Created**: 2026-10-28

**Status**: Draft

**Input**: User description: "A PostgreSQL data platform for Node (platform) code: a shared platform adapters library
that gives platform apps a pooled connection, parameterized queries, transactions and JSONB support, plus versioned
schema migrations. The configuration (connection URL) comes from the environment. Local only: the database runs in
Docker (Docker Desktop on WSL), is free to run, and uses only standard PostgreSQL features so a managed service (AWS
RDS/Aurora, Snowflake Postgres) can be swapped in later. Proof is functional tests that run the adapter and
migrations against a real PostgreSQL container, using a minimal sample table. Browsers never connect to the
database. Out of scope: any platform app or e2e test (deferred to the first real platform app), cloud deployment,
security, logins and secrets management (a later spec), pgvector, and the chat domain (spec 011). The choice of
driver or query layer, migration tool, how tests get a database, and where the library goes are decided in plan
research (a dependency synopsis is required for any new dependency)."

**Decisions (owner, 2026-10-27 and 2026-10-28, see `handoff.md`)**:
- **PostgreSQL**: free (PostgreSQL License), offered as a managed service on AWS (RDS, Aurora) and Snowflake
  (Snowflake Postgres), JSONB for documents such as spec 011's A2UI messages, pgvector available later. Rejected:
  MySQL (GPL and Oracle ownership, weaker JSON), SQLite through `node:sqlite` (not a cloud database), DuckDB
  (analytics engine, not an application store).
- **Its own spec before the chat app**: keeps spec 011 reviewable and lets any later platform app reuse the
  database layer.
- **Node only**: database access is a platform adapters library; browsers never connect to the database.
- **Local only**: the database runs in Docker (Docker Desktop on WSL). Cloud deployment, security, logins, and
  secrets management belong to a later spec, which is easier once they work locally (owner, 2026-10-28).
- **Functional tests are the proof** (owner, 2026-10-28): no platform app and no e2e test in this spec. A platform
  app written only to enable e2e tests would mix concerns; the first real platform app (for example spec 011's)
  brings app wiring, bundling, and e2e database setup.
- **Deferred to plan research**: the driver or query layer, the migration tool, how tests get a database
  (for example a Compose file or Testcontainers), and where the library lives. Every new dependency gets a
  dependency synopsis.

## Clarifications

### Session 2026-10-28

- Q: Where should migrations live: with the shared database library, or with each app that owns the tables? → A:
  The library provides only the migration runner; each consumer (app or domain library) keeps its own migration
  folder and passes it to the runner. The sample table's migration is a test fixture of the library.
- Q: Should migrations only move forward, or should each one also come with an undo script? → A: Forward only; a
  mistake is fixed by a new migration, and local and test databases are rebuilt from scratch.
- Q: Should this spec also give developers a command to start a local database for their own use? → A: No; only
  the functional tests get a database. The first real platform app adds a local development database.
- Q: Should the database library write its own log lines, or only return errors and leave logging to the app? →
  A: No logging in the library; it returns errors with the database's reason, and the calling app logs them.

## User Scenarios & Testing *(mandatory)*

The users of this feature are developers of platform (Node) apps in this repository, and the agents working
for them.

### User Story 1 - Read and write data from platform code (Priority: P1)

A developer building a platform app imports the database library, gives it the connection URL from the
environment, and reads and writes rows with parameterized queries. Several operations can run in one
transaction, which either commits as a whole or leaves no trace. JSON documents are stored and queried as
structured data, not as text.

**Why this priority**: this is the capability every later platform app needs; without it nothing else in the
spec has a purpose.

**Independent Test**: a functional test against a real PostgreSQL database inserts, reads, updates, and deletes
rows of the sample table, runs a transaction that commits and one that fails and rolls back, and stores and
queries a JSON document by one of its fields.

**Acceptance Scenarios**:

1. **Given** a running database and a valid connection URL, **When** platform code inserts a sample record and
   reads it back by its key, **Then** the record read equals the record written.
2. **Given** a query whose values come from caller input, **When** the input contains SQL syntax (for example a
   quote and a `DROP TABLE` fragment), **Then** the input is stored as plain data and no statement other than
   the intended one runs.
3. **Given** a transaction with two writes, **When** the second write fails, **Then** neither write is in the
   database and the caller receives the error.
4. **Given** a sample record with a JSON document, **When** platform code queries records by a field inside the
   document, **Then** only the matching records are returned and the document reads back with the same
   structure and values.
5. **Given** many queries issued at once, **When** they complete, **Then** they shared a bounded number of
   connections and every connection was returned for reuse.
6. **Given** a platform app shutting down, **When** it closes the library, **Then** all its connections close
   and the process can exit.

---

### User Story 2 - Change the schema through versioned migrations (Priority: P2)

A developer changes the database schema by adding a numbered migration to the migration folder of the project
that owns the tables (an app or a domain library). Running the library's migration runner on that folder applies
every migration the database has not seen yet, in order, and records each one, so every database built from the
same repository revision has the same schema.

**Why this priority**: tables must exist before code can use them, and hand-made schema changes drift between
machines; migrations are how User Story 1's table comes to exist.

**Independent Test**: a functional test runs migrations against an empty database, checks that the sample table
exists and that the history lists each migration, runs migrations again and sees no change, then adds a
failing migration and sees that it leaves no partial change.

**Acceptance Scenarios**:

1. **Given** an empty database, **When** migrations run, **Then** every migration applies in order and the
   history records each one.
2. **Given** a database already at the latest migration, **When** migrations run again, **Then** nothing
   changes and the run reports that nothing was pending.
3. **Given** a migration that fails partway, **When** migrations run, **Then** that migration's changes are not
   applied, it is not recorded as applied, earlier migrations stay applied, and the run reports which migration
   failed and why.
4. **Given** the history records a migration that is no longer in the repository, or a recorded migration whose
   content changed, **When** migrations run, **Then** the run stops and reports the mismatch instead of guessing.

---

### User Story 3 - Run the library's tests against a real database (Priority: P3)

A developer with Docker installed runs the library's functional tests through the normal Nx target, and the tests
get a real PostgreSQL database without any manual setup or paid service.

**Why this priority**: User Stories 1 and 2 are only proven if their tests run the same way on every machine;
this story makes that repeatable.

**Independent Test**: on a machine with Docker running and no database started, the functional target passes;
running it twice in a row passes both times with the same results.

**Acceptance Scenarios**:

1. **Given** Docker is running and no database is started, **When** the developer runs the functional target,
   **Then** a database is provided, the tests run against it, and the result is reported in the usual place.
2. **Given** the functional tests ran once, **When** they run again, **Then** they pass without manual cleanup,
   because no test depends on data another run or test left behind.
3. **Given** Docker is not running, **When** the developer runs the functional target, **Then** it fails at
   once with a message that names Docker as the cause, not with a timeout or an unrelated error.

### Edge Cases

- The connection URL is missing or malformed: the library reports a configuration error that names the setting,
  before any query runs.
- The database is unreachable or stops mid-run: a query fails within a bounded time with an error that says the
  database could not be reached; it does not hang.
- An error message, log line, or thrown error would include the connection URL: the password is never shown.
- A query fails (for example a constraint violation): the caller receives an error that keeps the database's
  reason, and the connection returns to the pool in a usable state.
- A JSON value that is not valid JSON, or a value the JSON column cannot hold, is rejected with an error rather
  than stored as text.

## Requirements *(mandatory)*

### Functional Requirements

**Library**

- **FR-001**: The repository MUST have a platform library that gives platform (Node) code access to a PostgreSQL
  database; browser code MUST NOT be able to import it (the boundary rules reject the import).
- **FR-002**: The library MUST read its connection settings from a connection URL supplied by the caller, which
  apps take from the environment; the library MUST NOT read secrets files or hard-code credentials.
- **FR-003**: The library MUST report a missing or malformed connection URL as a configuration error naming the
  setting, before any query runs.
- **FR-004**: The library MUST use a bounded pool of connections shared by all queries of one app, and MUST
  close every connection when the app closes the library.
- **FR-005**: Every query MUST pass values separately from the statement text (parameterized); the library's
  public interface MUST NOT offer a way to build a statement by joining caller input into SQL text.
- **FR-006**: The library MUST run several operations in one transaction that commits only when all succeed and
  otherwise rolls back and passes the error to the caller.
- **FR-007**: The library MUST store JSON documents in a JSON column type the database can query and index
  (JSONB), and MUST support filtering records by a field inside a document.
- **FR-008**: Query results MUST be typed for the caller (no `any`); untyped database rows are narrowed or
  validated before the caller sees them.
- **FR-009**: Errors MUST keep the database's reason (for example which constraint failed) and MUST NOT include
  the connection password. The library MUST NOT write log lines; it returns errors and the calling app logs
  them with its own request context.
- **FR-010**: A query against an unreachable database MUST fail within a bounded, configurable time.
- **FR-011**: The library MUST use only features of standard PostgreSQL that the managed services named in the
  decisions also offer, so changing the connection URL is enough to point it at one of them.

**Migrations**

- **FR-012**: Schema changes MUST be versioned migration files in the repository, applied in a fixed order. Each
  consumer (app or domain library) owns the migration folder for its tables; the shared library holds the
  migration runner and no app's tables. Migrations only move forward: there are no undo scripts, and a mistake
  is fixed by a new migration.
- **FR-013**: Running migrations MUST apply only migrations the database has not recorded, record each applied
  migration, and report what it applied; running them on an up-to-date database MUST change nothing.
- **FR-014**: A migration that fails MUST leave none of its own changes in the database and MUST NOT be recorded;
  the run MUST stop and name the failed migration.
- **FR-015**: Running migrations MUST stop with a report when the recorded history does not match the
  repository's migrations (a recorded migration is missing or its content changed).
- **FR-016**: The spec MUST deliver one migration that creates the minimal sample table (Key Entities), as a
  test fixture of the library's functional tests, not as part of the library's runtime schema.
- **FR-017**: The migration runner MUST take the consumer's migration folder as input and MUST be callable by a
  developer and by a test (for example a bin or a function), not run by hand.

**Local database and tests**

- **FR-018**: The library's functional tests MUST run against a real PostgreSQL database in Docker, provided
  automatically when the functional target runs, at no cost and with no account.
- **FR-019**: The functional tests MUST NOT depend on data left by another test or an earlier run.
- **FR-020**: When Docker is unavailable, the functional target MUST fail early with a message naming Docker.
- **FR-021**: Providing a database to tests MUST be a capability of a tool project (`tools/*`), called through
  its interface, not set up by each consuming project with the underlying library (constitution Principle II).
- **FR-022**: The PostgreSQL version used in tests MUST be pinned, and MUST be a version the managed services
  named in the decisions support.

**Documentation and decisions**

- **FR-023**: The library MUST have a README covering its purpose, the connection setting, the public interface,
  how to add and run a migration, and how to run its tests.
- **FR-024**: An ADR MUST record the choice of PostgreSQL and the rejected alternatives (decisions above); further
  ADRs record the plan's choices of query layer, migration tool, and test database where they are architecture
  decisions.

### Key Entities

- **Connection settings**: the connection URL (host, port, database, user, password) plus pool size and
  timeout; supplied by the caller, never logged with the password.
- **Migration**: one ordered, versioned schema change stored in its owning project's migration folder,
  identified by its version and name, with content that must not change once applied.
- **Migration history**: the database's record of which migrations were applied and when, and a fingerprint of
  each one's content.
- **Sample record**: the minimal table that proves the library and migrations work: a generated key, a name, a
  JSON document, and a creation time. It is a test fixture standing in for real domain tables, which later
  specs add in their own projects.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a machine with Docker running, a developer goes from a fresh clone and `pnpm install` to a
  passing functional run of the library with one command and no manual database setup.
- **SC-002**: The functional run passes 10 times in a row on the same machine without any cleanup between runs.
- **SC-003**: Every acceptance scenario of User Stories 1 and 2 is covered by at least one functional test.
- **SC-004**: Running migrations a second time on an up-to-date database changes nothing and reports nothing
  pending.
- **SC-005**: No error message, log line, or test report produced by the library or its tests contains the
  connection password.
- **SC-006**: Running the database and its tests costs nothing and needs no account or cloud service.
- **SC-007**: The §5 verification (`lint typecheck typecheck-unit unit typecheck-functional functional`) passes
  for every project the spec touches, with zero new lint warnings and zero type errors.

## Assumptions

- Docker Desktop on WSL is installed and running on the developer's machine; installing it is not part of the
  spec. Flaky WSL networking (#3) may affect container start-up; it is tracked there, not here.
- The connection URL in local development and tests contains a local, non-secret password; real secrets
  management arrives with the cloud deployment spec.
- One database serves one app's needs here; multi-tenant schemas, read replicas, and connection routing are not
  needed yet.
- Spec 011 (agent chat app) is the first consumer and adds its own tables through migrations in its own
  project; this spec adds only the sample table, as a test fixture.
- The existing `libs/ollama` and other legacy libraries are unaffected.
- Whether the Technology & Dependency Constraints section of the constitution needs to name PostgreSQL and
  Docker is checked in the plan's Constitution Check.
- CI (#18) does not exist yet; the functional tests run locally only.

## Out of Scope

- Any platform app, and any e2e test (the first real platform app brings them).
- Cloud deployment, security, logins and roles, secrets management, network policy.
- pgvector and any other database extension.
- The chat domain and its tables (spec 011).
- Backups, replication, and performance tuning.
- Undo (down) migrations and rolling back applied migrations.
- A local development database outside the tests (the first real platform app adds it).
