# Contract: tenant bootstrap, roles, privileges, and row-level security

Research R20. PostgreSQL roles belong to the server, not to one database: group roles (no login) carry privileges
and are shared by all tenants on a server; each tenant has its own login roles, which alone may connect to its
database.

## Bootstrap (`bootstrapTenant`, run with an admin login)

`platform-shared-postgres` exports it; `platform-db-migrate-app bootstrap` and `tools-test-isolated`'s
`createTestTenant` call it with `groupsOf(orderDomains([iamDomain, finDomain]))`: each `DomainDescriptor.groups`,
derived from the table grants and deduplicated (#142).

```ts
bootstrapTenant(admin: DatabaseConfig, options: {   // a config, not a pool: step 4 connects to the new database
  tenant: string;                 // ^[a-z][a-z0-9_]{1,30}$ — becomes the database name and the login prefix
  groups: readonly string[];      // e.g. groupsOf(orderDomains([iamDomain, finDomain])) → ['fin_reader', 'fin_writer', 'audit_reader']
  logins: Record<string, string>; // login suffix → password, e.g. { migrator: '…', fin_reader: '…', … }
}): Promise<{ created: boolean }>;
```

In order, each step skipped when already done (running twice changes nothing; `created: false`):

1. `CREATE ROLE db_migrator NOLOGIN` and each group role `NOLOGIN` (server-wide, once).
2. `CREATE DATABASE <tenant>`, run from the admin's maintenance database outside any transaction (PostgreSQL refuses
   it inside one); `REVOKE CONNECT, TEMPORARY ON DATABASE <tenant> FROM PUBLIC`.
3. Logins: `<tenant>_migrator` (member of `db_migrator`) and `<tenant>_<group>` for each group (member of that group),
   `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, with the given passwords; `GRANT CONNECT ON DATABASE
   <tenant>` to each.
4. In the tenant database, as admin: `REVOKE CREATE ON SCHEMA public FROM PUBLIC`; `CREATE SCHEMA sys AUTHORIZATION
   <tenant>_migrator`; `GRANT CREATE ON DATABASE <tenant> TO <tenant>_migrator` (so migrations can create domain
   schemas).

Identifiers are checked against the patterns above and quoted by the library; passwords are quoted SQL literals in
`CREATE ROLE … PASSWORD '...'` (PostgreSQL parameter markers are not accepted in `CREATE ROLE`), encoded by
`quoteLiteral` with `SET LOCAL standard_conforming_strings = on`, `SET LOCAL log_statement = 'none'` (when
permitted), and stripped from thrown `DatabaseQueryError` messages; never logged. The caller reads the passwords from
the secrets layout (ADR 0043: `<SECRETS_DIR>/<tenant>/<login>` locally, the secrets store later), never from code.

## Group roles

| Group | Derived from | Used by |
|---|---|---|
| `db_migrator` | `platform-shared-postgres` | `<tenant>_migrator`: the migration job; owns every table |
| `fin_reader` | `platform-shared-fin-data` | read paths: `platform-chat-app` (user reads), spec 012's `data-mcp` |
| `fin_writer` | `platform-shared-fin-data` | `platform-chat-app` user commands only |
| `audit_reader` | `platform-shared-iam-data` | `platform-audit-app` |

Spec 012 adds `chat_app`.

## Privileges (granted by each domain's migrations)

| Object | `fin_reader` | `fin_writer` | `audit_reader` |
|---|---|---|---|
| schema `iam`, `fin`, `sys` | `USAGE` on all three | `USAGE` on all three | `USAGE` on all three |
| `iam.users` | `SELECT (id, kind, deleted_at)` | `SELECT (id, kind, deleted_at)` | `SELECT` |
| `iam.user_profiles` (added 2026-11-04) | `SELECT (user_id, display_name)` | `SELECT (user_id, display_name)` | `SELECT` |
| `iam.apps` | `SELECT (id, deleted_at)` | `SELECT (id, deleted_at)` | `SELECT` |
| `fin.categories` | `SELECT` | `SELECT` | `SELECT` |
| `fin.expenses` | `SELECT` | `SELECT`, `INSERT (spent_on, description, category_id, amount)`, `UPDATE (spent_on, description, category_id, amount, deleted_at)` (amended 2026-11-04) | `SELECT` |
| `fin.expense_changes` (amended 2026-11-04) | `SELECT` (row-level security: the acting user's records only) | — | `SELECT` |
| other change tables (`*_changes`), `sys.schema_migrations` | — | — | `SELECT` |

`fin_reader` and `fin_writer` get `USAGE` on `sys` from `domainHelperObjects`, emitted whenever a role selects a table
with a matcher-indexed text dimension, so `OPERATOR(sys.%)` resolves.

In spec 011, `iam`'s schema module (`users.ts`, `apps.ts`) names `fin_reader` and `fin_writer` directly in its grants
on `iam.users`, `iam.user_profiles`, and `iam.apps`. In spec 012 (when `chat_app` is added), a tracked issue moves
those `iam` lookup and context grants to an `iam`-owned group role (`iam_reader`) inherited by the service group roles
(`GRANT iam_reader TO fin_reader, ...`), so each login stays a member of one group role (ADR 0038) and adding a domain
never edits `iam` (ADR 0037).

The `UPDATE` columns come from the column roles (data-model.md "Column roles"): a user-data table's dimension and
measure columns for roles granted `update`, plus `deleted_at` for roles granted `soft-delete`; never keys, identity,
or other internal columns (amended 2026-11-04 and 2026-11-28, #326). `pg_trgm` (FR-061) is installed into schema `sys` by `migrate()`
(`REQUIRED_EXTENSIONS`) on every run, not by a domain migration file (ADR 0055): it is a trusted extension, and the migrator holds `CREATE` on the database (bootstrap step 4), so no superuser
is needed; its operators and functions are reached schema-qualified (`OPERATOR(sys.%)`, `sys.gin_trgm_ops`).

Rules: no group has `DELETE`, `TRUNCATE`, `REFERENCES`, or `TRIGGER` on anything; the migrator owns every table, so
it holds those implicitly, and every table's `BEFORE DELETE` and `BEFORE TRUNCATE` triggers (`sys.refuse_change()`)
refuse them for every role (FR-045, critique R7-C2); `INSERT` is granted per column and
never on identity columns, `owner_user_id` (which defaults to `ctx.user_id`), or any `deleted_*` column, so a caller
cannot supply them or insert a row that is already soft-deleted (critique R6-C3), and for every role, the owning
migrator included, `set_identity` (a `BEFORE INSERT` trigger) overwrites `created_*` and clears `updated_*` and
`deleted_*` (ADR 0056); no
group can write change tables (their triggers do, as `SECURITY DEFINER` functions owned by the migrator with
`SET search_path = pg_catalog`, every name schema-qualified, recording `session_user` as the database role);
`UPDATE` only on the columns above, and `BEFORE UPDATE` triggers fill the `updated_*` and other `deleted_by_*` columns;
another user's row gets the same response as an unknown row, from commands (`NotFoundError`) and auditable views
(`recordHistory` → `[]`). Identity
columns (`generated always as identity`) need no sequence grant. Each table's grants come from its schema module,
so a new table states its grants where it is defined. Schema `USAGE` comes from the same grants and is emitted as a keyed
domain helper object (`domainHelperObjects`, ADR 0055), not only in the migration that creates the schema. `sys` is created by the bootstrap and `sys.schema_migrations` by `migrate()`, so
the `iam` seed migration grants `audit_reader` `USAGE ON SCHEMA sys` and `SELECT ON sys.schema_migrations`.

## Terms

- **Acting user**: the user a request comes from, `ctx.user_id`.
- **Record owner** (row owner): the user a row belongs to, `owner_user_id`. Not the **table owner**, the PostgreSQL
  role that created the table, which is always the tenant migrator.
- **Accessible rows**: the rows the acting user may access; today, rows whose record owner is the acting user. The
  login spec's sharing widens this condition only; the policy names stay.

## Row-level security

Every user-data table: `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and:

