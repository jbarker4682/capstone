# Feature Specification: Data foundations for the agent

**Feature Branch**: `011-agent-chat-app` (folder and branch keep the original name; renaming them would break the
links from #10 and the phase issues)

**Created**: 2026-10-28 · **Amended**: 2026-10-30 (#90)

**Status**: Draft

**Input**: User description (2026-10-28): "An agent chat app for the host: the user types a question about their data
in a chat micro-frontend, and the agent answers with generated UI rather than text. [...] Out of scope: cloud
deployment, logins and secrets, pgvector." The full original text and its user stories now open spec 012's draft
([../012-agent-chat-mcp/spec.md](../012-agent-chat-mcp/spec.md)).

**Amendment (owner, 2026-10-30, #90)**: reviewing Phase 3's plan, the owner changed the design so that the model
chooses operations as tools through MCP (the Model Context Protocol, the standard way agents reach tools), one schema
definition per data domain is the single source of truth, and every record meets the
[audit standard](../../docs/architecture/audit-standard.md) (constitution Principle VI, ADR 0034). The spec is split:

- **Spec 011 (this spec): data foundations for the agent.** Schema as code, domain schemas, database per tenant,
  least-privilege roles, row-level security, identity on every row, change history linked to logs, the migration
  job, the finance domain's data access, and an audit export. Its users are the people who install, operate, audit,
  and develop the system.
- **Spec 012: agent chat on MCP.** The chat page, the agent host, the read-only MCP server, the chat domain's tables,
  and the chat user stories, built on this spec.

Phases 1 and 2 (T001–T029, issues #86 and #87) are built and stay part of this spec: the migration lock, `tools-build`
node options, `serve-cdn` routes, the `with-postgres` and `fake-ollama` bins, registry `config` through
`federation-core` and the host, the `ollama-lib` wrapper, the contracts library, the new `design-system` components,
and the scaffolded chat projects. Spec 012 builds on them; the parts this amendment replaces (the chat app's
migrations and `migrate` command) are reworked here.

**Decisions (owner, 2026-10-30)**, with their research entries:

- **Schema as code** (R16): each data domain is one TypeScript schema module, written with Drizzle's schema builder
  and our own helpers; tables, migrations, grants, policies, metadata, validation schemas, and the ERD all come from
  it.
- **Database per tenant** (R16): a tenant (one customer installation) is one database, chosen by the connection URL
  that the process running the work supplies.
- **Domain schemas** (R20): `iam` (identity: users, apps), `fin` (finance: categories, expenses, change records); the
  chat domain (`chat`) is spec 012's. References between peer business domains do not exist; everything may refer to
  `iam`.
- **Least privilege and row-level security** (R20): one login per service per tenant; no running service can change
  tables or delete rows; PostgreSQL itself limits each user to their own records.
- **Identity, personal data, and log links** (R20): every row records when, by which user, which app and version, and
  which database login; personal data never sits in business tables; every event on a record links to its log
  entries through the trace and span ids on its change row, not a column of the record.
- **A migration job** (R20): a dedicated platform app applies each domain's migrations to a tenant database; services
  never hold a login that can change tables.
- **Two data paths, one library** (R20): user requests and the model's tools (spec 012) reach finance data through
  the same `fin` data-access library, each with its own login.

## Clarifications

### Session 2026-10-28

- Q: When the model returns output that fails validation, should the platform app ask the model once more?
  → A: Yes, one retry with the validation errors. *(Spec 012.)*
- Q: What should the model produce? → A: A small answer plan, not A2UI messages. **Superseded 2026-10-30 (#90)**: the
  model calls read-only MCP tools, then returns a presentation plan (research R14, R17; spec 012).
- Q: Past answers: snapshot or current data? → A: A snapshot with its time, an outdated mark, and Refresh.
  *(Spec 012.)*
- Q: Should audit history be part of this spec? → A: A later spec, with change records only here. **Superseded
  2026-10-30 (#90)**: the audit standard is a project-wide target now (ADR 0034); this spec builds its Level 1
  foundations and an audit export.
- Q: Can the database be built from scratch as part of a later install? → A: Yes; migrations run as their own step;
  roles and tenancy belong to the deployment spec. **Partly superseded 2026-10-30 (#90)**: tenancy is database per
  tenant, and the roles and the bootstrap that creates them are defined here; secrets and a whole-system installer
  stay with the deployment spec.

### Session 2026-10-30 (owner review, #90)

- Q: Where do tables, the registry the model's tools read, and validation types come from? → A: One schema module per
  domain; everything else is generated from it (no hand-kept registry).
- Q: Tenant isolation: database or schema per tenant? → A: Database per tenant: strongest isolation, per-tenant
  restore and residency, tenants move by URL, a failed migration affects one tenant, no `search_path` leaks.
- Q: How are tables grouped inside a tenant database? → A: One short-named schema per domain (`iam`, `fin`; `chat` in
  spec 012); `public` stays empty.
- Q: Can domains reference each other? → A: Peer business domains never do (no column, foreign key, or relationship
  table); they connect only through traces (the trace ids on change rows). Every domain may refer to `iam`: the record owner by foreign key; the
  audit identity columns as plain values (no foreign key: one value that never changes, so a foreign key or link
  table only adds write cost). (Superseded on 2026-11-04 by ADR 0048 and FR-043: the `*_by_user_id` columns
  reference `iam.users(id)`.)
- Q: Who applies migrations? → A: Each domain library owns its migrations; a dedicated migration job applies them in
  dependency order; no service holds a login that can change tables.
- Q: What identity does each row carry? → A: When it was added, the user the request came from, the app and its
  version, and the database login; filled by the database from per-request settings, not by application code.
- Q: How are records linked to logs? → A: A generated link table per table, except link tables and
  `sys.schema_migrations` (record id, trace id, span id, action), written by a trigger in the same transaction; no
  trace id columns on business rows (FR-051). **Amended 2026-11-01** (owner, T040): the link tables are removed;
  each change row carries its event's trace id and span id, since a change row is written once for exactly one
  event; business rows still carry none (ADR 0039).
- Q: Personal data? → A: Business tables hold only opaque ids; personal fields will live only in an encrypted `iam`
  table (login spec); columns that may hold personal data are marked and never logged.
- Q: Row-level security? → A: Yes, on every user-data table, one policy per command, with least-privilege roles and
  no role that bypasses it.

## User Scenarios & Testing *(mandatory)*

Terms used below:

- **Tenant**: one installation of the system for one customer; here, one database.
- **User-data table**: a table whose rows belong to a user (the **record owner**, `owner_user_id`). A **table
  owner** is different: the database login that owns the table object.
- **Operator**: whoever installs and runs a tenant (later the deployment spec's installer); a developer locally.
- **Auditor**: whoever needs to show who did what, when, and with what result.

### User Story 1 - Install a tenant from nothing (Priority: P1)

An operator creates a tenant: the bootstrap creates the tenant database and its logins, the migration job applies the
`iam` and `fin` migrations, and the result is a complete, working database with reference data and a local user. A
developer gets the same locally with one documented command, plus optional sample expenses.

**Why this priority**: every other story, and spec 012, runs on a tenant database built this way.

**Independent Test**: on a machine with Docker running, bootstrap a tenant and run the migration job against an empty
server; the tenant database has the `iam` and `fin` schemas, their tables, roles, grants, and policies, the category
list, and the local user; running the job again changes nothing.

**Acceptance Scenarios**:

1. **Given** an empty PostgreSQL server, **When** the operator runs the bootstrap for tenant `acme` and then the
   migration job, **Then** database `acme` exists with schemas `iam`, `fin`, and `sys`, its group and login roles, the
   category reference rows, and the seeded local user; `public` is empty.
2. **Given** migrations are applied, **When** the job runs again, **Then** nothing changes and it reports nothing to
   apply.
3. **Given** two migration runs start at the same time against one tenant, **When** both finish, **Then** each
   migration was applied once and neither failed halfway.
4. **Given** two tenants on one server, **When** both are installed, **Then** each tenant's logins can connect only to
   their own database.
5. **Given** a developer with Docker running, **When** they follow the README's local steps, **Then** a local tenant
   exists with sample expenses loaded (sample data is not a migration).
6. **Given** the migration job is built, **When** it runs from its build output alone, **Then** it applies the
   migrations (`pg-native` is not needed).

---

### User Story 2 - Each user sees and changes only their own records (Priority: P2)

Data access for finance runs through the `fin` data-access library with a service's own login and a request context
(the user, app, version, and trace). PostgreSQL itself limits every read and write to the context's user, and each
login can do only what its service needs.

**Why this priority**: isolation that depends only on every query remembering a filter fails the first time one
forgets; the model-driven queries of spec 012 make that risk real.

**Independent Test**: with two users' expenses in one tenant, connect as each service login and run queries with and
without an owner filter; each user sees only their own rows, writes for another user are refused, and logins without
a privilege are refused.

**Acceptance Scenarios**:

1. **Given** expenses of users A and B, **When** a query with no owner filter runs in A's context, **Then** only A's
   expenses come back.
2. **Given** A's context, **When** code tries to add an expense owned by B, **Then** the database refuses it and
   nothing is saved.
3. **Given** the reader login, **When** it tries to insert or update, **Then** the database refuses it.
4. **Given** any application login, **When** it tries to delete a row or update a change record, **Then** the
   database refuses it.
5. **Given** A soft-deletes their expense, **When** A lists expenses, **Then** it no longer appears, and the row,
   with who deleted it and when, is still in the table.
6. **Given** no request context is set, **When** code reads or writes user data, **Then** the database refuses it.
7. **Given** the library's generic operations, **When** a list or summary is asked for any dataset in the schema
   metadata, with filters, sort, and a page cursor, **Then** results are exact (sums in SQL), ordered by creation
   time when no sort is given, and any column or operator the metadata does not allow is refused before SQL runs.
8. *(added 2026-11-04, owner)* **Given** A's expense, **When** A updates its amount and category, **Then** the row
   holds the new values with `updated_at` and A as `updated_by`, and one change record of kind `updated` holds the
   values before and after.
9. *(added 2026-11-04, owner)* **Given** A's context, **When** code tries to update B's expense or A's soft-deleted
   expense, **Then** it is refused and nothing changes.
10. *(added 2026-11-04, owner)* **Given** A's expenses, **When** A lists them filtered by category `Food` and by
    created-by name, **Then** only matching rows come back, and rows show the category and user by value, never by
    id.
11. *(added 2026-11-04, owner)* **Given** an expense described `Groceries`, **When** A filters description `like`
    `grocries`, **Then** it comes back.

---

### User Story 3 - Every record says who, what, and when (Priority: P3)

Every row records when it was added, the user the request came from, the app and its version, and the database login
that executed it; removal is a soft delete with the same facts; every change to an expense writes an append-only
change record; every event on a record links to its log entries through its change record's trace.

**Why this priority**: the audit standard's Level 1 (ADR 0034) is a project-wide requirement, and these records are
what US4 extracts.

**Independent Test**: add and soft-delete an expense in a request context with a known trace id; read the rows and
change records directly; every identity field is filled correctly and the change records name the trace.

**Acceptance Scenarios**:

1. **Given** a request context (user, app `platform-chat-app` 0.1.0, trace id), **When** an expense is added,
   **Then** its row holds `created_at`, that user, app, and version, and the database login, without the calling
   code supplying any of them.
2. **Given** the add above, **When** it commits, **Then** one change record (kind `created`, the values after, the
   trace id) exists, in the same transaction.
3. **Given** a change whose change record cannot be written, **When** it runs, **Then** nothing is saved.
4. **Given** an expense is soft-deleted, **When** it commits, **Then** its deleted fields are filled the same way, a
   change record of kind `soft_deleted` with the delete's trace id exists, and the row is still present.
5. **Given** a change record, **When** any login tries to update or delete it, **Then** it is refused.
6. *(added 2026-11-04, owner)* **Given** an expense is updated, **When** it commits, **Then** its `updated_*` fields
   are filled the same way and a change record of kind `updated` with the update's trace id holds the values before
   and after.

---

### User Story 4 - Extract an audit trail (Priority: P4)

An auditor runs the audit export for an expense, a user, or a trace id and gets the full database side of the trail:
the change records (for an expense, those for that record id, each carrying its `after` snapshot) with their trace and
span ids, and the actor identity on each, as JSON, ready to join with the log store by trace id.

**Why this priority**: recording is only useful if the trail can be produced on demand (audit standard item 9).

**Independent Test**: after US3's add and soft delete, run the export by expense id, by user, and by trace id; each
returns the same events with every identity field, in time order.

**Acceptance Scenarios**:

1. **Given** an expense with a change history, **When** the export runs for its id (`--expense <id>`), **Then** it
   lists the change records for that record id, each carrying its `after` snapshot, trace and span ids, and actor
   identity, in time order.
2. **Given** a user, **When** the export runs for that user, **Then** it lists every record they created, updated, or deleted
   in every domain (`iam`, `fin`), soft-deleted rows included, with the same detail.
3. **Given** a trace id, **When** the export runs for it, **Then** it lists every record that trace touched.
4. **Given** the export runs, **When** it reads, **Then** it uses the audit login, which can read every user's records
   and change nothing.

---

### User Story 5 - A developer changes a schema safely (Priority: P5)

A developer edits a domain's schema module (for example adds a column with its metadata), runs one command to
generate the migration and the ERD, and the check target fails whenever either is out of date.

**Why this priority**: one source of truth only holds if the generated files cannot drift from it.

**Independent Test**: add a column to the `fin` schema module; the check fails; run the generator; a new migration
and an updated ERD appear, the check passes, and the migration applies on top of the existing ones.

**Acceptance Scenarios**:

1. **Given** a schema module change without regenerating, **When** the check runs, **Then** it fails and names the
   domain. (Built: `schema sync`, run as `pnpm nx run <domain>:schema-sync`, regenerates the migrations, `tables.json`,
   and `erd.md` from `src/schema/index.ts`, and a second sync writes nothing (T058); the pre-commit hook that fails a
   commit on uncommitted drift is tracked by #108.)
2. **Given** the generator runs, **When** it finishes, **Then** a new forward-only migration and an updated ERD exist,
   and the new table or column already has the identity columns, grants, row-level security policies, and change
   table the helpers add.
3. **Given** a change that needs hand-written SQL (for example a backfill), **When** the developer runs
   `schema add-sql --name <words> --file <path>` with a checked SQL file, **Then** it runs the domain's candidate
   migration test against PostgreSQL and only then writes the correctly numbered migration file and records its
   sha256 in `tables.json`. Helper objects (functions, triggers, grants) are keyed and fingerprinted in `tables.json`,
   so `schema sync` upgrades a changed one in place (ADR 0055).
4. **Given** the generated migration, **When** the migration job applies it to an installed tenant, **Then** it
   succeeds and existing rows are kept.

### Edge Cases

- A migration file is edited after it was applied: the job refuses to run and names the file (spec 010 behaviour).
- A tenant database already has another domain's tables: each domain's history rows are separate
  (`sys.schema_migrations`, keyed by domain), so one domain's migrations never see the other's versions.
- The request context names a user that does not exist in `iam.users`: the library refuses to start the transaction.
- A query asks for a column or filter the metadata does not allow: refused before any SQL runs, with the column named.
- A free-text value contains personal data (for example "lunch with Jane Smith"): it is stored as given, marked by its
  column's metadata as possibly personal, and never written to logs.
- The bootstrap runs twice for the same tenant: it changes nothing and says the tenant exists.
- Amounts are stored and summed exactly (`numeric`), never as binary fractions.

## Requirements *(mandatory)*

### Functional Requirements

Requirement numbers FR-001 to FR-037 are the original spec's and stay with their text in spec 012's draft; the ones
this spec keeps are restated below with their numbers.

**Schema as code**

- **FR-038**: Each data domain MUST be defined once, in a schema module in that domain's data-access library. The
  module is the only source of the domain's tables, columns, keys, indexes, grants, row-level security policies, change
  tables, column metadata, lookup values, and validation schemas. *(amended 2026-11-04, owner)* Column metadata is
  deduced from every column (its role, type, operators, value set, and whether it may hold personal data) and never
  holds a column label: labels are a UI concern (FR-055).
- **FR-039**: A domain's migrations MUST be generated from its schema module as plain, forward-only SQL files in the
  domain library, including the trigger, policy, and grant SQL the schema helpers produce. Hand-written migrations
  are only for seed rows and backfills; `schema add-sql --name <words> --file <path>` takes a checked SQL file, runs
  the domain's candidate migration test against PostgreSQL, and only then writes the numbered file (sharing the
  generator's numbering) and records its sha256 in `tables.json`; they are covered by the check (FR-040) and the
  checksum history. Helper objects are keyed and fingerprinted in `tables.json`, so `schema sync` upgrades changed
  functions, triggers, and grants in place (ADR 0055). *(amended 2026-11-04, owner)* Before go-live, a schema
  change regenerates a domain's migrations from scratch instead of adding forward files, and local tenants are
  reinstalled; forward-only applies from go-live.
- **FR-040**: A check MUST fail when a domain's migrations or its ERD (a Mermaid diagram generated from the schema
  module) are out of date. Generating and checking are tool bins (constitution Principle II). `schema sync`
  (`pnpm nx run <domain>:schema-sync`) regenerates the migrations, `tables.json`, and `erd.md` from
  `src/schema/index.ts`, and a second sync writes nothing (T058); the pre-commit hook that fails a commit on
  uncommitted drift is tracked by #108.

**Domains and tenancy**

- **FR-041**: Each tenant MUST be its own database. The tenant is chosen only by the connection URL the running
  process is given; no migration or query names a database.
- **FR-042**: Inside a tenant database each domain MUST have its own schema with a name of 3–4 characters (`iam`,
  `fin`); `sys` holds the migration history; `public` MUST hold nothing and allow no creation.
- **FR-043**: References MUST follow these rules: foreign keys freely inside a domain; nothing at all between peer
  business domains (no column, foreign key, or relationship table); the record owner as a foreign key to `iam.users`;
  the audit identity columns as plain values with no foreign key. *(amended 2026-11-04, owner)* The user columns of
  the identity (`created_by_user_id`, `updated_by_user_id`, `deleted_by_user_id`) are foreign keys to `iam.users`, so
  their values can be shown by name (FR-055); the app id, app version, and database role columns stay plain values.

**Migrations**

- **FR-026** *(changed)*: Each domain library MUST own its migrations and its own rows in `sys.schema_migrations`,
  keyed by domain, applied with `platform-shared-postgres`'s `migrate()`.
- **FR-028** *(changed)*: A dedicated migration job MUST apply every domain's migrations to one tenant database, in
  dependency order (`iam` first), using that tenant's migrator login, as its own step apart from starting any service.
  No running service may hold a login that can create, alter, or drop tables.
- **FR-028a** *(changed)*: An empty server plus the bootstrap plus the migration job MUST give a complete tenant
  database: reference data (the category list) and the local user come from migrations; sample expenses do not.
- **FR-029**: Two migration runs against one tenant database at the same time MUST NOT both apply a migration
  (built in Phase 2).
- **FR-030** *(changed)*: Developers MUST have a documented way to start a local PostgreSQL in Docker, bootstrap a
  tenant, run the migration job, and load sample expenses, with no manual database steps.
- **FR-031** *(changed)*: The migration job's build output MUST run on its own (`pg-native` not required).

**Roles and row-level security**

- **FR-044**: A bootstrap script MUST create a tenant's database and its logins: group roles that hold privileges
  (`db_migrator`, `fin_reader`, `fin_writer`, `audit_reader`; spec 012 adds `chat_app`) and one login per service per tenant
  (`<tenant>_migrator`, `<tenant>_fin_reader`, `<tenant>_fin_writer`, `<tenant>_audit_reader`), each a member of one group.
  Only that tenant's logins may connect to its database. Running it again for an existing tenant MUST change nothing.
- **FR-045**: Privileges MUST be least privilege, granted by migrations: no login has `DELETE` on any table; no login
  can update an append-only table; updates are limited to named columns; no application login is a superuser or may
  bypass row-level security. *(amended 2026-11-04, owner)* The named columns are a user-data table's dimension and
  measure columns plus `deleted_at`, granted from the column roles (FR-055).
- **FR-046**: Every user-data table MUST have row-level security enabled and forced, with one policy per command
  (read, insert, update) limiting rows to the request context's user; a separate read policy MUST let the audit login
  read every user's rows. The read-only login's read policy MUST also hide soft-deleted rows. The schema helpers MUST
  generate these policies, so a new user-data table cannot lack them. *(amended 2026-11-04, owner)* A user-data
  table's change table MUST also have a read policy for the read-only login limiting change records to the request
  context's user, so auditable views (FR-062) show a user the history of their own records.
- **FR-047**: Every unit of database work on tenant data MUST run inside a request context that sets the user, app,
  app version, and trace id for that transaction only; work without a context, or with a user unknown to `iam.users`,
  MUST be refused.

**Identity, history, and logs**

- **FR-048**: Every row of every table MUST record `created_at` (indexed), `created_by_user_id`, `created_by_app_id`,
  `created_by_app_version`, and `created_by_db_role`, filled by the database from the request context and the
  executing login, not by application code; a write that supplies any of them MUST be refused. The same holds for
  the `deleted_by_*` columns of a soft delete. *(amended 2026-11-04, owner)* Every record table also has
  `updated_at`, `updated_by_user_id`, `updated_by_app_id`, `updated_by_app_version`, and `updated_by_db_role`, null
  until the first update and filled the same way on each update. Two layers enforce this: per-column `INSERT` grants
  refuse a service login's write that names an identity column, and a `BEFORE INSERT` trigger (`set_identity`)
  overwrites the `created_*` columns and clears `updated_*` and `deleted_*` for every role, the owning migrator
  included (ADR 0056).
- **FR-049**: Records MUST NOT be hard-deleted or have stored values trimmed or cut. Removal is a soft delete that
  fills `deleted_at`, `deleted_by_user_id`, `deleted_by_app_id`, `deleted_by_app_version`, and `deleted_by_db_role`;
  soft-deleted rows are hidden from normal reads. *(amended 2026-11-04, owner)* A soft-deleted row cannot be updated.
  The rule binds stored data from go-live; before it, schema changes may drop columns and their values.
- **FR-050** *(was FR-027a; amended 2026-11-04, owner)*: Every change to a record of any table except change tables and
  `sys.schema_migrations` MUST write one append-only change record in the same transaction (kind `created`,
  `updated`, or `soft_deleted`, values before and after, trace id, span id, identity), in the one change table the
  schema helpers generate for that table; a change that fails MUST leave no record. An update may change only
  dimension and measure columns; a change to a key, identity, or internal column is refused.
- **FR-051** *(amended 2026-11-01)*: Every change record MUST carry the trace id (`ctx.trace_id`, required) and the
  span id (`ctx.span_id`, when set) of the event it records, written by the same trigger in the same transaction;
  change tables are indexed on the trace id. `sys.schema_migrations` rows carry the run's trace id. Business tables
  MUST NOT carry trace id columns.
- **FR-052**: Business tables MUST hold only opaque user ids, never personal data about users. `iam.users` MUST hold
  no personal fields. Columns that may hold personal data (for example free-text descriptions) MUST be marked in the
  schema metadata and MUST NOT be written to logs; library errors and log lines MUST NOT include bound parameters or
  row values. *(amended 2026-11-04, owner)* A user's display name lives in `iam.user_profiles` (one row per user,
  `display_name` marked personal), the only place a user's personal data is kept; `iam.users` still holds none.
- **FR-053**: Reads that ask for no order MUST return rows by `created_at` ascending, then by primary key.
- **FR-054**: An audit export command MUST produce, as JSON, the database side of the trail for an expense, a user, or
  a trace id (records, change records with their trace and span ids, identity, in time order, soft-deleted rows
  included), using the audit login. "A user's records" are those whose `created_by_user_id`, `updated_by_user_id`, or
  `deleted_by_user_id` is that user. Each event's identity names the user by `userId` and by `userName`, the display
  name from `iam.user_profiles` *(amended 2026-11-04)*. `--expense <id>` exports the change events matching that
  record id, each carrying its `after` snapshot, trace and span ids, and actor identity.

**Finance data access**

- **FR-055**: The `fin` data-access library MUST offer generic, deterministic operations driven by the schema
  metadata: list a dataset (filters, sort, page size, keyset cursor) and summarize it (group by, measures). Columns,
  filters, and sorts the metadata does not allow MUST be refused before SQL runs; all values MUST be parameters;
  identifiers come only from the schema. *(amended 2026-11-04, owner; research R21)*:
  - Rows are restricted (FR-046); columns are not. Every column's role is deduced from the schema: dimension, measure,
    audit time, audit user, key, or internal (data-model.md "Column roles"). Dimensions, measures, audit times, and
    audit users are visible, filterable, and sortable; keys (primary, foreign, and relationship keys that are not a
    dimension) and internal columns (app id, app version, database role, and the soft-delete columns `deleted_at` and
    `deleted_by_user_id`, which are null in every row a read returns) are not *(amended 2026-11-28, #326)*.
  - Only domain record tables are datasets. Lookups appear only as values of the columns that reference them;
    `iam.*`, `sys.*`, and change tables are never datasets (change tables feed auditable views only, FR-062).
  - A reference (a foreign key column that is a dimension or an audit user) is shown, filtered, grouped, and sorted
    by the referenced table's value column, never by its id, by one rule from the foreign key metadata.
  - Operators come from the column type: text `eq`, `in`, `contains`, `like`; dates and timestamps `eq`, `range`;
    numbers `eq`, `in`, `range`; jsonb none. `eq` is an exact match of one value; `in` an exact match of any value in
    a list; `contains` a case-insensitive substring match with `%` and `_` taken literally; `like` a fuzzy match by the
    matcher (FR-061); `range` between two bounds, either optional.
  - No column label is stored or returned; the UI owns labels.
- **FR-056** *(amended 2026-11-04, owner)*: The library MUST offer the add-expense command (validated values; date not
  after today in the time zone the caller passes from its `TIME_ZONE` setting, default America/New_York), the
  update-expense command (the same rules for each value given), and soft delete, each writing its change record.
  Commands take values keyed by column key (`categoryId` taking a lookup value such as `'Food'`) and a row by its row
  handle, never an id.
- **FR-057** *(amended 2026-11-04, owner)*: Results MUST use one generic shape (research R17): the query that produced
  them, the columns with their metadata (key, role, type, filters, sortable, group, aggregates, value set, measure
  unit; no label), the rows as `{ ref, values }` (money, dates, timestamps, and big integers as strings; references as
  their values), the total count, and the next cursor. `ref` is an opaque row handle a client sends back to update,
  soft-delete, or show the history of that row; it is never displayed, filtered, or sorted.
- **FR-060** *(added 2026-11-04, owner)*: A column that accepts a defined set of values MUST say so in its metadata:
  an inline list (for example `iam.users.kind`, a change record's kind) or a lookup. A lookup table and its rows MUST
  be generated from its declaration in the schema module (the values are declared once there and generated into the
  domain's migrations); a lookup's value column is unique, and inputs and filters name values, which the library
  resolves to keys in SQL.
- **FR-061** *(added 2026-11-04, owner; research R22)*: The `like` operator MUST use one matcher, chosen in one place
  in the schema helpers. Today's matcher is PostgreSQL's `pg_trgm` (trigram similarity): `migrate()` installs
  `REQUIRED_EXTENSIONS` (`pg_trgm`) into schema `sys` on every run, and `table()` declares the GIN trigram index on
  each text dimension, so `drizzle-kit` writes and drops it (ADR 0055). Swapping the matcher MUST change only the matcher module
  and its selection line; schema sync then regenerates the setup and indexes, and operators, metadata, and results do
  not change.
- **FR-062** *(added 2026-11-04, owner)*: The library MUST offer auditable views over the change records of a user's
  accessible records: one record's history (`recordHistory`) and every change in a dataset since a time
  (`changesSince`). Each event gives its time, kind, the user by display name, and the changed fields with their
  values before and after, references resolved to values.

**Libraries and tools**

- **FR-058**: `platform-shared-postgres` MUST offer transaction-local settings, a way to run queries built by the
  schema library's query builder (never raw SQL text), `setSettings` for a transaction already open, and a domain key,
  the identity to record, and the required `extensions` list for
  `migrate(db, { folder, domain, identity, extensions })`;
  `platform-shared-iam-data` MUST offer the request context (`withDataContext`), which checks the user and app and
  then uses those settings.
- **FR-059**: No password MUST be committed or written into a URL setting. Each process reads each password from a
  file named by a `*_PASSWORD_FILE` setting. Locally, a generated, gitignored store provides those files under
  `SECRETS_DIR` (`<dir>/admin` and `<dir>/<tenant>/<login>`, written by `secrets-init --tenant <name>` as mode `0600`
  files in mode `0700` directories; ADR 0057); in production, the platform injects them from a secrets store
  (ADR 0043).
- **FR-035**: Any new test capability (for example bootstrapping tenant roles in tests) MUST be added to a tool project
  and used through its interface.

**Tests**

- **FR-034** *(changed)*: Every behaviour above MUST have unit or functional tests. Isolation tests MUST connect as the
  service logins (never a superuser) and prove US2's scenarios with two users; history tests MUST prove a failed change
  leaves no change record.

**Documentation and decisions**

- **FR-036**: Each new project MUST have a README with its purpose, interface, configuration, how to run and test it,
  and a Mermaid diagram of how its parts fit together.
- **FR-037** *(changed)*: ADRs MUST record schema as code, database per tenant, domain schemas and reference rules,
  roles and row-level security, identity and log links (the trace on change records), the migration job, and secrets
  (ADRs 0035–0040 and 0043; 0041–0042 are proposed for spec 012). *(amended 2026-11-04, owner)* ADR 0048 records
  column roles and value resolution from metadata, and ADR 0049 fuzzy matching through a swappable matcher. ADRs
  0046 (schema sync names migrations), 0050 (file names follow the primary export), 0055 (helper objects keyed and
  fingerprinted), 0056 (records updated in place), and 0057 (migration job history and secrets layout) record the
  decisions made while building it.

### Key Entities

- **Tenant**: one customer installation; one database.
- **Domain schema**: the tables of one domain inside a tenant database (`iam`, `fin`).
- **Schema module**: the TypeScript definition of a domain, the source of everything generated for it.
- **User** (`iam.users`): an opaque id, whether it is a system account, and identity columns; no personal fields.
  One seeded local user until the login spec.
- **App** (`iam.apps`): a service that acts on data, by stable name.
- **Category** (`fin.categories`): reference data.
- **Expense** (`fin.expenses`): a spending record with its record owner, date, description (possibly personal),
  category, exact amount, identity, and soft-delete fields.
- **Change record** (`fin.expense_changes`): an append-only entry for one change to an expense, with the trace and
  span that hold its log entries.
- **Request context**: the user, app, app version, and trace id set for one transaction.
- **Group role / login role**: who holds privileges / who connects; one login per service per tenant.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From an empty server, bootstrap plus migration job produce a complete tenant in one command each, and a
  second run changes nothing.
- **SC-002**: In tests with two users, 0 queries return or change another user's rows, with or without an owner
  filter in the query.
- **SC-003**: 100% of tables have the five identity columns; 100% of tables except change tables and
  `sys.schema_migrations` have a change table, and 100% of change tables have trace and span id columns;
  100% of user-data tables have forced row-level security and their policies; 100% of record tables have the five
  `updated_*` columns; every `*_by_user_id` column is a foreign key to `iam.users`; every text dimension has a matcher
  GIN trigram index; every table has its `BEFORE DELETE` and `BEFORE TRUNCATE` refusal triggers (checked from the
  installed database's catalog, not by hand; T054).
- **SC-004**: Every change in the tests produces exactly one change record, carrying its trace id, and every failed
  change produces none.
- **SC-005**: The audit export returns, for each test record, every event with all identity fields, in time order.
- **SC-006**: The schema check fails within one run after any undeclared change and passes after regeneration.
  `schema sync` (`pnpm nx run <domain>:schema-sync`) regenerates the migrations, `tables.json`, and `erd.md` from
  `src/schema/index.ts`, and a second sync writes nothing (T058); the pre-commit hook that fails a commit on
  uncommitted drift is tracked by #108.
- **SC-007**: No running service's login can create, alter, or drop a table, or delete a row (checked by tests that
  try).
- **SC-008**: No log line, error message, or test report contains a database password or a value from a column marked
  as possibly personal.
- **SC-009**: The §5 verification passes for every project the spec touches, with zero new lint warnings and zero
  type errors.

## Assumptions

- No login yet: one seeded local user; the login spec adds sessions, personal data storage, and verified identities,
  replacing only where the request context's user comes from.
- Tenants run on one PostgreSQL 17 server locally; spreading them across servers needs only different URLs.
- Docker Desktop on WSL runs the local database and the tests; CI (#18) does not exist yet.
- Drizzle ORM 0.45.x is the stable line; drizzle-kit qualifies every generated name with the domain's schema, and a
  domain's first migration creates that schema (spike 2026-10-30, research R16); nothing names `public`.
- The secrets store product and dynamic database logins belong to the deployment spec; this spec fixes the reader
  contract: `*_PASSWORD_FILE` settings and the `SECRETS_DIR` layout (`<dir>/admin`, `<dir>/<tenant>/<login>`)
  (FR-059, ADR 0043, ADR 0057).
- The log store that joins PostgreSQL by trace id is chosen in #50; until then the export covers the database side.
- One currency, two decimal places (multi-currency is a backlog spike).

## Out of Scope

- The chat page, the agent host, the MCP server, the `chat` domain, and the chat user stories (spec 012).
- Login, sessions, `iam.user_pii` and its encryption, permissions and sharing (later specs; the seams are here).
- Audit standard Level 2: hash chaining, WORM copies, retention policies, crypto-shredding, logging-failure alerts,
  non-repudiation.
- The whole-system installer, cloud deployment, and the production secrets store product (this spec fixes the
  `*_PASSWORD_FILE` and `SECRETS_DIR` file contract, FR-059).
- Table paging in server mode, virtualization, request cancellation, health push (backlog).
