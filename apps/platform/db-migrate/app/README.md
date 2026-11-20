# platform-db-migrate-app

The migration job: a Node command-line app, with no server, that writes a tenant's password files, creates the
tenant's database and logins, applies every domain's migrations to it, and seeds or resets the demo data. The build bundles its dependencies and
copies each domain's `migrations/` folder beside `main.js`, so the build output runs on its own, with nothing
installed. Every row the job writes records the job's system user, its app id (`platform-db-migrate-app`), its
version, and the run's trace id. Decisions: [ADR 0040](../../../../docs/adr/0040-migration-job.md),
[ADR 0036](../../../../docs/adr/0036-database-per-tenant.md),
[ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md); secrets layout:
[docs/architecture/secrets.md](../../../../docs/architecture/secrets.md).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/cf577deb-168a-4c44-8219-fb4b93eceb89/version/v0.1/edit)

```mermaid
flowchart LR
  main["main.ts<br/>argv, env, the build folder"] --> runJob["runJob<br/>(job.ts)"]
  runJob --> parse["parseJobArgs<br/>(args.ts)"]
  runJob --> config["readConfig<br/>(config.ts)"]
  runJob --> tracing["startTracing (platform-shared-telemetry),<br/>root span via inSpan (platform-shared-tracing)"]
  tracing --> runCommand["runCommand<br/>(job.ts)"]
  runCommand -->|"seed, reset"| seed["runSeed / runReset<br/>(seed.ts)"]
  seed -->|"addExpense, softDeleteExpense<br/>as fin_wrtr_lgn"| finData["platform-shared-fin-data"]
  finData --> db
  runCommand -->|"secrets-init"| secretsInit["secretsInit<br/>(secrets.ts)"]
  runCommand -->|"recreate, first, before go-live only"| runDrop["runDrop<br/>(commands.ts)"]
  runDrop --> dropTenant["dropTenant<br/>(platform-shared-postgres)"]
  dropTenant -->|"database and its CONNECT logins"| db
  runCommand -->|"bootstrap, install, recreate"| runBootstrap["runBootstrap<br/>(commands.ts)"]
  runCommand -->|"migrate, install, recreate"| runMigrate["runMigrate<br/>(commands.ts)"]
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

## On AWS Lambda

The build has two entries (`build.config.ts` `entries`): `main.js`, the command line, and `lambda-handler.js`, the
handler of `capstone-demo-db-migrate` (spec 013 contract AWS 1.1 and 3.2). Loading `lambda-handler.js` never runs the
command line. The handler takes `{ "command": "bootstrap|migrate|install|seed|reset|recreate", "tenant": "<name>" }`, refuses
anything else before reading a secret, writes the SSM passwords under `SSM_PARAMETER_PREFIX` to files
(`materializeSsmSecrets()` from `platform-shared-postgres`), and runs the same `runJob` with `SECRETS_DIR` set to that
folder and `TENANT` from the event. It returns `{ status: 'ok', command, tenant, traceId, output }` (`output` is the
job's stdout lines); a failed run throws with the job's own last error line, which never holds a password. `runJob`
returns `{ exitCode, traceId? }` for both callers. `secrets-init` stays local: the owner's `tools-infra:init-secrets`
runs it to fill SSM.

## Commands

Run from the build output: `node dist/apps/platform/db-migrate/app/main.js <command>`.

| Command | Does | Prints (stdout) |
|---|---|---|
| `secrets-init --tenant <name>` | Writes a random password (32 bytes, base64url, mode `0600`) for `<SECRETS_DIR>/admin` and for each tenant login's file `<SECRETS_DIR>/<tenant>/<base>_lgn` that does not exist yet. Never overwrites a file. | `wrote <file>` per file written (a path, never a value), or `nothing to write` |
| `bootstrap` | `bootstrapTenant` as the admin: the group roles, each orchestrator's group and switch-only memberships (`TENANT_ORCHESTRATIONS`), the tenant database, one login `<tenant>_<base>_lgn` per entry of `TENANT_LOGINS` (each service login with its group as login default role; the migrator and the orchestrators without one), and the `sys` schema. Each step is skipped when already done. | `created` or `exists` |
| `migrate` | Connects as the tenant's migrator and runs `migrate()` once per domain, in `DOMAINS` order, from `migrations/<domain>` beside `main.js`, with the extensions the domains need (`REQUIRED_EXTENSIONS`). | each file applied as `<domain>/<file>`, or `nothing to apply` |
| `install` | `bootstrap`, then `migrate`. The migrator URL comes from the admin URL (`migratorUrl`): same host, port, and query, the tenant's database, the login `<tenant>_db_mgrtr_lgn`, no password. | both outputs |
| `seed` | As `<tenant>_fin_wrtr_lgn`, for the local user, adds 60 sample expenses within the last 90 days through `platform-shared-fin-data`, unless that user already has live expenses. Every row and change row carries the run's trace id. | `seeded 60` or `already seeded (<n> active rows)` |
| `reset` | Soft-deletes every live expense of the local user (all pages), then adds the 60 samples again. Nothing is removed. | `reset 60 (soft-deleted <n>)` |
| `recreate` | Before go-live only (`GO_LIVE_DATE`, 2026-12-01; refused from that day): `dropTenant` as the admin drops the tenant's database and every login granted CONNECT on it, whatever its name (so logins of an earlier naming scheme go too), and logs `dropped` with the tenant and the logins; then `install`. Group roles stay. The tenant's data is lost; the password files stay. On AWS it is the owner's `invoke-migrate` call, never the deploy workflow's (ADR 0064 item 6, #254). | `dropped database <tenant> and <n> logins: <logins>` or `no database <tenant> to drop`, then `install`'s output |

Any other argument list is refused with the usage line on stderr and exit code 1:
`usage: node main.js <secrets-init --tenant <name> | bootstrap | migrate | install | seed | reset | recreate>`.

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

## Settings

Each command reads only the settings it uses. Every missing or invalid one is reported at once, before anything runs.

| Variable | Commands | Rule |
|---|---|---|
| `SECRETS_DIR` | all | Required. The folder holding the password files; a relative path is taken from the working directory |
| `TENANT` | `bootstrap`, `migrate`, `install`, `seed`, `reset`, `recreate` | Required. Lowercase, `^[a-z][a-z0-9]{1,4}$`, not `pg` |
| `ADMIN_DATABASE_URL` | `bootstrap`, `install`, `seed`, `reset`, `recreate` | Required. A `postgres://` or `postgresql://` URL with a host and a database, and no password. Its query (e.g. `sslmode`) carries over to every login's URL. `seed` and `reset` take only its host, port and query, and connect as `<tenant>_fin_wrtr_lgn` |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `AWS_REGION` | all | Optional; see `platform-shared-telemetry`. An endpoint without a region stops the run before anything runs |
| `MIGRATOR_DATABASE_URL` | `migrate` | Required. Same rule |
| `LOG_LEVEL` | all | `debug`, `info`, `warn`, or `error`; default `info` |