| Policy | Command | Roles | Condition |
|---|---|---|---|
| `read_accessible_non_deleted` | `SELECT` | roles granted `select` only (`fin_reader`) | accessible: `owner_user_id = current_setting('ctx.user_id')::uuid`, and `deleted_at IS NULL` |
| `read_accessible_all` | `SELECT` | roles granted `soft-delete` (`fin_writer`) | accessible, soft-deleted rows included (PostgreSQL checks an `UPDATE`'s new row against it, so a deleted filter would refuse every soft delete; the library filters instead) |
| `insert_own` | `INSERT` | roles granted `insert` (`fin_writer`) | `WITH CHECK owner_user_id = current_setting('ctx.user_id')::uuid` (no one creates rows for another user, even with sharing) |
| `update_accessible` | `UPDATE` | roles granted `update` or `soft-delete` (`fin_writer`) | `USING` and `WITH CHECK` accessible |
| `audit_read_every_user` | `SELECT` | `audit_reader` | `true` |

Each user-data table's change table (`fin.expense_changes`) is also forced, with `audit_read_every_user`,
`history_insert` (`INSERT` for `db_migrator`, the trigger owner, `WITH CHECK owner_user_id =
current_setting('ctx.user_id')::uuid`, so a trigger cannot write a change record for another user), and
`read_accessible_changes` (amended 2026-11-04: `SELECT` for roles granted only `select` on the record table,
`fin_reader`, `USING owner_user_id = current_setting('ctx.user_id')::uuid`), which the auditable views use; no service
login can write it. The change tables of reference and system tables do not force row-level security: grants and
the refuse-change trigger protect them (critique R6-C1).

The helpers generate these policies from each table's grants in every domain (spec 012's `chat` tables included), so
no policy names a domain. Policies are permissive and apply only to the roles named, so a role with no matching
policy sees and writes nothing. No policy uses `BYPASSRLS`.

## Connection settings per service (one per login)

URL settings never hold a password (FR-059, ADR 0043); each login's password comes from the file its
`*_PASSWORD_FILE` setting names.

| Service | Settings |
|---|---|
| `platform-db-migrate-app` | `ADMIN_DATABASE_URL` (bootstrap only), `MIGRATOR_DATABASE_URL`; passwords from `SECRETS_DIR` ([cli.md](./cli.md)) |
| `platform-chat-app` (spec 012 uses) | `FIN_READER_DATABASE_URL` + `FIN_READER_DATABASE_PASSWORD_FILE`, `FIN_WRITER_DATABASE_URL` + `FIN_WRITER_DATABASE_PASSWORD_FILE` (+ the `CHAT_` pair in spec 012) |
| `platform-audit-app` | `AUDIT_DATABASE_URL` + `AUDIT_DATABASE_PASSWORD_FILE` |
