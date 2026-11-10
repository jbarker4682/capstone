# platform-audit-app

The audit export: a Node command-line app, with no server, that writes one tenant's audit trail for one expense, one
user, or one trace as a single JSON document. It only reads. Each event is one change row from a domain's change
tables, with who made the change (user id and display name, app, app version, database role), the trace and span
ids, and the values the row held after the change. The build bundles its dependencies, so the build output runs on
its own. Decision: [ADR 0034](../../../../docs/adr/0034-audit-standard.md); standard:
[docs/architecture/audit-standard.md](../../../../docs/architecture/audit-standard.md).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/9c716bf9-6243-48fd-8725-4e985effee3c/version/v0.1/edit)

```mermaid
flowchart LR
  main["main.ts<br/>argv, env, the build folder"] --> runExport["runExport<br/>(job.ts)"]
  runExport --> parse["parseExportArgs<br/>(args.ts)"]
  runExport --> config["readConfig<br/>(config.ts)"]
  runExport --> context["withDataContext as SYSTEM_AUDIT_USER_ID<br/>(platform-shared-iam-data)"]
  context --> trail["exportTrail<br/>(export-trail.ts)"]
  trail -->|"user, trace"| auditIam["auditIam<br/>(platform-shared-iam-data)"]
  trail -->|"expense, user, trace"| auditFin["auditFin<br/>(platform-shared-fin-data)"]
  auditIam --> db[("tenant database<br/>iam change tables")]
  auditFin --> db2[("tenant database<br/>fin change tables")]
  trail --> out["stdout: one JSON document<br/>query and events"]
```

## Command

Run from the build output: `node dist/apps/platform/audit/app/main.js export <selector>`, with exactly one selector.

| Selector | Value | Exports |
|---|---|---|
| `--expense <id>` | a positive whole number | `fin` events of the `expenses` table whose record id is `<id>` |
| `--user <uuid>` | a lowercase uuid | `iam` and `fin` events of every record whose `*_by_user_id` columns (created, updated, or deleted by) name the user, soft-deleted records included |
| `--trace <trace id>` | 32 lowercase hex characters | `iam` and `fin` events written under that trace |

Anything else (no command, another command, no selector, two selectors, an unknown option, a positional value, or a
value of the wrong shape) is refused with exit code 1 and the usage line on stderr:
`usage: node main.js export --expense <id> | --user <uuid> | --trace <trace id>`. Refusals name the option, never the
value given.

Output, on one line of stdout:

```json
{ "query": { "user": "<uuid>" }, "events": [ { "at": "…", "schema": "fin", "table": "expenses", "recordId": "…", "action": "created", "identity": { "userId": "…", "userName": "…", "appId": "…", "appVersion": "…", "dbRole": "…" }, "traceId": "…", "spanId": null, "values": { } } ] }
```

- `query` repeats the selector: `{ "expense": … }`, `{ "user": … }`, or `{ "trace": … }`.
- Each event matches `auditEvent` from `runtime-agnostic-shared-data-contracts`. `action` is `created`, `updated`, or
  `soft_deleted`. `userName` is the display name from `iam.user_profiles`, beside the stable `userId`.
- `values` holds the row's values after the change, as text exactly as stored (no numbers, so a decimal is never
  rounded). They may include personal data, which the auditor may need; no value is ever written to the logs.
- Events are in time order, then by `schema.table`; events of one table at the same instant keep their change-row
  order.

Each run:

- reads inside `withDataContext` as the audit system user (`SYSTEM_AUDIT_USER_ID`), app id `platform-audit-app`, its
  version from the `package.json` beside `main.js`, and a fresh trace id, so its own read is attributable;
- logs to stderr through `platform-shared-logging`: `export` (the selector's kind and the trace id), then `exported`
  (the kind and the number of events), or `failed` with the error message and, for a database error, its SQLSTATE
  `code`;
- exits 0 on success and 1 on failure.

## Settings

Every missing or invalid setting is reported at once, before anything runs.

| Variable | Rule |
|---|---|
| `AUDIT_DATABASE_URL` | Required. A `postgres://` or `postgresql://` URL with a host and the tenant's database, and no password. Its value never appears in an error message |
| `AUDIT_DATABASE_PASSWORD_FILE` | Required. The path of that login's password file; a relative path is taken from the working directory |
| `LOG_LEVEL` | `debug`, `info`, `warn`, or `error`; default `info` |

The URL names the tenant's audit login, `<tenant>_audit_reader`: its group, `audit_reader`, reads every user's rows
and every change table.

## Run it locally

After `platform-db-migrate-app`'s `db-up`, `db-install`, and `db-seed` (see its README). The command reads the audit
login's password file, so run it yourself; never paste the value anywhere.

```bash
pnpm nx run platform-audit-app:build
AUDIT_DATABASE_URL=postgres://local_audit_reader@localhost:5432/local \
  AUDIT_DATABASE_PASSWORD_FILE=apps/platform/db-migrate/app/.local/secrets/local/audit_reader \
  node dist/apps/platform/audit/app/main.js export --user 00000000-0000-4000-8000-000000000100
```

`00000000-0000-4000-8000-000000000100` is the local user the sample expenses belong to. The result lists the seeded
expenses' `created` events, each with the trace id of the `db-seed` run that added it.

## How to run and test

```bash
pnpm nx run platform-audit-app:build                  # dist/apps/platform/audit/app: main.js and package.json
pnpm nx run platform-audit-app:lint
pnpm nx run platform-audit-app:typecheck
pnpm nx run platform-audit-app:typecheck-unit
pnpm nx run platform-audit-app:unit                   # arguments and settings
pnpm nx run platform-audit-app:typecheck-functional
pnpm nx run platform-audit-app:functional             # needs Docker Desktop running
```

- Unit tests (`src/tests/`): `args.unit.ts` (each selector, and every refusal without repeating the value) and
  `config.unit.ts`.
- The functional test (`tests/functional/export.test.ts`) installs a test tenant, adds, updates, and deletes
  expenses as a user, and runs the export through the tenant's audit login.

## What it does not do

- It writes nothing to the database.
- It reads only the `iam` and `fin` change tables, through each domain's own reader; a new domain's events need its
  reader added to `exportTrail`.
