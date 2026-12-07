# 0057. The migration job owns the history table and reads the secrets layout

- Status: Accepted; amended by [0062](../cloud-and-delivery/0062-aws-demo-hosting.md) (the layout on AWS comes from SSM Parameter Store);
  the secrets layout superseded by [0089](../security-and-auth/0089-secrets-off-the-file-system.md) (the job reads each secret by name
  through the secret source)
- Date: 2026-11-09
- Source: spec 011 critique R4-C8 (one owner for the history table); tasks T042 (secrets reader and test passwords)
  and T035 (`createTestTenant`); `specs/011-agent-chat-app/contracts/cli.md` (the job's settings); partly supersedes
  [0040](0040-migration-job.md) (history created by the bootstrap) and [0043](../security-and-auth/0043-secrets-injected-as-files.md)
  (the job's steps read `*_PASSWORD_FILE` settings; tests keep passwords in memory)

## Terms

- **Migration job, Tenant, Login, Group role, Trace ID, SSM Parameter Store:** see the [glossary](../../../glossary.md).
- **History table (`sys.schema_migrations`):** the table recording which migration files have run in a tenant
  database.
- **Secrets layout:** the folder named by `SECRETS_DIR`, one file per password: `<dir>/admin` and
  `<dir>/<tenant>/<login>`.
- **Migration lock:** a PostgreSQL lock that keeps two migration runs on one database from overlapping.

## Context

[0040](0040-migration-job.md) had the bootstrap create `sys.schema_migrations`, because a domain's first migration
creates its own schema. The spec 011 critique (R4-C8) found that this gave the table's shape two possible owners: the
bootstrap, and `migrate()`, which reads and writes it. [0043](../security-and-auth/0043-secrets-injected-as-files.md) said every reader,
the migration job's steps included, reads each password from a file named by a `*_PASSWORD_FILE` setting, and that
tests generate passwords in memory. The job turned out to need every login's password (the admin, the migrator, and
one login per group role, a list derived from the domains), and tests needed to connect the way services do.

## Decision

- **History table.** `migrate()` creates `sys.schema_migrations` on its first run, under the migration lock, and
  nothing else creates it. It is keyed by `(domain, version)`, records the run's trace id and the five identity
  facts, and is append-only: a trigger refuses `UPDATE`, `DELETE`, and `TRUNCATE`. The bootstrap creates only the
  `sys` schema, owned by the tenant's migrator, and grants the migrator `CREATE` on the database.
- **The job reads the secrets layout.** The migration job takes one setting, `SECRETS_DIR`, and finds each password at
  `<dir>/admin` or `<dir>/<tenant>/<login>`, the layout its own `secrets-init` writes. Its URL settings still refuse a
  password. Services are unchanged: each reads its own file from a `*_PASSWORD_FILE` setting.
- **Test passwords.** The shared test container's admin password is random per run and kept in memory.
  `createTestTenant` writes each login's random password to a file (mode `0600`) in a temporary folder that `drop()`
  removes, and returns each login's URL and password file, so tests connect the way services do.

## Consequences

- The history table's shape is defined in one place, `migrate()`; the bootstrap only prepares `sys`.
- A real secrets store must give the job its secrets as the `SECRETS_DIR` layout; services keep reading single files.
- A new group role needs no new job setting: the job's logins follow the domains' grants.
- Functional tests exercise `passwordFile`, the same path the services use.
- 2026-11-10, spec 013 ([0062](../cloud-and-delivery/0062-aws-demo-hosting.md)): the SSM parameters mirror the layout
  (`/capstone/demo/secrets/admin`, `/capstone/demo/secrets/demo/<login>`), created by the owner through the job's own
  `secrets-init`; on Lambda `materializeSsmSecrets()` writes them back into this layout at cold start, so the job reads
  `SECRETS_DIR` as it does locally.

## Alternatives considered

- The bootstrap creates the history table (0040's first decision): two places would define its shape.
- One `*_PASSWORD_FILE` setting per login for the job: the set of logins is derived from the domains, so the job's
  settings would change whenever a group is added.
- Passwords only in memory in tests, inside the login URLs: tests would use a connection path that no service uses.
