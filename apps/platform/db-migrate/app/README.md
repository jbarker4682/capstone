# platform-db-migrate-app

The migration job: a Node command-line app, with no server, that creates a tenant's database and logins, applies
every domain's migrations to it, seeds or resets the demo data, and marks a tenant live. It reads every password
through the secret source, never from a file.

- **Build output:** the build bundles its dependencies and copies each domain's `migrations/` folder beside `main.js`,
  so the build output runs on its own, with nothing installed.
- **Identity:** every row the job writes records the job's system user, its app id (`platform-db-migrate-app`), its
  version, and the run's trace id.
- **Decisions:** [ADR 0040](../../../../docs/adrs/records/data-platform-and-schema/0040-migration-job.md),
  [ADR 0036](../../../../docs/adrs/records/data-platform-and-schema/0036-database-per-tenant.md),
  [ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) (secrets off the
  file system, superseding
  [ADR 0043](../../../../docs/adrs/records/security-and-auth/0043-secrets-injected-as-files.md) for files),
  [ADR 0095](../../../../docs/adrs/records/data-governance-and-audit/0095-per-tenant-go-live-flag.md) (the go-live
  record and the command registry),
  [ADR 0098](../../../../docs/adrs/records/data-governance-and-audit/0098-protect-live-tenant-databases.md) (the
  routine and break-glass functions).
- **Secrets layout:** [docs/architecture/secrets.md](../../../../docs/architecture/secrets.md).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/cf577deb-168a-4c44-8219-fb4b93eceb89)

```mermaid
flowchart LR
  main["main.ts<br/>argv, env, the build folder"] --> runJob["runJob<br/>(job.ts)"]
  routineLambda["routineHandler, the routine function capstone-demo-db-migrate<br/>(lambda-handler.ts)"] -->|"the event's command and tenant"| runJob
  adminLambda["adminHandler, the break-glass function capstone-demo-db-admin<br/>(lambda-handler.ts)"] -->|"the event's command and tenant"| runJob
  routineLambda -->|"only commandsUsing('databaseUrl'):<br/>migrate, seed, reset, go-live"| registry
  adminLambda -->|"only commandsUsing('adminUrl'):<br/>bootstrap, install, recreate, drop-undeclared-groups"| registry
  runJob --> parse["parseJobArgs<br/>(args.ts)"]
  parse -->|"the usage line, the command's prepare"| registry["JOB_COMMANDS, the command registry<br/>(job-commands.ts): one JobCommand per name,<br/>each in job-commands/*-command.ts"]
  runJob -->|"the URL the command uses:<br/>ADMIN_DATABASE_URL or DATABASE_URL"| config["readConfig<br/>(config.ts)"]
  runJob --> tracing["startTracing (platform-shared-telemetry),<br/>root span via inSpan (platform-shared-tracing)"]
  tracing --> run["the prepared command's run<br/>(CommandRun, job-command.ts)"]
  run -->|"seed, reset --persona login"| seed["runSeed / runReset, one transaction per persona<br/>(seed.ts)"]
  personas["PERSONAS: login, user id, sample set, reset by default<br/>(personas.ts)"] --> seed
  personas -->|"--persona logins, checked by reset's prepare"| registry
  seed -->|"addExpense, softDeleteExpense<br/>as fin_wrtr_lgn, in the persona's context"| finData["platform-shared-fin-data"]
  finData --> db
  run -->|"each password, when a command needs it"| secretsInit["jobSecrets, LOGIN_PASSWORD_SECRETS<br/>through the secret source<br/>(login-secrets.ts)"]
  run -->|"recreate, first"| runDrop["runDrop<br/>(commands.ts)"]
  runDrop --> dropTenant["dropTenant<br/>(platform-shared-postgres)"]
  dropTenant -->|"refused if sys.go_live has a record,<br/>else the database and its CONNECT logins"| db
  run -->|"go-live, as the migrator"| markLive["markTenantLive<br/>(platform-shared-postgres)"]
  markLive -->|"one go-live record, once"| db
  run -->|"drop-undeclared-groups, as the admin"| dropGroups["dropUndeclaredGroups<br/>(job-commands/drop-undeclared-groups-command.ts)"]
  groups -->|"the declared groups"| dropGroups
  dropGroups --> dropRoles["dropUndeclaredGroupRoles<br/>(platform-shared-postgres)"]
  dropRoles -->|"the plain NOLOGIN roles the admin manages<br/>that nothing declares, all or none"| db
  run -->|"bootstrap, install, recreate"| runBootstrap["runBootstrap<br/>(commands.ts)"]
  run -->|"migrate, install, recreate"| runMigrate["runMigrate<br/>(commands.ts)"]
  registered["REGISTERED_DOMAINS<br/>orderDomains([iamDomain, finDomain, chatDomain])<br/>(commands.ts)"]
  registered --> groups["TENANT_GROUPS = groupsOf(...)<br/>TENANT_ORCHESTRATIONS = orchestrationsOf(..., [[chat, fin]])<br/>TENANT_LOGINS = db_mgrtr + each group's base + each orchestrator's"]
  registered --> domains["DOMAINS: iam, then fin and chat"]
  registered -->|"copies each domain's migrations"| buildConfig["build config<br/>(build.config.ts)"]
  groups --> secretsInit
  groups --> runBootstrap
  domains --> runMigrate
  runBootstrap --> bootstrapTenant["bootstrapTenant<br/>(platform-shared-postgres)"]
  runMigrate -->|"one call per domain"| migrate["migrate()<br/>(platform-shared-postgres)"]
  bootstrapTenant --> db[("tenant database")]
  migrate --> db
```

