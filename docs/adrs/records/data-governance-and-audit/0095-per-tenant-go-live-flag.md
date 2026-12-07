# 0095. Per-tenant go-live flag

- Status: Accepted; amended by [0098](0098-protect-live-tenant-databases.md) (each command's `uses` also decides which
  of two migration functions runs it; `DATABASE_URL` replaces `MIGRATOR_DATABASE_URL`); amended by
  [0100](../data-platform-and-schema/0100-pre-live-baseline-migrations.md) (the baseline is per domain, iam's four files; the squash's deploy stops
  at its migrate step until the owner recreates the demo)
- Date: 2026-12-01
- Source: issue "A per-tenant go-live flag replaces the go-live date" (#366), agreed by Claude and Gemini on 2026-11-30
  in `docs/issues/353-batch-1-chat-demo-polish/reviews/go-live-gate/` (turns 01-06) and approved by the owner; built
  as Unit 1 of "Batch E: schema and database" (#198), plan
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/04-claude.md` (private `capstone-governance-logs` archive), with the command
  registry folded in by the owner's approval; amends [0064](../cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md) item 6

## Terms

- **Tenant, go-live, go-live record, migration job, job command, command registry:** see the
  [glossary](../../../glossary.md); in short, a tenant is one customer's own database, its go-live record is the one row that
  says it went live, and the command registry is the migration job's one list of its commands.
- **Option registry, composition module, platform group, switch-only membership, append-only table:** see the
  [glossary](../../../glossary.md).
- **Superuser:** a PostgreSQL role that passes every permission check.
- **`SET ROLE`, `SET LOCAL ROLE`, singleton table, fail closed:** see the [glossary](../../../glossary.md); `SET LOCAL ROLE`
  acts as another role until the transaction ends, a singleton table holds one row at most, and failing closed means
  a check that cannot tell refuses.
- **`sys.refuse_change()`:** the shared trigger function that refuses any change to a `sys` table's rows
  (`createHistory`, `libs/platform/shared/postgres/src/migrate.ts`).
- **Request context, audit columns:** the `ctx.*` settings (user id, app id, app version, trace id) a transaction
  carries, and the `created_at` and `created_by_*` columns that take their defaults from them and from the acting
  database role.
- **`to_regclass`:** a PostgreSQL function that returns a table's id from its name, or null when there is no such
  table. **DDL:** statements that create or change tables, functions and other database objects.
- **SQLSTATE:** PostgreSQL's five-character error code, such as `42501` (not allowed) or `42P01` (no such table).
- **Baseline migration (squash), RDS snapshot (manual), point-in-time restore, roll forward, down migration,
  compensating change, expand/contract migration:** see the [glossary](../../../glossary.md) and the Rollback table below.
- **Lambda handler, `invoke-migrate`, deploy workflow:** the function AWS Lambda calls with each event; the owner's
  `tools-infra` command that runs one migration command on the deployed Lambda; `deploy.yml` (see the glossary).
- **RDS, Lambda, CloudFormation, Cognito (Amazon Cognito), trace ID:** see the [glossary](../../../glossary.md).
- **IAM administrator:** an AWS user or role with full rights in the account.
- **Dump:** a file holding one database's schema and rows, which a restore loads into another database.
- **Incident cutover:** moving the live service to a rebuilt resource by hand, as part of handling an incident.

## Context

Spec 010's migrations are forward only. Before the public demo, the pre-live migrations were regenerated freely and
the demo database rebuilt to match with the migration job's `recreate` (#254), which drops a tenant's database and
logins and installs it again. ADR 0064's #254 consequence made go-live a UTC date: from `GO_LIVE_DATE` (2026-12-01) the
job refused `recreate`, so a live tenant's data would never be destroyed.

The date passed at 2026-12-01 00:00 UTC while nothing was live, so the deployed job refused `recreate` on the demo
however it was invoked. The owner (2026-11-30): go-live is per tenant, a state rather than a date, and not set in
stone. A tenant goes live when the owner says so, and from then on our tooling must never drop it.

The job also picked each command's behavior with an `if` chain on its name and kept the command names in three closed
lists, one of them in `tools-infra` (`invoke-migrate`'s). That breaks AGENTS.md section 0.0
([ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md)), and adding `go-live` the same way would have written new code against
the rule.

## Decision

1. **Go-live is a record in the tenant's own database.** `sys.go_live` (`createGoLive`, beside `createHistory` in
   `libs/platform/shared/postgres/src/migrate.ts`) holds one row at most
   (`singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton)`): `trace_id` (32 lowercase hex characters, the
   history's check), `created_at` with an index on it, and the standard `created_by_*` audit columns from the request
   context. It is append-only for every role, its owner included: `sys.refuse_change()` triggers refuse `UPDATE` and
   `DELETE` per row and `TRUNCATE` per statement. The audit reader group (`audit_rdr_grp`) may `SELECT` it. No command
   removes or changes it.
2. **`migrate()` creates it, on its own check.** In `migrate()`'s first locked transaction, after the history check,
   `to_regclass('sys.go_live')` is null, so the table is created empty. A database migrated before the table existed
   (the demo's) gets it on its next `install` or `migrate`. `migrate.ts` stays the one owner of `sys` DDL.
3. **The job's `go-live` command writes it once.** `markTenantLive(database, identity)`
   (`libs/platform/shared/postgres/src/mark-tenant-live.ts`, exported) runs as the tenant's migrator, with the job's
   identity (its system user, app id, version and the run's trace id) as the request context, under the same rules as
   `migrate()`'s (`identitySettings(identity)`). It runs `INSERT ... ON CONFLICT (singleton) DO NOTHING RETURNING`, so
   the insert decides whether this run wrote the record; a repeat writes nothing and returns the first record with
   `already: true`. With no table it refuses: `sys.go_live does not exist: run install or migrate first`
   (`NO_GO_LIVE_TABLE`). The command reads the admin URL, the only one the Lambda holds, and derives the migrator's as
   `install` does; it prints `<tenant> marked live at <iso>` or `<tenant> already live since <iso>` and logs `live`
   with `already` and `since`.
4. **`dropTenant` refuses a live tenant**, so `recreate` does, and so would any other caller of the library. With no
   database there is nothing to check or drop, so an interrupted `recreate` resumes. Otherwise `refuseIfLive`
   (`libs/platform/shared/postgres/src/bootstrap.ts`) connects to the tenant database as the admin, and in one
   transaction runs `SET LOCAL ROLE` to the tenant's migrator login and reads the record (`readGoLive`):
   - The admin holds that login switch-only (`WITH INHERIT FALSE, SET TRUE`, granted again on every bootstrap), so the
     switch needs no migrator password, and `recreate` still repairs a tenant whose migrator password is out of step
     with its secret. Reading as the admin itself would fail: that grant gives it no read on `sys` (`42501`).
   - A record refuses: `dropping <tenant> is refused: it is live since <iso>, and a live tenant is never dropped`.
   - It fails closed: a missing table, a failed switch or any other read error refuses too, with the reason and its
     SQLSTATE code.
   - The connection closes before `DROP DATABASE ... WITH (FORCE)`, which would otherwise end it.
5. **The date guard goes:** `GO_LIVE_DATE`, `GO_LIVE_REFUSAL`, `beforeGoLive` and the job's test clock (`JobIo.now`).
   This amends ADR 0064 item 6: `recreate` stays the owner's `invoke-migrate` call, refused by the record, not by a
   date.
6. **The job's commands are a command registry** (ADR 0081). `JOB_COMMANDS`
   (`apps/platform/db-migrate/app/src/job-commands.ts`) is the job's option registry and the only list of its command
   names; the `Command` type is its keys. Each command is one module, `src/job-commands/<name>-command.ts`, exporting
   a `JobCommand` (`src/job-command.ts`) that declares the connection URL it reads (`uses`), its options as the usage
   line shows them (`usage`), and `prepare`, which checks the arguments after the name and returns the work or a fixed
   refusal. The usage line, the settings read (`readConfig(uses, env)`), the Lambda handler's event check and
   `runJob`'s dispatch all read the registry, and none of them names a command.
7. **`invoke-migrate` holds no list of the job's commands.** It checks only the name's form (lowercase letters, digits
   and hyphens, `^[a-z][a-z0-9-]*$`) and that a tenant is set; the Lambda's handler refuses a name the registry does
   not hold, before it reads a secret.
8. **Nothing turns go-live on by itself.** No deploy writes the record: `deploy.yml` runs only `install` and `seed`
   (`tools/infra/src/tests/deploy-workflow.unit.ts`). `go-live`, like `recreate` and `reset`, is the owner's
   `invoke-migrate` call.

## Scope

A guard against accidents: it stops our own tooling (`recreate`, or any caller of `dropTenant`) from dropping a live
tenant by mistake. It is not a security control. Whoever owns a tenant's database, or any superuser, can still drop it,
and nothing inside the database can stop that: PostgreSQL's row triggers fire only on `INSERT`, `UPDATE`, `DELETE` and
`TRUNCATE`, its event triggers do not fire for databases, and a database is dropped from a session in another one
(PostgreSQL 17 docs: sql-createtrigger, event-trigger-definition, sql-dropdatabase). Protection against a deliberate or
careless drop is "Protect live tenant databases from deliberate drops" (#367).

## Consequences

- The demo tenant gets an empty `sys.go_live` on the next deploy's `install`. Until the owner runs `go-live`,
  `recreate` works on the demo again; the date check had refused it since 2026-12-01 00:00 UTC.
- A tenant bootstrapped but never migrated cannot be recreated until `install` or `migrate` runs and creates the table:
  the missing table refuses. A tenant whose admin lacks the switch-only grant fails the switch (`42501`) and is
  refused; a bootstrap grants it again.
- Once marked, a tenant is never dropped by our tooling, and no command unmarks it. A schema change after go-live is a
  new migration. A tenant restored from a snapshot or a dump comes back with its record, so a restored live tenant is
  still live.
- The runbook order (tools-infra README, "Going live with the demo tenant"): once this deploys, the owner runs
  `recreate`, then `seed`, on the demo, a clean start. At go-live, after Batch E's last unit (the pre-live migrations
  squashed into one baseline migration): `recreate`, `seed`, a manual RDS snapshot as the first restore point, then
  `go-live`. An IAM administrator of the account can delete a manual snapshot; that protection is #367 too.
- A new job command is one module and one registry line; the usage line, the Lambda's check and the dispatch follow.
  Later units (#256, #367) each add a command that way.
- An unknown command given to `invoke-migrate` now costs one Lambda call, refused by the handler, instead of failing
  before AWS is called.
- `dropTenant` opens one more connection, to the tenant database, before every drop.
- 2026-12-02, #367: amended by [0098](0098-protect-live-tenant-databases.md). A command's `uses` now also decides which
  Lambda function runs it: `go-live`, `migrate`, `seed` and `reset` read `DATABASE_URL`, a base URL with no login that
  replaces `MIGRATOR_DATABASE_URL`, and run on the routine function; `recreate` and the other admin commands run only
  on the break-glass admin function, through `invoke-migrate --admin`. A new command still adds one module and one
  registry line, and its `uses` places it.
- 2026-12-02, #366: amended by [0100](../data-platform-and-schema/0100-pre-live-baseline-migrations.md). The squash is built: one baseline per
  domain, iam's in four files (the users before the lookups whose rows reference them). Batch E ships as one deploy,
  which stops at its migrate step on the demo's old history; the runbook's two steps above are one sequence after it.

## Rollback, recorded for the later design

Forward-only migrations are today's support (spec 010), not the end state. What each way back gives:

| Model | What comes back | Data written after the target point | Real-world use |
|---|---|---|---|
| Recreate (drop, install, seed) | The current schema, empty plus sample data | All gone, history included | Pre-production and test only |
| Snapshot or point-in-time restore | Schema and data exactly as at that second | Lost, unless exported first and replayed | Disaster recovery, run as an incident |
| Down migrations | The schema at an earlier version | A down that drops a column or table destroys what was written there since | Mostly development |
| Roll forward + expand/contract | Nothing moves back: code rolls back, a new migration fixes the schema | Kept | Usual production practice |
| Compensating changes | The business effect is undone by new rows | Kept, with the undo recorded | User-level undo in audited systems |

- RDS point-in-time restore rebuilds the whole instance (every tenant) as a new instance, outside CloudFormation, so
  moving the stack to it is an incident cutover. A per-tenant restore loads a dump into a new database and swaps
  names, keeping the old one aside; it never calls `recreate`. A restored live tenant comes back marked live.
- State outside PostgreSQL does not roll back with it: Cognito users, logs and traces, secrets rotated since.
- Stored chat documents (#365) roll back with their rows in a restore, but not under down migrations.
- Settled for go-live (#366): the pre-live migrations are squashed into one baseline before go-live, and a manual
  snapshot taken at go-live is the first restore point.

## Alternatives considered

- **Move the date:** go-live is per tenant and a state; a date passes whether or not a tenant is live (it refused
  `recreate` on the demo from 2026-12-01 while nothing was live), and every tenant would share it.
- **A status table (`sys.tenant_status`), or a unique index on `((true))`:** the table holds one fact, when the tenant
  went live, and a "status" name invites updates an append-only table refuses. A singleton primary key matches the
  history's explicit key, so `ON CONFLICT (singleton)` names it.
- **Also creating the table in the bootstrap (`prepareTenantDatabase`), so a crash between bootstrap and migrate
  leaves it there:** a second path to
  the same shape, run as the admin, which cannot create in `sys` without switching roles. `migrate()` creates it
  before any file runs, and `install` is the way out for a tenant only bootstrapped.
- **Reading the record with the migrator's own login and password:** a migrator password out of step with its secret
  is one reason to run `recreate`, and the read would then refuse the repair.
- **The guard in the job instead of in `dropTenant`:** any other caller of the library would be unguarded.
- **`createGoLive` in `mark-tenant-live.ts`** (the approved plan's first place): `mark-tenant-live.ts` needs
  `AUDIT_READER` and `identitySettings` from `migrate.ts`, so the two files would import each other, which lint
  refuses; it sits beside `createHistory` instead
  (D1 in the exchange (`docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/05-claude.md`, private `capstone-governance-logs` archive)).
- **`go-live` as a seventh branch, with the registry as a Backlog issue:** new code against AGENTS.md section 0.0, and
  every later command would repeat five edits in four files across two projects; the owner chose to fold the
  registry in.
- **`invoke-migrate` keeping its own list:** a tool never depends on an app, so it cannot import the registry, and a
  restated list has no compile-time tie to it: a command missing from it is refused before AWS is called.
