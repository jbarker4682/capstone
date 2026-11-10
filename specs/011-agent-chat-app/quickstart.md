# Quickstart: validating the data foundations

Amended 2026-10-30 (#90). Prerequisites: Docker Desktop running; `pnpm install` done. Tables:
[data-model.md](./data-model.md); roles and policies: [contracts/roles.md](./contracts/roles.md); commands:
[contracts/cli.md](./contracts/cli.md).

## 1. Automated checks

```bash
pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
pnpm nx run platform-db-migrate-e2e:e2e --skip-nx-cache   # build output: install against a throwaway server
```

Expected: all pass. Each domain library's `schema-sync` target keeps its migrations and `erd.md` current (US5): run
`pnpm nx affected -t schema-sync` by hand before committing and verify `git status` shows no uncommitted changes (the
pre-commit hook enforcing this on commit is #108). The functional suites of
`platform-shared-iam-data` and `platform-shared-fin-data` create a tenant per file with `createTestTenant` and
connect as service logins, covering US2 (isolation), US3 (identity and history), and the operations;
`platform-audit-app`'s covers US4; `platform-shared-postgres`'s covers the bootstrap, `withSettings`, `run`, and
the migration lock (FR-029).

Steps marked **Owner step** use a password file; agents run only the commands and check exit codes and `git status`,
since agents never read secrets (constitution, critique R6-C16).

## 2. Install a local tenant (US1)

```bash
pnpm nx run platform-db-migrate-app:db-up        # generates local secrets (gitignored), then PostgreSQL 17 on ${CAPSTONE_DB_PORT:-5432} (default 5432)
pnpm nx run platform-db-migrate-app:db-install   # build, bootstrap tenant "local", apply iam then fin
pnpm nx run platform-db-migrate-app:db-install   # again: prints "exists" and "nothing to apply"
pnpm nx run platform-db-migrate-app:db-seed      # sample expenses for the local user
```

**Owner step.** Check with `psql` as the admin (URL in the app README; the password is in
`apps/platform/db-migrate/app/.local/secrets/admin`, never in the repo, ADR 0043):

- `\dn` in database `local`: `iam`, `fin`, `sys` (and an empty `public`).
- `SELECT domain, version, name FROM sys.schema_migrations ORDER BY domain, version;` lists both domains.
- `\du`: `local_migrator`, `local_fin_reader`, `local_fin_writer`, `local_audit_reader`, none superuser or `BYPASSRLS`.
- `git status` shows nothing under `.local/`: the generated secrets are ignored.

## 3. Isolation by hand (US2)

**Owner step.** As `local_fin_reader`, without setting a context: `SELECT * FROM fin.expenses;` fails (no `ctx.user_id`). Inside a
transaction with `SELECT set_config('ctx.user_id', '<another uuid>', true);`, the same query returns no rows. As
`local_fin_reader`, `INSERT INTO fin.expenses …` is refused; as any login, `DELETE FROM fin.expenses` is refused.

## 4. Audit export (US4)

**Owner step** (the export reads the audit login's password file).

```bash
pnpm nx run platform-audit-app:build
AUDIT_DATABASE_URL=postgres://local_audit_reader@localhost:5432/local \
  AUDIT_DATABASE_PASSWORD_FILE=apps/platform/db-migrate/app/.local/secrets/local/audit_reader \
  node dist/apps/platform/audit/app/main.js export --user <local user id>
```

Expected: JSON listing the seeded expenses with identity fields; an expense added through the library also shows its
change record with the trace id used.

## 5. Change a schema (US5)

Add a column with metadata to `libs/platform/shared/fin-data/src/schema/expenses.ts`, then:

```bash
pnpm nx run platform-shared-fin-data:schema-sync      # writes 000N_add_<column>_column_to_fin_expenses_table.sql and erd.md
pnpm nx run platform-shared-fin-data:schema-sync      # again: up to date, nothing written
pnpm nx run platform-db-migrate-app:db-install        # applies the new migration; existing rows kept
```
