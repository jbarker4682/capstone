# platform-audit-app

The audit export: a Node command-line app, with no server, that writes one tenant's audit trail for one expense, one
conversation, one user, or one trace as a single JSON document. It only reads. Each event is one change row from a
domain's change tables, or one row of an append-only table (spec 012), with who made the change (user id and display
name, app, app version, database role), the trace and span ids, and the values the row held after the change. The build bundles its dependencies, so the build output runs on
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
  trail -->|"conversation, user, trace"| auditChat["auditChat<br/>(platform-shared-chat-data)"]
  auditIam --> db[("tenant database<br/>iam change tables")]
  auditFin --> db2[("tenant database<br/>fin change tables")]
  auditChat --> db3[("tenant database<br/>chat change and append-only tables")]
  trail --> out["stdout: one JSON document<br/>query and events"]
```

## Command

Run from the build output: `node dist/apps/platform/audit/app/main.js export <selector>`, with exactly one selector.

| Selector | Value | Exports |
|---|---|---|
| `--expense <id>` | a positive whole number | `fin` events of the `expenses` table whose record id is `<id>` |
| `--conversation <uuid>` | a lowercase uuid | `chat` events of that conversation and of every record of its turns (`turns`, `agent_steps`, `tool_calls`, `turn_results`, `turn_events`); none for an unknown id |
| `--user <uuid>` | a lowercase uuid | `iam`, `fin` and `chat` events of every record whose `*_by_user_id` columns (created, updated, or deleted by) name the user, soft-deleted records included |
| `--trace <trace id>` | 32 lowercase hex characters | `iam`, `fin` and `chat` events written under that trace |

Anything else (no command, another command, no selector, two selectors, an unknown option, a positional value, or a
value of the wrong shape) is refused with exit code 1 and the usage line on stderr:
`usage: node main.js export --expense <id> | --conversation <uuid> | --user <uuid> | --trace <trace id>`. Refusals
name the option, never the value given.

Output, on one line of stdout:

```json
{ "query": { "user": "<uuid>" }, "events": [ { "at": "…", "schema": "fin", "table": "expenses", "recordId": "…", "action": "created", "identity": { "userId": "…", "userName": "…", "appId": "…", "appVersion": "…", "dbRole": "…" }, "traceId": "…", "spanId": null, "values": { } } ] }
```

- `query` repeats the selector: `{ "expense": … }`, `{ "conversation": … }`, `{ "user": … }`, or `{ "trace": … }`.
- Each event matches `auditEvent` from `runtime-agnostic-shared-data-contracts`. `action` is `created`, `updated`, or
  `soft_deleted`. `userName` is the display name from `iam.user_profiles`, beside the stable `userId`.
- A row of an append-only table (`chat.turns`, `agent_steps`, `tool_calls`, `turn_results`, `turn_events`) is never
  changed, so it is one `created` event with its own trace and span ids; `turns` has no span id, so its `spanId` is
  null.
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
| `AUDIT_DATABASE_PASSWORD_SECRET` | The name, in the secret source, of that login's password; default `LOCAL_AUDIT_READER_PASSWORD` |
| `SECRET_SOURCE` | `env` or `aws-secrets-manager`: where the password is read ([platform-shared-secrets](../../../../libs/platform/shared/secrets/README.md)); default `env` |
| `LOG_LEVEL` | `debug`, `info`, `warn`, or `error`; default `info` |

The URL names the tenant's audit login, `<tenant>_audit_rdr_lgn`: its group, `audit_rdr_grp`, reads every user's
rows and every change table. The settings are read with the shared settings reader
(`runtime-agnostic-shared-config`). The password is never a setting's value or a file
([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)): `AUDIT_DATABASE_PASSWORD_SECRET` names it,
and the export reads it through the secret source `SECRET_SOURCE` picks.

## Run it locally

After `platform-db-migrate-app`'s `db-up`, `db-install`, and `db-seed` (see its README). The command reads the audit
login's password from the local Bitwarden project, so run it yourself under `bws run` with that project's token;
agents never run it, and never paste the value anywhere.

```bash
pnpm nx run platform-audit-app:build
BWS_ACCESS_TOKEN=$CAPSTONE_LOCAL_BWS_TOKEN bws run -- env \
  AUDIT_DATABASE_URL=postgres://local_audit_rdr_lgn@localhost:5432/local \
  node dist/apps/platform/audit/app/main.js export --user 00000000-0000-4000-8000-000000000100
```

`bws run` sets `LOCAL_AUDIT_READER_PASSWORD`, the default secret name, so no secret setting is needed.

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
- The functional test (`tests/functional/export.test.ts`) installs a test tenant with `iam`, `fin` and `chat`, adds,
  updates, and deletes expenses as a user, records one chat turn as `chat_wrtr_grp`, and runs the export through the
  tenant's audit login. It checks that `--conversation` gives every table of the turn under the turn's trace, and
  that `--user` gives the expense's and the conversation's events.

## What it does not do

- It writes nothing to the database.
- It reads only the `iam`, `fin` and `chat` tables, through each domain's own reader; a new domain's events need its
  reader added to `exportTrail`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0034](../../../../docs/adr/0034-audit-standard.md),
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md) (the password through the secret source).

- Implemented:
  - The export, one JSON document per selector. Diagram: "How it fits together" above. Row: "Audit export" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (Built).
  - Each domain's change rows read back with who made the change. Diagram: "How it fits together" above (the three
    domain readers). Row: "Audit trail, identity history, records updated in place" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Chat records in the export, `--conversation` (spec 012 Phase 2, T007), end to end since the chat service writes
    the turns it exports (spec 012 T014, Phase 3, #216). Diagram: "How it fits together" above (`auditChat`). Row:
    "Generated replies versioned under the audit standard" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - A conversation's turn events in the export, with its other turn records (#222). Diagram: "How it fits together"
    above (`auditChat`). Row: "Turn events: an append-only record of what the user did with each Form" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - The audit login's password named by `AUDIT_DATABASE_PASSWORD_SECRET` and read through the secret source, never
    from a file (#272 commit 4). Diagram: "How it fits together" above (`readConfig`). Rows: "Secrets never committed
    and never in a file" (Built) and "Secrets read through one injected secret source" (12-1) in
    [8. Security](../../../../docs/competencies.md#8-security).
- Planned: nothing open for this project.

## Terms

- **Audit trail:** the record of who changed what, when, and under which trace.
- **Change table:** a record table's `<record>_changes` table, one row per create, update or soft delete.
- **Append-only table, group role, login, tenant, trace ID, span:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Secret source, secret-name setting, Bitwarden and `bws run`, access token (Bitwarden):** see the glossary; the
  secret source is the one interface every secret is read through, and a secret-name setting names a secret in it.
- **Soft delete:** marking a row deleted (`deleted_at`) instead of removing it, so its history stays.
- **SQLSTATE:** PostgreSQL's five-character error code.
- **Turn:** one prompt and the reply to it, with its model calls (agent steps), tool calls and saved results.
- **Turn event, Form:** see the glossary ("Turn event"); a Form is the answer component through which a user adds a
  record, and its turn event records whether it was sent or cancelled.