`secrets-init` takes the tenant from `--tenant`, not from `TENANT`. A URL's value never appears in an error message.

There is no `*_PASSWORD_FILE` variable: every password comes from a file under `SECRETS_DIR`.

| File | Login | Read by |
|---|---|---|
| `<SECRETS_DIR>/admin` | the server's admin login (the one in `ADMIN_DATABASE_URL`) | `bootstrap`, `install`, `recreate` |
| `<SECRETS_DIR>/<tenant>/db_mgrtr_lgn` | `<tenant>_db_mgrtr_lgn` | `bootstrap`, `install`, `recreate` (to create it); `migrate` (to connect) |
| `<SECRETS_DIR>/<tenant>/<base>_lgn` | `<tenant>_<base>_lgn`, one per `TENANT_GROUPS` entry `<base>_grp` and one per orchestrator (`chat_fin_orc_lgn`) | `bootstrap`, `install`, `recreate` (to create them); `seed`, `reset` (`fin_wrtr_lgn`, to connect) |

One trailing newline in a password file is ignored. A missing file stops the run with the file's path and the hint
to run `secrets-init`.

## Local database

Needs Docker Desktop running and `pnpm install` done.

```bash
pnpm nx run platform-db-migrate-app:db-up        # build; secrets-init for tenant local; start PostgreSQL
pnpm nx run platform-db-migrate-app:db-install   # build; install tenant local
pnpm nx run platform-db-migrate-app:db-install   # again: prints exists and nothing to apply
pnpm nx run platform-db-migrate-app:db-seed      # build; adds 60 sample expenses for the local user, once
pnpm nx run platform-db-migrate-app:db-reset     # build; soft-deletes the local user's expenses, then adds the 60 again
pnpm nx run platform-db-migrate-app:db-down      # stops PostgreSQL; the data volume stays
pnpm nx run platform-db-migrate-app:db-quickstart  # build; up, install, seed: a ready local tenant, safe to run again
pnpm nx run platform-db-migrate-app:db-recreate    # build; removes the data volume, then quickstart: a fresh local tenant
```

