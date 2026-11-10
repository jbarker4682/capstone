# Contract: migration job and audit export commands

Both are platform apps with a CLI and no HTTP server; each command reads only the settings it uses (owner rule from
Phase 2) and exits 0 on success, 1 on failure, with errors on stderr through `platform-shared-logging` (no
passwords). Each command runs inside `platform-shared-logging`'s `withRequestContext` with its run's trace id before
its first log line, so every line it writes carries that trace (Principle VI, critique R6-C15).

## platform-db-migrate-app

`node main.js <command>`; the build ships each domain library's `migrations/` beside `main.js` (`tools-build`
`files`).

| Command | Settings | Does |
|---|---|---|
| `secrets-init --tenant <name>` | `SECRETS_DIR` | Writes a random value (32 bytes, base64url) for `<SECRETS_DIR>/admin` and each `<SECRETS_DIR>/<tenant>/<login>` that does not exist yet, mode `0600`; never overwrites, never prints a value |
| `bootstrap` | `ADMIN_DATABASE_URL`, `TENANT`, `SECRETS_DIR` | `bootstrapTenant` with `groupsOf(orderDomains([iamDomain, finDomain]))`, the admin password from `<SECRETS_DIR>/admin` and the logins' from `<SECRETS_DIR>/<tenant>/`; prints `created` or `exists` |
| `migrate` | `MIGRATOR_DATABASE_URL`, `SECRETS_DIR`, `TENANT` | Applies the domains in `dependsOn` order (`orderDomains`: `iam`, then `fin`), each from `migrations/<domain>` beside `main.js` with `migrate(db, { folder, domain, identity, extensions })` and `extensions: REQUIRED_EXTENSIONS`; identity: `SYSTEM_DB_MIGRATE_USER_ID`, `platform-db-migrate-app`, the app version, and a fresh W3C trace id per run (logged); prints each file applied, or `nothing to apply` |
| `install` | `ADMIN_DATABASE_URL`, `TENANT`, `SECRETS_DIR` | `bootstrap`, then `migrate` with the migrator URL derived from the admin URL (same host and port, the tenant database, the migrator login); local development and e2e |

Every command also reads the optional `LOG_LEVEL` setting (default `'info'`).

The app version comes from the build, not a setting: `version` in the `package.json` beside `main.js`, which
`tools-build` writes from the app's own `package.json`, so the version a release sets is the one every row records.

URL settings never hold a password (FR-059, ADR 0043): every connection the job opens uses its URL plus
`passwordFile` for that login (`<SECRETS_DIR>/admin`, `<SECRETS_DIR>/<tenant>/migrator`). `SECRETS_DIR` is the secrets layout: locally a generated,
gitignored folder, later the files a secrets store mounts.

Nx targets on the app: `db-up` (`secrets-init` for tenant `local` into `.local/secrets/`, then Compose PostgreSQL on
host port `${CAPSTONE_DB_PORT:-5432}` (default `5432`) with `.local/secrets` mounted read-only at `/run/secrets/capstone` and `POSTGRES_PASSWORD_FILE` set to
`/run/secrets/capstone/admin`, the path inside the container; `compose.yaml` holds no password),
`db-install` (build + `install` against it with `SECRETS_DIR=.local/secrets`), `db-seed` (`dev/sample-expenses.sql`
as the local user, through the writer login), `db-down`. `apps/platform/db-migrate/app/.local/` is gitignored.
In e2e, `with-postgres --url-env ADMIN_DATABASE_URL --secrets-dir-env SECRETS_DIR -- playwright test` keeps one
database for the whole run and writes the container's admin password to `<dir>/admin` in a temporary folder; the
tests run `secrets-init`, which generates the logins' passwords there, then `install`, from a copy of the build
output. The job opens no port, so it is not a Playwright web server.

## platform-audit-app

| Command | Settings | Does |
|---|---|---|
| `export --expense <id>` | `AUDIT_DATABASE_URL`, `AUDIT_DATABASE_PASSWORD_FILE` (plus optional `LOG_LEVEL`) | The change records for that expense id, each carrying its `after` snapshot, trace and span ids, and identity, in time order |
| `export --user <uuid>` | same | Every record in every domain whose `created_by_user_id`, `updated_by_user_id`, or `deleted_by_user_id` is the user, soft-deleted rows included, with the same detail |
| `export --trace <trace id>` | same | Every record that trace touched, through the change tables' `trace_id` |

Output: one JSON document on stdout: `{ "query": …, "events": [ { "at", "schema", "table", "recordId", "action",
"identity": { "userId", "userName", "appId", "appVersion", "dbRole" }, "traceId", "spanId", "values" } … ] }`.
`userName` is the user's display name from `iam.user_profiles`, beside the stable `userId` (amended 2026-11-04: the
auditor gets both; end-user views show only names). Values of columns
marked `pii: 'possible'` are included (the auditor may need them) but the command never logs them. The export runs
as `audit_reader` inside `withDataContext` as `SYSTEM_AUDIT_USER_ID` (its own read is attributable in the logs); it writes
nothing.
