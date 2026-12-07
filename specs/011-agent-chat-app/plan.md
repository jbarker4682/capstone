# Implementation Plan: Data foundations for the agent

**Branch**: `011-agent-chat-app` | **Date**: 2026-10-30 (amended, #90; first plan 2026-10-28) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/011-agent-chat-app/spec.md`

## Summary

Each data domain is described once, in a TypeScript schema module written with Drizzle's schema builder and our own
helpers. The helpers give every table the five `created_*` identity columns (when, which user, which app and version,
which database login) and `DELETE`/`TRUNCATE` refusal triggers; every record table also gets the `updated_*` columns
and a change table (`<record>_changes`) whose rows carry each event's trace, written by history triggers; tables with
removable records get the `deleted_*` soft-delete columns; user-data tables get forced row-level security policies;
and the grants come from the same helpers, so no table can be missing them. From the module come plain SQL migrations (drizzle-kit), the column
metadata the model's tools will read (spec 012), zod schemas, and a Mermaid ERD; a tool bin generates them and a
check fails when they drift.

Each tenant is its own database, chosen by connection URL. Inside it, `iam` holds users and apps, `fin` holds
categories, expenses, and their change records, and `sys` holds the migration history. A bootstrap creates a tenant's
database and least-privilege logins; a dedicated migration job applies each domain's migrations; no running service
can change tables or delete rows. The `fin` data-access library offers generic, metadata-driven list and summary
operations (keyset paging, exact sums), the `addExpense`, `updateExpense`, and `softDeleteExpense` commands, and the
`recordHistory` and `changesSince` auditable views, all inside a request context that
PostgreSQL uses for identity defaults and row-level security. An audit export produces the database side of any
trail. Research: [research.md](./research.md) R14–R22 (R1–R13 for Phases 1–2).

## Technical Context

**Language/Version**: TypeScript 7 (strict), ESM, Node >= 22.23.4

**Primary Dependencies**: new: `drizzle-orm` 0.45.x and `drizzle-zod` 0.8.x (≥ 0.8.3, for zod 4) in
`platform-shared-postgres` and the domain libraries; `drizzle-kit` 0.31.x and `libpg-query` in `tools-schema`
(ADR 0055). Existing: `pg` 8.23.1,
`zod` 4.6.5, `@testcontainers/postgresql` 12.2.1. Exact versions pinned at install, each with a dependency synopsis
(research R16).

**Storage**: PostgreSQL 17 (`postgres:17.11-alpine`); one database per tenant; schemas `iam`, `fin`, `sys`
([data-model.md](./data-model.md))

**Testing**: unit (Vitest) for helpers, metadata checks, query building, and generation; functional (Node + test
database) for migrations, roles, row-level security, triggers, operations, and the audit export, connecting as the
service logins; e2e for the migration job's build output (`platform-db-migrate-e2e`)

**Target Platform**: Node on Linux (WSL 2) with Docker Desktop

**Project Type**: libraries + platform CLI apps + tool

**Performance Goals**: list and summary over a few thousand rows answer within the statement timeout; keyset paging
cost independent of page depth

**Constraints**: no raw SQL text from callers (FR-005 of spec 010, kept); identifiers only from the schema; no
application login is a superuser or bypasses row-level security; nothing trimmed or hard-deleted; nothing from
`tools/*` in runtime output

**Scale/Scope**: 2 domains (6 business and system tables plus their change tables), 5 user stories, 7 new projects,
5 changed projects, 14 ADRs (0035–0040, 0043, 0046, 0048–0050, 0055–0057)

## Constitution Check

*GATE: checked before research and again after design (constitution 2.3.0); re-checked 2026-11-04 against 2.5.0 for
the metadata model rework (rows I, IV, VI, and Technology below); re-checked 2026-11-09 against v2.6.1 (rows IV, V,
and VI below).*

| Principle | Check | Result |
|---|---|---|
| I. Monorepo discipline | New projects from the generators at ADR 0025 paths, one `scope`/`type`/`runtime` tag each; domain libraries in group `shared` (`scope:shared`) because both `platform-chat-app` (`scope:chat`) and spec 012's `data-mcp` use them; entry-point imports only; no Nx plugins | Pass |
| II. Tooling through tool projects | Generating migrations and the ERD, and checking them, are `tools-schema` bins run from each domain library's scripts; drizzle-kit is only `tools-schema`'s dependency; the test tenant helper is in `tools-test-isolated`; nothing from tools in runtime output | Pass |
| III. Test-backed changes | Every scenario has a functional test; isolation tests connect as service logins; history tests prove a failed change leaves nothing | Pass |
| IV. Strict, minimal TypeScript | zod schemas from the tables (`drizzle-zod`); generic results typed by contract; no `any` (Drizzle's `any`-typed internals stay behind our helpers); metadata deduced from the schema, not listed per column (2.5.0 re-check); the `./schema` subpath export on `platform-shared-iam-data` is justified in Complexity Tracking | Pass |
| V. Accessible UI & bounded AI | Phases 1–2 built the `design-system` components; Phases 3–9 have no UI or model call; the read-only path spec 012's model will use is a separate login with no write privilege, whose read policy also hides soft-deleted rows; diagrams go to Mermaid Chart as source only (2.3.0) | Pass |
| VI. Auditable by default (2.6.1) | Actor identity columns (`created_*`) on every table, which callers cannot supply; soft delete; every creation, update, and soft delete of a record recorded in its `<record>_changes` table with `before`, `after`, actor identity, `trace_id`, and `span_id` (change tables and `sys` tables have no change table of their own); `sys.schema_migrations.trace_id` on every history row; forced row-level security; two-year retention by keeping everything; audit export; all generated by the schema helpers (audit standard Level 1 items 1–14, except operational logs through OpenTelemetry, which is #50). Users read their own records' history through auditable views | Pass, with #50 noted |
| Technology & dependency constraints | New dependencies (drizzle-orm, drizzle-zod, drizzle-kit) and interface changes (`platform-shared-postgres`, `tools-test-isolated`), new tool project (`tools-schema`): listed under Approval items. 2.5.0 re-check: the `pg_trgm` extension, bundled with PostgreSQL (research R22, Complexity Tracking) | Pass, approval required |
| Workflow & quality gates | §5 verification with `--skip-nx-cache`; e2e after asking | Pass |

Post-design re-check: no violation; the `shared` group for domain libraries follows the existing scope rule (ADR
0026) instead of adding scope rules (Complexity Tracking).

## Approval items (ask-first, `AGENTS.md` §4)

1. Dependencies (each with a synopsis before install): `drizzle-orm` and `drizzle-zod` to `platform-shared-postgres`,
   `platform-shared-iam-data`, `platform-shared-fin-data`; `drizzle-kit` and `libpg-query` (ADR 0055) to
   `tools-schema`; all through the pnpm catalog (ADR 0007).
2. `platform-shared-postgres` interface: `withSettings`, `setSettings`, `run` for Drizzle query objects, `migrate()`
   with `domain`, `identity`, and the required `extensions`, `bootstrapTenant` (given the group roles from
   `groupsOf(orderDomains(...))` in `platform-shared-iam-data`), `createDatabase` `passwordFile`
   ([contracts/data-access.md](./contracts/data-access.md)).
3. New tool project `tools-schema` with one bin, `schema` (`sync`, `add-sql`)
   ([contracts/schema-dsl.md](./contracts/schema-dsl.md), ADR 0046).
4. `tools-test-isolated` interface: `createTestTenant`, and a random password per run for the shared test container;
   `tools-test-e2e` `with-postgres --url-env` and `--secrets-dir-env`; `tools-build` `files` accepts generic
   `{ from, to }` entries ([contracts/tool-changes.md](./contracts/tool-changes.md)).
5. Remove `platform-chat-app`'s `migrations/` and `migrate` command (its tables move to `fin` here and `chat` in spec
   012); `platform-chat-e2e`'s migrate check moves to `platform-db-migrate-e2e`.
6. New projects: `platform-shared-iam-data`, `platform-shared-fin-data`, `runtime-agnostic-shared-data-contracts`,
   `platform-db-migrate-app` and `-e2e`, `platform-audit-app`, `tools-schema`.

## Project Structure

### Documentation (this feature)

```text
specs/011-agent-chat-app/
├── spec.md, plan.md, research.md (R1–R22), data-model.md, quickstart.md, tasks.md, critique.md, handoff.md
└── contracts/
    ├── schema-dsl.md      # schema helpers, metadata, generated artifacts, tools-schema bins
    ├── data-access.md     # platform-shared-postgres changes, request context, fin library operations, result shape
    ├── roles.md           # bootstrap, group and login roles, privilege matrix, row-level security policies
    ├── cli.md             # db-migrate (bootstrap, migrate, install, secrets-init) and audit (export) commands
    └── tool-changes.md    # Phase 2 tool changes (built) + tools-test-isolated createTestTenant
specs/012-agent-chat-mcp/  # spec 012 drafts: spec.md, contracts/ (answer-plan, a2ui-catalog, http-api, ollama-lib, federation-config)
```

### Source Code (repository root)

```text
libs/platform/shared/postgres/            # changed: withSettings, setSettings, run(query), migrate({ domain, identity, extensions }), bootstrapTenant
libs/platform/shared/iam-data/            # new: platform-shared-iam-data (scope:shared type:adapters runtime:node)
├── src/schema/{domain,users,apps,index}.ts # iam schema module (users and user_profiles in users.ts, apps), index.ts entry
├── src/context.ts                        # withDataContext: checks user and app, sets ctx.*, tags log lines
├── src/audit-iam.ts                      # auditIam: the iam trail reader
├── src/helpers/{describe-domain,value-schema,audit-domain,...}.ts # the schema helpers every domain uses
├── migrations/                           # generated + add-sql (seed users and apps); meta/; tables.json
└── erd.md                                # generated Mermaid ERD
libs/platform/shared/fin-data/            # new: platform-shared-fin-data (scope:shared type:adapters runtime:node)
├── src/schema/                           # fin schema module, one file per table (categories, expenses) + metadata
├── src/audit-fin.ts                      # auditFin: the fin trail reader
├── src/operations/{datasets,errors,expense-commands,filters,list,paging,record-commands,record-history,row-by-key,row-ref,summary}.ts
├── migrations/, erd.md
└── tests/functional/                     # isolation, history, operations, as service logins
libs/runtime-agnostic/shared/data-contracts/ # new: dataset-independent shapes (result envelope, column metadata, field constraints)
apps/platform/db-migrate/app/             # new: platform-db-migrate-app (CLI: bootstrap | migrate | install | secrets-init)
apps/platform/db-migrate/e2e/             # new: platform-db-migrate-e2e (build output against with-postgres)
apps/platform/audit/app/                  # new: platform-audit-app (CLI: export --expense | --user | --trace; composes each domain's trail reader)
tools/schema/                             # new: tools-schema (bin schema: sync, add-sql; drizzle-kit wrapper, change names, ERD writer)
tools/test/isolated/                      # changed: createTestTenant
apps/platform/chat/app/                   # changed: migrations/ and migrate command removed
apps/platform/chat/e2e/                   # changed: migrate check removed
apps/platform/db-migrate/app/compose.yaml, dev/, .local/secrets/ # new: local database, sample data, generated secrets (gitignored)
docs/adrs/records/*/0035…0057-*.md, docs/architecture/{agent-chat,audit-standard,micro-frontends,secrets}.md
```

**Structure Decision**: the schema helpers live in `platform-shared-iam-data`, the foundational domain every other
domain depends on (R20), rather than in a separate library; generators run unedited first (`create-library iam-data
--family platform --group shared --layer adapters`, same for `fin-data`; `create-platform-app db-migrate --e2e`;
`create-platform-app audit`; `create-tooling-project schema`), then each project is changed by hand.

## Design notes

- **Migration history in `sys`** (refines R20's "one history table per domain"): drizzle-kit's first migration for a
  domain runs `CREATE SCHEMA "fin"`, so a history table inside `fin` would have to exist before its own schema. The
  bootstrap creates schema `sys` (owned by the migrator); `migrate()` creates its one table, `sys.schema_migrations`,
  keyed by `(domain, version)`, inside the migration lock, and installs `REQUIRED_EXTENSIONS` (`pg_trgm`) into `sys`
  (ADR 0055, ADR 0057). Each domain still owns its migrations and its own history rows; one domain never sees the
  other's versions. Confirmed in the spike folder (2026-10-30): a domain's first generated migration starts with
`CREATE SCHEMA "fin";` (no `IF NOT EXISTS`), and every table, sequence, and foreign key is qualified with `"fin"`, so
with domain schemas no generated SQL names `public` at all.
- **Bootstrap location**: the bootstrap must be callable from the migration job and from tests, and tool projects
  cannot import libraries of other layers. `bootstrapTenant` is generic (database, group roles, logins, `CONNECT`
  grants, `sys`) in `platform-shared-postgres`; each domain exports a `DomainDescriptor` (`iamDomain`, `finDomain`)
  built by `describeDomain`, from which `groupsOf(orderDomains(...))` derives the group roles (#142); the job and
  `createTestTenant` pass them in.
- **Change triggers are `SECURITY DEFINER`**, owned by the migrator with `search_path = pg_catalog` and every name
  schema-qualified, so change records, with their trace, are written by the database on behalf of the change;
  application logins have no privilege on those tables, and `audit_reader` reads them. Inside such a function
  `current_user` is the migrator, so the triggers copy the actor from the triggering row (`created_*` on insert,
  `updated_*` on update, `deleted_*` on soft delete: `actor('created' | 'updated' | 'deleted')`) and record
  `session_user` as the database role. Identity columns are never insertable by callers (per-column `INSERT` grants),
  and a soft delete's `deleted_by_*` columns are filled by a plain `BEFORE UPDATE` trigger (critique R3-C1, R3-C2).
  `set_identity` (`BEFORE INSERT`) overwrites `created_*` and clears `updated_*` and `deleted_*` for every role, the
  owning migrator included (ADR 0056; critique R9-C2, R9-C3).
- **Soft-deleted rows**: PostgreSQL checks the new row of an `UPDATE` that reads columns against the select policy,
  so the writer's read policy cannot hide deleted rows without refusing every soft delete; the library filters them
  for the writer. The read-only login, which spec 012's model path uses, has `deleted_at IS NULL` in its read policy,
  so no read on that path can see them. The audit login sees everything (critique R3-C3).
- **Migration identity**: every migration run sets `ctx.user_id` (`SYSTEM_DB_MIGRATE_USER_ID`), `ctx.app_id`
  (`platform-db-migrate-app`), `ctx.app_version`, and a fresh `ctx.trace_id`, so seed rows, their change rows, and
  `sys.schema_migrations` rows all record the run (critique R3-C5).
- **Built migrations**: the job's build config maps each domain library's exported migrations folder to
  `migrations/<domain>` in its output through `tools-build`'s generic `{ from, to }` files entries; `main.js` reads
  only from beside itself (critique R3-C4).
- **Request context** (`withDataContext`, which also calls `platform-shared-logging`'s `withRequestContext` so log
  lines in the unit of work carry the same trace id) runs two queries: it checks `iam.users` and `iam.apps`, then
  `setSettings` sets `ctx.user_id`, `ctx.app_id`, `ctx.app_version`, `ctx.trace_id`, and optional `ctx.span_id` in one
  `SELECT set_config(...)` statement; `current_setting` without a default raises when one is missing, so defaults and
  policies fail closed.
- **System users** have fixed ids, seeded by the `iam` migrations: the local user (`LOCAL_USER_ID`) and the users
  whose `system_name` is `db-migrate` and `audit` (`SYSTEM_DB_MIGRATE_USER_ID`, `SYSTEM_AUDIT_USER_ID`); the migration
  job records its history rows with `SYSTEM_DB_MIGRATE_USER_ID`, the audit export runs as `SYSTEM_AUDIT_USER_ID`.
- **Secrets** (ADR 0043, FR-059): readers take each password from a file named by a `*_PASSWORD_FILE` setting
  (`createDatabase({ url, passwordFile })`), and URL settings never hold a password; the writer (the migration job's
  `secrets-init` locally, the installer later) puts random values in the store. The local store is a gitignored
  folder with the same layout a real store would mount. `createTestTenant` writes its login passwords to mode `0600`
  files in a temporary directory and returns `logins.<name> = { url, passwordFile }` (ADR 0057); the shared test
  container keeps its admin password in memory.
- **Metadata model** (owner, 2026-11-04; research R21, ADR 0048): rows are restricted, columns are not. The helpers
  deduce every column's role (dimension, measure, audit time, audit user, key, internal), type, operators, and value
  set; `meta` holds only `pii`, a measure unit, and an optional role override, never a label. References are shown,
  filtered, grouped, and sorted by the referenced table's value column (`categories.label`,
  `user_profiles.display_name`) through one join rule. `fin.categories` is a `lookup()` whose values are declared in
  the schema module and generated into the seed migration. Only domain record tables are datasets; rows are
  `{ ref, values }` with `ref` the base64url primary key.
- **Updates and auditable views** (owner, 2026-11-04): `updated_*` columns and change kind `updated` on every record
  table; `UPDATE` granted on dimension and measure columns; `updateExpense`; `recordHistory` and `changesSince` read
  change rows through an owner read policy for `fin_reader`.
- **Fuzzy matching** (owner, 2026-11-04; research R22, ADR 0049): `like` uses the selected `Matcher`
  (`libs/platform/shared/iam-data/src/helpers/matcher.ts`), today `pg_trgm` in schema `sys` with a trigram index per
  text dimension; the query puts the matcher's condition inline so the index is used.
- **Pre-live migrations** (owner, 2026-11-04): the `iam` and `fin` migrations are regenerated from scratch and the
  local tenant is reinstalled (T072); forward-only binds from go-live. Helper-object diffing and in-place schema
  upgrades are built (`tables.json` fingerprints, ADR 0055); lookup row diffing after go-live is tracked by #121.

## Phases (for /speckit-tasks)

Phases 1–2 (T001–T029) are built. The new phases:

3. **Foundations rework**: drizzle spike re-check (`CREATE SCHEMA`, migrate fit); dependencies and generators;
   `platform-shared-postgres` changes; `tools-schema`; `createTestTenant`; schema helpers; remove the chat app's
   migrations and `migrate`.
4. **US1 Install a tenant**: `iam` and `fin` schema modules and migrations; `platform-db-migrate-app` (bootstrap,
   migrate, install); local database and sample data; e2e from build output.
5. **Metadata model and US2 Isolation** (amended 2026-11-04): data contracts, schema helpers, the matcher,
   `tools-schema`, regenerated `iam` and `fin` migrations, local reinstall; then roles and privileges; row-level
   security; request context; `fin` list and summary operations; add, update, and soft-delete commands; auditable views.
6. **US3 Identity and history**: identity defaults, change triggers with each event's trace, fail-closed tests.
7. **US4 Audit export**: `platform-audit-app`.
8. **US5 Schema changes**: the check and the custom migration workflow, proven end to end.
9. **Polish**: READMEs with Mermaid (FR-036), ADRs 0035–0040, 0043, 0046, 0048–0050, 0055–0057, §5 verification, handoff to spec 012.

## Complexity Tracking

| Choice | Why | Simpler option rejected because |
|---|---|---|
| Domain libraries in group `shared` | Two apps in different scopes use them (scope rule, ADR 0026) | A new scope rule for domain libraries would change `tools-lint` for one case |
| One `sys.schema_migrations` keyed by domain | A domain's history table cannot live in the schema its first migration creates | A per-domain history table in `public` breaks "public stays empty" |
| New `runtime-agnostic-shared-data-contracts` | The `fin` library and the browser (spec 012) share the dataset-independent shapes (result, metadata, constraints), and a `scope:shared` library may not import `scope:chat`; value rules stay in each domain library | Keeping them in the chat contracts library breaks the scope rule |
| Separate `platform-audit-app` | The audit login reads everything; no other process should hold it | A command in the migration job would put the audit login beside the migrator login |
| `./schema` subpath export on `platform-shared-iam-data` (Principle I and Principle IV) | Keeps the schema-building helpers and Drizzle column builders out of the runtime entry point that services import for `withDataContext` and user ids | Moving the helpers to a fourth library would add a project for one internal boundary |
| `iam` schema grants name `fin_reader` and `fin_writer` (`users.ts`, `apps.ts`), a temporary departure from ADR 0037's dependency direction | Kept in Phase 9 so the `iam` migrations are not regenerated during documentation polish; tracked for spec 012, which, when `chat_app` is added, moves the `iam` lookup and context grants to an `iam`-owned `iam_reader` group role inherited by the service group roles (`GRANT iam_reader TO fin_reader, ...`) so each login stays in one group role (ADR 0038) | Adding `iam_reader` now would regenerate the `iam` migrations during documentation polish |
| `pg_trgm` extension in schema `sys` (added 2026-11-04) | Fuzzy `like` matching with an index, inside the database so paging, totals, cursors, and row-level security keep working (research R22) | Filtering in the app breaks paging; `fuzzystrmatch` has no index; PL/V8 and PL/Python are not on managed hosts and need a custom image or a superuser |