---

## On AWS Lambda

The build has two entries (`build.config.ts` `entries`): `main.js`, the command line, and `lambda-handler.js`, which
exports the two Lambda handlers (spec 013 contract AWS 1.1 and 3.2). Loading `lambda-handler.js` never runs the
command line.

The stack (`tools/infra/src/demo-stack.ts`) runs the same build as two functions, and each command's `uses` decides
which one runs it (`commandsUsing(uses)`, see "Command registry" below;
[ADR 0098](../../../../docs/adrs/records/data-governance-and-audit/0098-protect-live-tenant-databases.md)):

| Function | Handler | Commands | URL setting | Secrets (`*_SECRET` settings) |
|---|---|---|---|---|
| `capstone-demo-db-migrate`, the routine function | `lambda-handler.routineHandler` | `migrate`, `seed`, `reset`, `go-live` | `DATABASE_URL`: the demo tenant's database, with no login | `MIGRATE_ROUTINE_SECRETS`: the migrator's and the fin writer's passwords only |
| `capstone-demo-db-admin`, the break-glass function | `lambda-handler.adminHandler` | `bootstrap`, `install`, `recreate`, `drop-undeclared-groups` | `ADMIN_DATABASE_URL`: the admin login `postgres` on the `postgres` database | `MIGRATE_ADMIN_SECRETS`: the admin password and the six tenant login passwords, since its commands set every login's password |

Each handler takes `{ "command": "<command>", "tenant": "<name>" }` and, before reading a secret, refuses a command
that is not in the command registry or that reads the other function's URL (`command must be one of` and its own
commands), and a tenant that is not a tenant name.

It then runs the same `runJob` with the Lambda's environment plus `TENANT` from the event; the job reads its
passwords through the secret source its settings name (`SECRET_SOURCE`, AWS Secrets Manager on AWS), as it does
locally.