`db-recreate` loses the local tenant's data (the password files stay). Use it before go-live, when the migrations were
regenerated, so the applied ones no longer match: `db-install` then stops with `<file> changed after it was applied`.

- `db-up` writes the password files into `apps/platform/db-migrate/app/.local/secrets/` (gitignored), then starts
  `postgres:17.11-alpine` with Compose (`compose.yaml`, project `capstone-db`). The server reads its admin password
  from that folder, mounted read-only (`POSTGRES_PASSWORD_FILE`); `compose.yaml` holds no password.
- Compose publishes the server on port 5432, or on `CAPSTONE_DB_PORT` when it is set; `db-install` connects to the
  same port.
- `db-install` runs `install` with `TENANT=local`, `SECRETS_DIR=.local/secrets`, and
  `ADMIN_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres`.
- `db-seed` and `db-reset` run the job's `seed` and `reset` with the same settings as `db-install`, as
  `local_fin_wrtr_lgn`, for the local user `00000000-0000-4000-8000-000000000100`. `db-seed` adds nothing when that
  user already has expenses, so it never duplicates them.

The password files after `db-up` (open them yourself; never paste a value into a command, a commit, or a chat):

- `apps/platform/db-migrate/app/.local/secrets/admin`: the server's admin login, `postgres`
- `apps/platform/db-migrate/app/.local/secrets/local/db_mgrtr_lgn`, `audit_rdr_lgn`, `chat_wrtr_lgn`, `fin_rdr_lgn`,
  `fin_wrtr_lgn`, `chat_fin_orc_lgn`: the logins `local_db_mgrtr_lgn`, `local_audit_rdr_lgn`, `local_chat_wrtr_lgn`,
  `local_fin_rdr_lgn`, `local_fin_wrtr_lgn`, `local_chat_fin_orc_lgn`

To look at the tenant database as the admin, connect to `postgres://postgres@127.0.0.1:5432/local` (for example with
`psql` on the host) and enter the password from `.local/secrets/admin` when asked. To export the local audit trail,
see `platform-audit-app`'s README.

## How to run and test

```bash
pnpm nx run platform-db-migrate-app:build                  # dist/apps/platform/db-migrate/app: main.js, package.json, migrations/<domain>
pnpm nx run platform-db-migrate-app:lint
pnpm nx run platform-db-migrate-app:typecheck
pnpm nx run platform-db-migrate-app:typecheck-unit
pnpm nx run platform-db-migrate-app:unit                   # arguments, settings, secrets files, URLs and ids
pnpm nx run platform-db-migrate-app:typecheck-functional
pnpm nx run platform-db-migrate-app:functional             # needs Docker Desktop running
pnpm nx run platform-db-migrate-e2e:e2e                    # the build output, against a throwaway server
```

- Unit tests (`src/tests/`): `args`, `commands`, `config`, `secrets`, and `seed` (the sample rows and messages).
- Functional tests (`tests/functional/`) run against a real PostgreSQL through `tools-test-isolated`:
  `install.test.ts` (schemas, roles and logins, seed rows, identity and trace on every row, a second run, two runs at
  once, tenants kept apart), `job-logging.test.ts` (a failed run logs neither password nor URL, and every line
  carries the trace id), `schema-change.test.ts` (a generated change applies to an installed tenant),
  `schema-rules.test.ts`, and `seed.test.ts` (seed twice, reset across pages, the trace id on every row, change row
  and log line). `install.test.ts` also installs as an RDS-like admin that is not a superuser
  (`createRdsLikeAdmin` from `tools-test-isolated`).
