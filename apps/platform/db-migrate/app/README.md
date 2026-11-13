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
  seed -->|"addExpense, softDeleteExpense<br/>as fin_writer"| finData["platform-shared-fin-data"]
  finData --> db
  runCommand -->|"secrets-init"| secretsInit["secretsInit<br/>(secrets.ts)"]
  runCommand -->|"bootstrap, install"| runBootstrap["runBootstrap<br/>(commands.ts)"]
  runCommand -->|"migrate, install"| runMigrate["runMigrate<br/>(commands.ts)"]
  registered["REGISTERED_DOMAINS<br/>orderDomains([iamDomain, finDomain])<br/>(commands.ts)"]
  registered --> groups["TENANT_GROUPS = groupsOf(...)<br/>TENANT_LOGINS = migrator + groups"]
  registered --> domains["DOMAINS: iam, then fin"]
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
command line. The handler takes `{ "command": "bootstrap|migrate|install|seed|reset", "tenant": "<name>" }`, refuses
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
| `secrets-init --tenant <name>` | Writes a random password (32 bytes, base64url, mode `0600`) for `<SECRETS_DIR>/admin` and for each tenant login's file `<SECRETS_DIR>/<tenant>/<login>` that does not exist yet. Never overwrites a file. | `wrote <file>` per file written (a path, never a value), or `nothing to write` |
| `bootstrap` | `bootstrapTenant` as the admin: the group roles, the tenant database, one login `<tenant>_<login>` per entry of `TENANT_LOGINS`, and the `sys` schema. Each step is skipped when already done. | `created` or `exists` |
| `migrate` | Connects as the tenant's migrator and runs `migrate()` once per domain, in `DOMAINS` order, from `migrations/<domain>` beside `main.js`, with the extensions the domains need (`REQUIRED_EXTENSIONS`). | each file applied as `<domain>/<file>`, or `nothing to apply` |
| `install` | `bootstrap`, then `migrate`. The migrator URL comes from the admin URL (`migratorUrl`): same host, port, and query, the tenant's database, the login `<tenant>_migrator`, no password. | both outputs |
| `seed` | As `<tenant>_fin_writer`, for the local user, adds 60 sample expenses within the last 90 days through `platform-shared-fin-data`, unless that user already has live expenses. Every row and change row carries the run's trace id. | `seeded 60` or `already seeded (<n> active rows)` |
| `reset` | Soft-deletes every live expense of the local user (all pages), then adds the 60 samples again. Nothing is removed. | `reset 60 (soft-deleted <n>)` |

Any other argument list is refused with the usage line on stderr and exit code 1:
`usage: node main.js <secrets-init --tenant <name> | bootstrap | migrate | install | seed | reset>`.

Domains and logins come from the domain descriptors, not from lists in this app:

- `DOMAINS` is `orderDomains([iamDomain, finDomain])`, so every domain comes after the domains in its `dependsOn`
  (today `iam`, then `fin`).
- `TENANT_GROUPS` is `groupsOf(...)` over the same descriptors: every group role the domains' tables grant to (today
  `audit_reader`, `fin_reader`, `fin_writer`). `TENANT_LOGINS` is `migrator` plus those groups.
- A new domain is added in two places: the list in `REGISTERED_DOMAINS` (`src/commands.ts`) and the `files` list in
  `build.config.ts`, which copies its migrations into the build.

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
| `TENANT` | `bootstrap`, `migrate`, `install`, `seed`, `reset` | Required. Lowercase, `^[a-z][a-z0-9_]{1,30}$`, not starting with `pg_` |
| `ADMIN_DATABASE_URL` | `bootstrap`, `install`, `seed`, `reset` | Required. A `postgres://` or `postgresql://` URL with a host and a database, and no password. Its query (e.g. `sslmode`) carries over to every login's URL. `seed` and `reset` take only its host, port and query, and connect as `<tenant>_fin_writer` |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `AWS_REGION` | all | Optional; see `platform-shared-telemetry`. An endpoint without a region stops the run before anything runs |
| `MIGRATOR_DATABASE_URL` | `migrate` | Required. Same rule |
| `LOG_LEVEL` | all | `debug`, `info`, `warn`, or `error`; default `info` |

`secrets-init` takes the tenant from `--tenant`, not from `TENANT`. A URL's value never appears in an error message.

There is no `*_PASSWORD_FILE` variable: every password comes from a file under `SECRETS_DIR`.

| File | Login | Read by |
|---|---|---|
| `<SECRETS_DIR>/admin` | the server's admin login (the one in `ADMIN_DATABASE_URL`) | `bootstrap`, `install` |
| `<SECRETS_DIR>/<tenant>/migrator` | `<tenant>_migrator` | `bootstrap`, `install` (to create it); `migrate` (to connect) |
| `<SECRETS_DIR>/<tenant>/<group>` | `<tenant>_<group>`, one per `TENANT_GROUPS` entry | `bootstrap`, `install` (to create them); `seed`, `reset` (`fin_writer`, to connect) |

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
  `local_fin_writer`, for the local user `00000000-0000-4000-8000-000000000100`. `db-seed` adds nothing when that
  user already has expenses, so it never duplicates them.

The password files after `db-up` (open them yourself; never paste a value into a command, a commit, or a chat):

- `apps/platform/db-migrate/app/.local/secrets/admin`: the server's admin login, `postgres`
- `apps/platform/db-migrate/app/.local/secrets/local/migrator`, `audit_reader`, `fin_reader`, `fin_writer`: the logins
  `local_migrator`, `local_audit_reader`, `local_fin_reader`, `local_fin_writer`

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

- Implemented:
  - Migration job with run history: Built.
  - Repeatable demo seed and reset, soft-deleting only: Built.
  - Install as a non-superuser admin (the RDS master user): Built.
  - One trace per run, its id on every log line, row and change row: Built.
  - A Lambda entry that runs the same job with passwords from SSM: Built (spec 013 Phase 4).
  - PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS: Built; in T030 (2026-11-13) `install`
    read its passwords from SSM over IPv6 (trace `eb2fda1b4137283c4db823cfb4938170`) and `seed` added 60 rows.
- Planned:
  - Installer, tenant-by-tenant rollout, secret rotation: Later, #92.

## Terms

- **Soft delete:** marking a row deleted (`deleted_at`) instead of removing it, so its history stays.
- **Lambda handler:** the function AWS Lambda calls with each invocation's event.
- **Migration, seed and reset, rds_superuser, span, trace ID:** see [docs/glossary.md](../../../../docs/glossary.md).