It returns `{ status: 'ok', command, tenant, traceId, output }` (`output` is the job's stdout lines); a failed run
throws with the job's own last error line, which never holds a password. `runJob` returns `{ exitCode, traceId? }`
for both callers.

Both functions set `SECRET_SOURCE=aws-secrets-manager`; the secrets are the admin password
`capstone/demo/postgres/admin` and the tenant login passwords `capstone/demo/postgres/demo_<login>`.

Each function's role may read exactly its own secrets (`secretsmanager:GetSecretValue`), so only the break-glass
function can read the admin password; the secrets are listed in tools-infra's
[Secrets in AWS Secrets Manager](../../../../tools/infra/README.md#secrets-in-aws-secrets-manager). Both functions
share the migration security group and subnets.

The nightly reset and the deploy (`migrate`, then `seed`) call only the routine function; the owner calls the
break-glass function by hand, with `tools-infra`'s `invoke-migrate --admin`. A release that declares a new group role
or login, or a new tenant, fails at deploy's `migrate` until the owner runs
`invoke-migrate --admin --command install --tenant <tenant>` and reruns the job.

After 14 days with no call, Lambda may set the break-glass function inactive, and its next call fails; the owner runs
it again a few minutes later. The demo runs both functions, deployed by `deploy.yml`; before ADR 0098 it ran one
function, which read the admin password for every command.

---

## Commands

Run from the build output: `node dist/apps/platform/db-migrate/app/main.js <command>`.

| Command | Does | Prints (stdout) |
|---|---|---|
| `bootstrap` | `bootstrapTenant` as the admin: the group roles, each orchestrator's group and switch-only memberships (`TENANT_ORCHESTRATIONS`), the tenant database, one login `<tenant>_<base>_lgn` per entry of `TENANT_LOGINS` (each service login with its group as login default role; the migrator and the orchestrators without one), and the `sys` schema. Each step is skipped when already done. | `created` or `exists` |
| `migrate` | Connects as the tenant's migrator, its URL from `DATABASE_URL` (`migratorUrl` puts in the tenant's database and the login `<tenant>_db_mgrtr_lgn`, so the `TENANT` given picks both), and runs `migrate()` once per domain, in `DOMAINS` order, from `migrations/<domain>` beside `main.js`, with the extensions the domains need (`REQUIRED_EXTENSIONS`). | each file applied as `<domain>/<file>`, or `nothing to apply` |
| `install` | `bootstrap`, then `migrate`. The migrator URL comes from the admin URL (`migratorUrl`): same host, port, and query, the tenant's database, the login `<tenant>_db_mgrtr_lgn`, no password. | both outputs |
| `seed` | As `<tenant>_fin_wrtr_lgn`, for each persona with a sample set (see "Personas and sample sets" below), in one transaction each, in that persona's request context: adds the persona's sample expenses within the last 90 days through `platform-shared-fin-data`, only when the persona has no live sample rows. A partial set stays partial (only `reset --persona` brings it back whole); rows a persona added themselves do not count. Every row and change row carries the run's trace id. | one line per persona: `<login>: seeded <n>` or `<login>: already seeded (<n> live sample rows)` |
| `reset [--persona <login>]` | For the persona given, else every persona reset by default (`avery.collins` and `jordan.patel`), in one transaction each: soft-deletes every live expense the persona owns, sample or not (all pages), then adds the persona's sample set again (none for `riley.morgan`). `local.developer` is reset only with `--persona local.developer`. Nothing is removed. | one line per persona: `<login>: reset <n> (soft-deleted <m>)` |
| `recreate` | `dropTenant` as the admin: refuses a tenant marked live (its go-live record, read as the tenant's migrator through the admin's switch-only membership, so no migrator password is needed; it fails closed, so a missing record table, as on a tenant only bootstrapped (run `install` first), or any read error refuses too; ADR 0095). Otherwise it drops the tenant's database and every login granted CONNECT on it, whatever its name (so logins of an earlier naming scheme go too), and logs `dropped` with the tenant and the logins; then `install`. Group roles stay. The tenant's data is lost; the passwords in the secret source stay. On AWS it is the owner's `invoke-migrate --admin` call, on the break-glass function, never the deploy workflow's (ADR 0064 item 6, #254, ADR 0098). | `dropped database <tenant> and <n> logins: <logins>` or `no database <tenant> to drop`, then `install`'s output |
| `go-live` | Marks the tenant live, once (ADR 0095): `markTenantLive` as the tenant's migrator (its URL from `DATABASE_URL`, as `migrate` finds it) writes the go-live record, `sys.go_live`, with the job's identity and the run's trace id, and logs `live` with `already` and `since`. A repeat writes nothing and reports the first record. From then on `recreate` is refused for the tenant, and no command undoes it. Refused when the record table is missing (run `install` or `migrate` first). On AWS it is the owner's `invoke-migrate` call, on the routine function, never the deploy workflow's. | `<tenant> marked live at <iso>` or `<tenant> already live since <iso>` |
| `drop-undeclared-groups` | `dropUndeclaredGroupRoles` as the admin, with every registered domain's groups (`TENANT_GROUPS`) and every orchestrator's group (`TENANT_ORCHESTRATIONS`) as the declared ones: drops the undeclared group roles, the plain `NOLOGIN` roles the admin manages that nothing declares, such as the names from before ADR 0070's `_grp` rename, and logs `dropped_groups` with the `roles`. All or none, in name order: refused while any of them has a member or is a member, and PostgreSQL refuses one that still holds a right in any database. Server-wide: `TENANT` is required, as for every command, but not used. With a superuser admin, as on a local run, it finds none. On AWS it is the owner's `invoke-migrate --admin` call, on the break-glass function, never the deploy workflow's (#256). | `dropped <n> undeclared group roles: <roles>` or `no undeclared group roles to drop` |

Any other argument list is refused with the usage line on stderr and exit code 1:
`usage: node main.js <bootstrap | migrate | install | seed | reset [--persona <login>] | recreate | go-live | drop-undeclared-groups>`.

Only `reset` takes an option, `--persona <login>`, and a login not in the persona registry is refused with
`reset --persona must be one of local.developer, avery.collins, jordan.patel, riley.morgan` and the usage line. No
refusal repeats the value given, since an extra argument may be a secret pasted in the wrong place.

The usage line comes from the command registry (each command's `usage`) and the login list from `PERSONAS`. The
Lambda event takes no persona, so a Lambda `reset` resets the default personas.

Domains and logins come from the domain descriptors, not from lists in this app:

- `REGISTERED_DOMAINS` is `orderDomains([iamDomain, finDomain, chatDomain])`, so every domain comes after the
  domains in its `dependsOn`; `DOMAINS` is their names in that order (today `iam`, `fin`, `chat`: `fin` and `chat`
  each depend on `iam` only).
- `TENANT_GROUPS` is `groupsOf(...)` over the same descriptors: every group role the domains' tables grant to (today
  `audit_rdr_grp`, `chat_wrtr_grp`, `fin_rdr_grp`, `fin_wrtr_grp`).
- `TENANT_ORCHESTRATIONS` is `orchestrationsOf(...)` over the same descriptors for each set in
  `ORCHESTRATED_DOMAIN_SETS` (today chat and fin): the orchestrator `chat_fin_orc_grp`, whose members are those
  domains' writer groups (`chat_wrtr_grp`, `fin_wrtr_grp`), for the unit of work (ADR 0070).
- `TENANT_LOGINS` is the login bases: the migrator's, `db_mgrtr`, then each group's (`fin_wrtr` for `fin_wrtr_grp`),
  then each orchestrator's (`chat_fin_orc`).
- A new domain is added in one place, the list in `REGISTERED_DOMAINS` (`src/commands.ts`). `build.config.ts` reads
  the same list to copy each domain's migrations into the build, and the functional tests install exactly that list.

Each run:

- is one trace: its root span `db-migrate.<command>` gives the run's trace id (32 lowercase hex characters), which
  every log line (`traceId`, `spanId`, `requestId`), row and change row carries, and each SQL statement is a child
  span. With `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `AWS_REGION` set, the spans go to X-Ray before the run exits
  (`platform-shared-telemetry`); a failed run marks the root span failed;
- reads its version from the `package.json` beside `main.js`, which `tools-build` writes from this app's own;
- writes command output to stdout and log lines (`platform-shared-logging`) to stderr;
- exits 0 on success and 1 on failure. A failure logs `failed` with the error message and, for a database error,
  its SQLSTATE `code`. No message holds a password or a connection URL's value.

### Command registry

The commands are one registry, `JOB_COMMANDS` (`src/job-commands.ts`): the job's composition module and the only list
of the command names ([ADR 0095](../../../../docs/adrs/records/data-governance-and-audit/0095-per-tenant-go-live-flag.md),
[ADR 0081](../../../../docs/adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md)). Each command is one module,
`src/job-commands/<name>-command.ts`, exporting a `JobCommand` (`src/job-command.ts`):

- `uses`: the connection URL it reads, `adminUrl` (`ADMIN_DATABASE_URL`) for `bootstrap`, `install`, `recreate` and
  `drop-undeclared-groups`, and `databaseUrl` (`DATABASE_URL`) for `migrate`, `seed`, `reset` and `go-live`. It also
  places the command on a Lambda function: `commandsUsing(uses)` lists each function's commands, the admin URL's on
  the break-glass function and the rest on the routine one (see "On AWS Lambda" above, ADR 0098);
- `usage`: its options as the usage line shows them (only `reset` has one);
- `prepare`: checks the arguments after the name and returns the work, which gets a `CommandRun` (the settings, the
  secrets, the trace id, the logger, the build folder and `print`), or a fixed refusal.

`install` runs `bootstrap`'s work, then `migrate`'s; `recreate` runs the drop, then `install`'s. The usage line
(`src/args.ts`), the settings read (`readConfig(uses, env)`, `src/config.ts`), the Lambda handlers' event check
(`isCommand`, `commandsUsing`) and `runJob`'s dispatch (`src/job.ts`) all read the registry, and none of them names a
command.

`tools-infra`'s `invoke-migrate` checks only a name's form and leaves the rest to the function's handler; `--admin`
picks the break-glass function. A new command is one module and one registry line.

### Personas and sample sets

`PERSONAS` (`src/personas.ts`, spec 014 T007) is the one list of personas in code, keyed by login, each with its
iam user id, its sample set and whether `reset` without `--persona` resets it. The persona login type, the
`--persona` refusal and the usage line are derived from it. `install.test.ts` checks that each entry has a live
profile with that login and user id, so this list and iam's persona migration cannot drift.

| Login | Sample rows | Descriptions | Amounts | Reset by default |
|---|---|---|---|---|
| `local.developer` | 60 | Groceries, Bus pass, Rent share, Electricity bill, Cinema tickets, Pharmacy, Gift (the rows seeded before spec 014) | 1.00 to 199.99 | no |
| `avery.collins` | 40 | Client dinner, Flight to Chicago, Hotel stay, Mobile phone plan, Client theater tickets, Executive health check, Charity gala table | 25.00 to 1,499.99 | yes |
| `jordan.patel` | 50 | Team lunch, Courier delivery, Office rent share, Software subscription, Team bowling night, First aid kit, Office supplies | 5.00 to 399.99 | yes |
| `riley.morgan` | none | none | none | no |

Each set's descriptions are filed under the seven `fin.categories` labels, one each. Sample rows carry the sample
marker (`created_by_app_version` `0.0.0-sample`), which is how `seed` counts a persona's live sample rows.

---

## Settings

Each command reads only the URL it uses. Every missing or invalid setting is reported at once, before anything runs.
The settings are read with the shared settings reader (`runtime-agnostic-shared-config`).

| Variable | Commands | Rule |
|---|---|---|
| `TENANT` | all | Required. Lowercase, `^[a-z][a-z0-9]{1,4}$`, not `pg` |
| `ADMIN_DATABASE_URL` | `bootstrap`, `install`, `recreate`, `drop-undeclared-groups` | Required. A `postgres://` or `postgresql://` URL with a host and a database, and no password. Its query (e.g. `sslmode`) carries over to every login's URL |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `AWS_REGION` | all | Optional; see `platform-shared-telemetry`. An endpoint without a region stops the run before anything runs |
| `DATABASE_URL` | `migrate`, `seed`, `reset`, `go-live` | Required. Same rule. A base URL with no login: each command keeps its host, port and query and puts in the tenant's database and its own login, `<tenant>_db_mgrtr_lgn` for `migrate` and `go-live`, `<tenant>_fin_wrtr_lgn` for `seed` and `reset`. Replaces `MIGRATOR_DATABASE_URL` (ADR 0098) |
| `LOG_LEVEL` | all | `debug`, `info`, `warn`, or `error`; default `info` |
| `SECRET_SOURCE` | all | `env` or `aws-secrets-manager`: where the passwords are read ([platform-shared-secrets](../../../../libs/platform/shared/secrets/README.md)); default `env` |

A URL's value never appears in an error message.

No password is a setting's value or a file ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
Each one is named by a secret-name setting, read through the secret source when a command needs it. Every name has a
default, the name the local Bitwarden project holds, so a local run sets none of them.

The table is `LOGIN_PASSWORD_SECRETS` in `src/login-secrets.ts`; a unit test checks its keys are exactly the tenant's
logins (`TENANT_LOGINS`), so a new login cannot go without a secret.

| Variable | Default | Login | Read by |
|---|---|---|---|
| `ADMIN_PASSWORD_SECRET` | `POSTGRES_ADMIN_PASSWORD` | the server's admin login (the one in `ADMIN_DATABASE_URL`) | `bootstrap`, `install`, `recreate`, `drop-undeclared-groups` |
| `DB_MIGRATOR_PASSWORD_SECRET` | `LOCAL_DB_MIGRATOR_PASSWORD` | `<tenant>_db_mgrtr_lgn` | `bootstrap`, `install`, `recreate` (to create it); `migrate`, `go-live` (to connect) |
| `AUDIT_READER_PASSWORD_SECRET` | `LOCAL_AUDIT_READER_PASSWORD` | `<tenant>_audit_rdr_lgn` | `bootstrap`, `install`, `recreate` (to create it) |
| `CHAT_WRITER_PASSWORD_SECRET` | `LOCAL_CHAT_WRITER_PASSWORD` | `<tenant>_chat_wrtr_lgn` | `bootstrap`, `install`, `recreate` (to create it) |
| `FIN_READER_PASSWORD_SECRET` | `LOCAL_FIN_READER_PASSWORD` | `<tenant>_fin_rdr_lgn` | `bootstrap`, `install`, `recreate` (to create it) |
| `FIN_WRITER_PASSWORD_SECRET` | `LOCAL_FIN_WRITER_PASSWORD` | `<tenant>_fin_wrtr_lgn` | `bootstrap`, `install`, `recreate` (to create it); `seed`, `reset` (to connect) |
| `CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET` | `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD` | `<tenant>_chat_fin_orc_lgn` | `bootstrap`, `install`, `recreate` (to create it) |

A secret the source does not hold stops the run with the secret's name, never a value.

---

## Local database

Needs Docker Desktop running, `pnpm install` done, and the local Bitwarden project (`capstone-local`) holding
`POSTGRES_ADMIN_PASSWORD` and every `LOCAL_*_PASSWORD` the table above names. The developer runs each `db-*` target
under `bws run` with that project's token, `CAPSTONE_LOCAL_BWS_TOKEN`, so the passwords reach the job and Compose as
environment variables; agents never run these targets. For example:

```bash
BWS_ACCESS_TOKEN=$CAPSTONE_LOCAL_BWS_TOKEN bws run -- pnpm nx run platform-db-migrate-app:db-quickstart
```

Each line below runs the same way:

```bash
pnpm nx run platform-db-migrate-app:db-up        # build; start PostgreSQL with the admin password from the environment
pnpm nx run platform-db-migrate-app:db-install   # build; install tenant local
pnpm nx run platform-db-migrate-app:db-install   # again: prints exists and nothing to apply
pnpm nx run platform-db-migrate-app:db-seed      # build; adds each persona's sample set, once
pnpm nx run platform-db-migrate-app:db-reset     # build; resets avery.collins and jordan.patel: soft-deletes, then adds their sets again
pnpm nx run platform-db-migrate-app:db-reset -- --persona local.developer   # build; resets one persona only
pnpm nx run platform-db-migrate-app:db-down      # stops PostgreSQL; the data volume stays
pnpm nx run platform-db-migrate-app:db-quickstart  # build; up, install, seed: a ready local tenant, safe to run again
pnpm nx run platform-db-migrate-app:db-recreate    # build; removes the data volume, then quickstart: a fresh local tenant
```

`db-recreate` loses the local tenant's data (the passwords in Bitwarden stay). Use it before go-live, when the
migrations were regenerated, so the applied ones no longer match: `db-install` then stops with
`<file> changed after it was applied`.

- `db-up` starts `postgres:17.11-alpine` with Compose (`compose.yaml`, project `capstone-db`). Compose passes
  `POSTGRES_ADMIN_PASSWORD` from the environment to the image's `POSTGRES_PASSWORD`, and refuses to start without
  it; nothing is written to a file, and `compose.yaml` holds no password.
- PostgreSQL sets the admin password only when the data volume is first made. With a volume from before #272 (when
  the password came from a file), the Bitwarden value must match the volume's password, or run `db-recreate` once
  (before go-live), which makes a new volume with the Bitwarden value.
- Compose publishes the server on port 5432, or on `CAPSTONE_DB_PORT` when it is set; `db-install` connects to the
  same port.
- `dev/db.sh` sets `TENANT=local` and both URLs, neither with a password: `db-install` runs `install` with
  `ADMIN_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres`, and `db-seed` and `db-reset` read
  `DATABASE_URL=postgres://127.0.0.1:5432/local`, a base URL with no login (ADR 0098). The passwords come from the
  environment under their default secret names.
- `db-seed` and `db-reset` run the job's `seed` and `reset` as `local_fin_wrtr_lgn`, for each persona in turn.
  `db-seed` adds nothing for a persona that already has live sample rows, so it never duplicates them. `db-reset`
  passes what follows `--` to the job (`dev/db.sh`), so `db-reset -- --persona <login>` resets that persona only;
  without it, `local.developer`'s rows are left as they are.

The local passwords live only in the Bitwarden project (look them up yourself; never paste a value into a command,
a commit, or a chat):

- `POSTGRES_ADMIN_PASSWORD`: the server's admin login, `postgres`
- `LOCAL_DB_MIGRATOR_PASSWORD`, `LOCAL_AUDIT_READER_PASSWORD`, `LOCAL_CHAT_WRITER_PASSWORD`,
  `LOCAL_FIN_READER_PASSWORD`, `LOCAL_FIN_WRITER_PASSWORD`, `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD`: the logins
  `local_db_mgrtr_lgn`, `local_audit_rdr_lgn`, `local_chat_wrtr_lgn`, `local_fin_rdr_lgn`, `local_fin_wrtr_lgn`,
  `local_chat_fin_orc_lgn`

To look at the tenant database as the admin, connect to `postgres://postgres@127.0.0.1:5432/local` (for example with
`psql` on the host) and enter the `POSTGRES_ADMIN_PASSWORD` value when asked. To export the local audit trail,
see `platform-audit-app`'s README.

---

## How to run and test

```bash
pnpm nx run platform-db-migrate-app:build                  # dist/apps/platform/db-migrate/app: main.js, package.json, migrations/<domain>
pnpm nx run platform-db-migrate-app:lint
pnpm nx run platform-db-migrate-app:typecheck
pnpm nx run platform-db-migrate-app:typecheck-unit
pnpm nx run platform-db-migrate-app:unit                   # arguments, settings, secret names, URLs and ids
pnpm nx run platform-db-migrate-app:typecheck-functional
pnpm nx run platform-db-migrate-app:functional             # needs Docker Desktop running
pnpm nx run platform-db-migrate-e2e:e2e                    # the build output, against a throwaway server
```

- Unit tests (`src/tests/`, and `src/job-commands/tests/` for one command's own logic): `args` (each command,
  `reset --persona` with each login, and the refusals, none echoing the value), `job-commands` (the registry lists
  each command once, refuses names it does not hold, and only the commands that connect as the admin read the admin
  URL, the rest the base URL), `go-live-command` (its two lines), `drop-undeclared-groups-command` (its two lines),
  `commands`, `config`, `lambda-handler` (each function's handler runs every command that reads its URL, and refuses
  the other's, naming only its own, before the job runs; ADR 0098), `login-secrets` (the table's keys are
  exactly the tenant's logins, and each role with access in `fin` has a secret for the login it reads through),
  `personas` (logins match iam's `LOGIN_RULE`, distinct iam user ids, every category a `fin.categories` label, no
  description in two sets), and `seed` (each persona's sample rows and the three messages).
- Functional tests (`tests/functional/`) run against a real PostgreSQL through `tools-test-isolated`:
  `install.test.ts` (schemas, roles and logins, seed rows including the `iam.roles` and `iam.titles` rows and the six
  users, a live profile for each persona, every role row person-assignable or held only by system users (derived
  from every installed domain's `access`, [ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)),
  identity and trace on every row, a second run, two runs at once, tenants kept apart), `job-logging.test.ts` (a
  failed run logs neither password nor URL, and every line carries the trace id), `schema-change.test.ts` (a
  generated change applies to an installed tenant), `schema-rules.test.ts`, and `seed.test.ts` (with the routine
  function's settings; per persona: seed leaves a persona's own rows, seed twice, a partial set left partial, reset of
  the default personas across pages, `reset --persona` for one persona and for one with no samples, an unknown login
  refused with nothing changed, a second reset keeping every earlier row, and the trace id on every row, change row
  and log line). `install.test.ts` also installs as an RDS-like admin that is not a superuser
  (`createRdsLikeAdmin` from `tools-test-isolated`), and as that admin runs `drop-undeclared-groups` (two roles the
  admin created dropped, printed and logged, a repeat dropping none, the tenant still whole, #256), then, with the
  routine function's settings (a base URL, no admin URL or admin password, ADR 0098), `migrate` and `go-live` (a
  repeat reporting the first record), then `recreate`, which is refused and leaves the tenant installed (ADR 0095).
  `install.test.ts` also covers the orchestrator, the chat and fin orchestrator login (`<tenant>_chat_fin_orc_lgn`)
  every install provisions: it starts as itself, may switch to each member writer group (`chat_wrtr_grp`,
  `fin_wrtr_grp`) and holds none of their rights (ADR 0070).
- The e2e project (`apps/platform/db-migrate/e2e`) copies the build output outside the repository, then runs
  `install` and a second `migrate`, the second on `DATABASE_URL`, against a server that `with-postgres` starts for
  the run, with the admin password and generated login passwords in environment variables.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: "How it fits together" above, the diagram for every entry below, and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:** [ADR 0057](../../../../docs/adrs/records/data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md)
  (secrets layout) ·
  [ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) (secrets through
  the secret source, never files) ·
  [ADR 0062](../../../../docs/adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) (on AWS) ·
  [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) (why its
  spans are not exported on AWS) ·
  [ADR 0095](../../../../docs/adrs/records/data-governance-and-audit/0095-per-tenant-go-live-flag.md) (the go-live
  record and the command registry) ·
  [ADR 0098](../../../../docs/adrs/records/data-governance-and-audit/0098-protect-live-tenant-databases.md) (the
  routine and break-glass functions)

### Implemented

- **[Migration job with run history](../../../../docs/competencies.md#migration-job-with-run-history):**
  - the job and its commands (see [Commands](#commands)).
  - the job's commands in one command registry, one module per command, with no branch on a command's name and no
    other list of the names, here or in `tools-infra` (#366, ADR 0095, ADR 0081). Diagram: "How it fits together"
    above (`JOB_COMMANDS`).
- **[Repeatable demo seed and reset, soft-deleting only](../../../../docs/competencies.md#repeatable-demo-seed-and-reset-soft-deleting-only):**
  `seed` and `reset`, per persona, from the `PERSONAS` registry, with `reset --persona <login>` (spec 014, #271).
  Diagram: "How it fits together" above (`PERSONAS`, `runSeed / runReset`).
- **[Scheduled demo data reset](../../../../docs/competencies.md#scheduled-demo-data-reset):** the `reset` the nightly
  schedule runs on the routine function, which resets the default personas (the Lambda event takes no persona); the
  schedule is `tools-infra`'s. Diagram: "How it fits together" above (`routineHandler`, `runSeed / runReset`).
- **[Login as a predefined demo user (Amazon Cognito)](../../../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito):**
  the persona rows and role rows checked after install: each persona has a live profile, and every role row is
  person-assignable or held only by system users, derived from every installed domain's role access (spec 014, #271,
  ADR 0090). Diagram: `platform-shared-iam-data`'s
  [Roles, titles and personas](../../../../libs/platform/shared/iam-data/README.md#roles-titles-and-personas).
- **[Tenant bootstrap and install without a superuser; TLS from the URL](../../../../docs/competencies.md#tenant-bootstrap-and-install-without-a-superuser-tls-from-the-url):**
  - install as a non-superuser admin (the RDS master user). `recreate` (#254) drops a tenant's database and logins as
    the same admin, then installs it again, and is refused for a live tenant (ADR 0095); it brought the demo tenant
    to spec 012's login names. Diagram: "How it fits together" above (`runDrop`, `dropTenant`).
  - the undeclared group roles dropped by the owner-only `drop-undeclared-groups`: `dropUndeclaredGroupRoles` with
    every registered domain's and orchestrator's groups, all or none, for the four names from before spec 012 left on
    the demo server (#256, #198). Diagram: "How it fits together" above (`dropUndeclaredGroups`,
    `dropUndeclaredGroupRoles`).
- **[A live tenant is never dropped by our tooling](../../../../docs/competencies.md#a-live-tenant-is-never-dropped-by-our-tooling):**
  `go-live` writes the tenant's go-live record once, as its migrator, and reports the first record on a repeat;
  `recreate`'s drop refuses a tenant that has one, and fails closed (#366, ADR 0095, #198). Diagram: "How it fits
  together" above (`markTenantLive`, `dropTenant`).
- **[Live tenant databases protected from deliberate drops](../../../../docs/competencies.md#live-tenant-databases-protected-from-deliberate-drops):**
  a break-glass admin function, locked backups and a drop audit (#367, ADR 0098, #198). The routine function, which
  the nightly reset and the deploy call, runs only `migrate`, `seed`, `reset` and `go-live`, and cannot read the
  admin password; the commands that connect as the admin run only on the break-glass function, which the owner calls
  by hand. The locked backup vault and pgAudit's drop audit are `tools-infra`'s. Diagram: "How it fits together"
  above (`routineHandler`, `adminHandler`).
- **[Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray](../../../../docs/competencies.md#manual-opentelemetry-spans-and-a-sigv4-signed-otlp-exporter-for-x-ray)**
  and **[Trace ID on every log line](../../../../docs/competencies.md#trace-id-on-every-log-line):** one trace per run,
  its id on every log line, row and change row.
- **[Chat API on Lambda and the migration job in one AWS demo environment](../../../../docs/competencies.md#chat-api-on-lambda-and-the-migration-job-in-one-aws-demo-environment):**
  a Lambda entry that runs the same job (spec 013): it hands the job only `TENANT`, and the job reads its passwords
  through the secret source (#272); two entries, `routineHandler` and `adminHandler`, one per function (#367,
  ADR 0098).
- **[PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS](../../../../docs/competencies.md#postgresql-on-amazon-rds-for-the-demo-migrated-by-the-job-inside-aws):**
  `install` and `seed` through the migration Lambda: on one run inside AWS, `install` read its passwords from SSM
  (their store before #272) over IPv6 and `seed` added 60 rows.
- **[Generated replies versioned under the audit standard](../../../../docs/competencies.md#generated-replies-versioned-under-the-audit-standard):**
  installs the `chat` domain and the `chat_wrtr_lgn` login (spec 012). Diagram: "How it fits together" above
  (`chatDomain` in `REGISTERED_DOMAINS`).
- **[Atomic writes across domains (unit of work)](../../../../docs/competencies.md#atomic-writes-across-domains-unit-of-work):**
  provisions the chat and fin orchestrator and its login, with every install (#231, ADR 0070). Diagram: "How it fits
  together" above (`TENANT_ORCHESTRATIONS`).
- **[Secrets never committed and never in a file](../../../../docs/competencies.md#secrets-never-committed-and-never-in-a-file)**
  and **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  every password named by a secret-name setting and read through the secret source, never from a file; no
  `secrets-init` command; the local database and the `db-*` targets under `bws run` (#272, ADR 0089). Diagram: "How
  it fits together" above (`jobSecrets`, `LOGIN_PASSWORD_SECRETS`).

### Planned

- **[Installer, tenant-by-tenant rollout, secret rotation](../../../../docs/competencies.md#installer-tenant-by-tenant-rollout-secret-rotation):**
  #92.

---

## Terms

- **Command registry:** the single registry of `db-migrate` subcommands from which dispatch and usage help are derived.
- **Switch-only membership:** PostgreSQL role membership granted `WITH INHERIT FALSE, SET TRUE`, so a login gains a
  domain group's privileges only after an explicit `SET LOCAL ROLE`.
- **Undeclared group role:** a database group role present in a tenant database that no domain schema declares.

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[secrets architecture](../../../../docs/architecture/secrets.md#terms).