- The e2e project (`apps/platform/db-migrate/e2e`) copies the build output outside the repository, then runs
  `secrets-init`, `install`, and a second `migrate`, against a server that `with-postgres` starts for the run.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0057](../../../../docs/adr/0057-migration-job-history-and-secrets-layout.md) (secrets layout),
[ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md) (on AWS),
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (why its spans are not exported on AWS).

Each item below names its row and that row's section; "How it fits together" above is the diagram for all of them.

- Implemented:
  - Migration job with run history: Built. Row: "Migration job with run history" in
    [4. Data](../../../../docs/competencies.md#4-data).
  - Repeatable demo seed and reset, soft-deleting only: Built. Row: "Repeatable demo seed and reset, soft-deleting
    only" in [4. Data](../../../../docs/competencies.md#4-data).
  - Install as a non-superuser admin (the RDS master user): Built. `recreate` (#254) drops a tenant's database and
    logins as the same admin, then installs it again, before go-live only; it brings the demo tenant to spec 012's
    login names. Diagram: "How it fits together" above (`runDrop`, `dropTenant`). Row: "Tenant bootstrap and install
    without a superuser (the RDS master user); TLS settings from the URL" in
    [4. Data](../../../../docs/competencies.md#4-data).
  - One trace per run, its id on every log line, row and change row: Built. Rows: "Manual OpenTelemetry spans (HTTP
    server, SQL, model) and a SigV4-signed OTLP exporter for X-Ray, no collector" and "Trace ID on every log line" in
    [7. Observability](../../../../docs/competencies.md#7-observability).
  - A Lambda entry that runs the same job with passwords from SSM: Built (spec 013 Phase 4). Row: "Deploy the chat API
    on Lambda and the migration job to one AWS demo environment" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd).
  - PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS: Built; in T030 (2026-11-13) `install`
    read its passwords from SSM over IPv6 (trace `eb2fda1b4137283c4db823cfb4938170`) and `seed` added 60 rows. Row:
    "PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS" in
    [4. Data](../../../../docs/competencies.md#4-data).
  - Installs the `chat` domain and the `chat_wrtr_lgn` login (spec 012 Phase 2, T007). Diagram: "How it fits
    together" above (`chatDomain` in `REGISTERED_DOMAINS`). Row: "Generated replies versioned under the audit
    standard" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Provisions the chat and fin orchestrator, its password file and its login, with every install (#231, ADR 0070).
    Diagram: "How it fits together" above (`TENANT_ORCHESTRATIONS`). Row: "Atomic writes across domains, each under
    its own domain's writer group (unit of work)" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
- Planned:
  - Installer, tenant-by-tenant rollout, secret rotation: Later, #92. Row: "Installer, tenant-by-tenant rollout,
    secret rotation" in [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd).

## Terms

- **Soft delete:** marking a row deleted (`deleted_at`) instead of removing it, so its history stays.
- **Lambda handler:** the function AWS Lambda calls with each invocation's event.
- **Migration, seed and reset, rds_superuser, span, trace ID:** see [docs/glossary.md](../../../../docs/glossary.md).
- **Domain, group role, login, role base, login default role, tenant:** see the glossary; a domain is one business
  area with its own schema (`iam`, `fin`, `chat`).
- **Orchestrator, writer group, unit of work:** see the glossary.
- **Go-live, CONNECT grant:** see the glossary; `recreate` runs only before go-live and finds a tenant's logins by
  their CONNECT grant.
- **Switch-only membership (`WITH INHERIT FALSE, SET TRUE`):** the member gets a group's rights only after switching
  to it with `SET ROLE`.
- **OpenTelemetry, OTLP, SigV4, X-Ray, RDS, SSM Parameter Store, Lambda:** see the glossary.
- **Collector:** a separate process that receives spans and forwards them; this job sends its spans itself.
- **TLS:** the encryption of a connection, here between the job and PostgreSQL; its settings come from the URL's
  query (for example `sslmode`).
