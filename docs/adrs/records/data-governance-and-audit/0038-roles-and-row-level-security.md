# 0038. Least-privilege logins and row-level security

- Status: Accepted; partly superseded by [0056](0056-records-updated-in-place.md) (updates on dimension and measure columns); amended by [0070](0070-unit-of-work-orchestrator.md) (role names; orchestrator groups, the one exception to one group per login) and [0073](0073-dependent-domains-declare-their-reads.md) (the platform groups belong to platform-shared-postgres)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R20; `specs/011-agent-chat-app/contracts/roles.md`

## Terms

- **Group role, login, tenant login, platform group, RLS (row-level security):** see the [glossary](../../../glossary.md).
- **`BYPASSRLS`:** a role attribute that skips every row-level security policy.
- **`SECURITY DEFINER`:** a function that runs with its owner's privileges instead of the caller's.
- **Pooler:** a service that shares a few database connections among many clients (PgBouncer, RDS Proxy).

## Context

Owner scoping existed only in application code: every query had to remember `WHERE owner = …`. Spec 012 adds
queries built from model-chosen arguments, so a single forgotten filter or compiler bug could expose another user's
data. Tests and local runs connected as a superuser, which bypasses every database check.

## Decision

- Group roles (no login) hold privileges: `db_migrator`, `fin_reader`, `fin_writer`, `audit_reader` (spec 012 adds
  `chat_app`). Each tenant has one login per service, a member of one group; only a tenant's logins may connect to its
  database. A bootstrap (`bootstrapTenant`) creates them; their passwords come from the secrets store (ADR 0043).
- Least privilege, granted from each schema module: no login may delete or truncate; no login may write change
  tables (their `SECURITY DEFINER` triggers do); updates only on soft-delete columns; no application login is a
  superuser or has `BYPASSRLS`; only the migrator owns tables.
- Every user-data table has row-level security enabled and forced, one policy per command, limited to the request
  context's user (`ctx.user_id`); the audit login has its own read-all policy instead of bypassing row-level
  security.
- Tests connect as the service logins (`createTestTenant`).

## Consequences

- A query that forgets its owner filter returns only the current user's rows; a write for another user is refused by
  the database.
- Every unit of work needs a request context (`withDataContext`), set per transaction so pooled connections never
  carry it over.
- The login spec extends the policies with a grants check; nothing else changes.
- Each service gets one database URL per login it uses.
- Connections grow with tenants × logins × instances × pool size; for example, 100 tenants × 3 logins × 3 instances ×
  10 = 9,000. The deployment spec chooses a pooler (PgBouncer or RDS Proxy pool by database and login) and the pool
  sizes.

## Alternatives considered

- Application-level scoping only: one forgotten filter leaks data.
- `BYPASSRLS` for the audit reader: simpler, but one login would sit outside every policy.
- Roles created by migrations: needs the migrator to create server-wide roles; the bootstrap keeps that privilege
  with the admin.
- One login per tenant that switches with `SET LOCAL ROLE`: fewer pools, but a login must be a member of every role it
  switches to, so the model path's login could become `fin_writer`. Separate logins keep the read-only path unable to
  write, at the database level.
