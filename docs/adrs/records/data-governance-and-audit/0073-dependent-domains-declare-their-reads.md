# 0073. Dependent domains declare their reads; the platform groups belong to platform-shared-postgres

- Status: Accepted
- Date: 2026-11-17
- Source: issue #231, plan P1b
  (`.agents/plans/issue-231-unit-of-work-orchestrator/231-p1b-domain-reads-and-platform-groups.md`), approved by the
  owner; amends [0037](../data-platform-and-schema/0037-domain-schemas.md) and [0038](0038-roles-and-row-level-security.md)

## Terms

- **Group role, login, tenant, migration, migration job, schema-sync, rds_superuser:** see the
  [glossary](../../../glossary.md).
- **Platform group, read declaration:** see the [glossary](../../../glossary.md); this record introduces both.
- **Domain:** one business area with its own PostgreSQL schema and library (`iam`, `fin`, `chat`;
  [0037](../data-platform-and-schema/0037-domain-schemas.md)). A domain's **dependencies** (`dependsOn`) are the domains it may refer to; every
  dependency points toward `iam`.
- **Grant:** a privilege given to a role. A **column grant** allows `SELECT` on named columns only. **`USAGE`** on a
  schema lets a role look up the objects in it; a table grant is useless without it.
- **Helper objects:** the keyed SQL the schema helpers generate and schema sync writes into a domain's migrations
  (triggers, grants, policies; [0055](../data-platform-and-schema/0055-helper-objects-keyed-and-fingerprinted.md)).
- **`sys`:** the schema no domain owns: the bootstrap creates it, owned by the tenant's migrator login; it holds the
  migration history (`sys.schema_migrations`) and the matcher's extension.
- **Context check:** `withDataContext` (`platform-shared-iam-data`) reads `iam.users` and `iam.apps` to confirm the
  request's user and app exist before any work runs, so every group that opens a request context needs those reads.
- **Bootstrap (`bootstrapTenant`):** creates a tenant's database, group roles, logins and `sys`, run by an admin
  login (on AWS the RDS master user, an `rds_superuser`).

## Context

`iam`'s tables (`users`, `user_profiles`, `apps`) granted column reads to `fin_rdr_grp`, `fin_wrtr_grp` and
`chat_wrtr_grp` by name, with those names as constants in `iam`'s schema module. A dependency named its dependents:
each new domain that opens a request context, or shows user names, had to edit `iam` and regenerate its migrations.
Spec 011 recorded this as "a temporary departure from ADR 0037's dependency direction"
(`specs/011-agent-chat-app/plan.md:238`) and planned to replace it in spec 012 with an `iam`-owned `iam_reader`
group inherited by the service groups (`specs/011-agent-chat-app/contracts/roles.md:66-70`); spec 012 instead added
chat's group to the same grants.

`iam`'s seed migration (`0001_seed_users_profiles_and_apps.sql`) also granted the audit group `USAGE` on `sys` and
`SELECT` on `sys.schema_migrations`, though `iam` does not own `sys`: the bootstrap creates it and `migrate()` creates
the history table. And `platform-shared-iam-data` defined the two groups no domain owns (`AUDIT_READER`,
`DB_MIGRATOR`), while the bootstrap created only the migrator group and the groups its caller passed, so whether a
tenant had the audit group depended on the caller's list.

## Decision

1. **A dependent domain declares its reads.**
   - `domain(name, { dependsOn, reads })`: `reads` maps a group of the domain's own to `TableRead[]`
     (`{ table, select: [column keys] }`), the columns that group reads from tables of the domains in `dependsOn`.
   - The domain that owns the tables publishes the column lists and names no other domain's group. `iam` exports
     `CONTEXT_READS` (`users` `id`, `kind`, `deleted_at`; `apps` `id`, `deleted_at`: what the context check reads)
     and `USER_NAME_READS` (`user_profiles` `user_id`, `display_name`: what a user column's shown value reads).
   - `domainHelperObjects` adds `readHelperObjects(group, reads)` for each entry: one column grant per column, `USAGE`
     on the read table's schema, and `USAGE` on `sys` when the matcher indexes that table. The GRANTs therefore land
     in the reading domain's migrations. The migration job runs every domain's migrations as the tenant's one migrator
     login, which owns every table, so it may grant on `iam`'s.
   - `domainHelperObjects` refuses (`TypeError`) a read of a table whose domain is not in `dependsOn`, and tables of
     more than one domain.
   - Today `fin` declares `CONTEXT_READS` and `USER_NAME_READS` for `fin_rdr_grp` and `fin_wrtr_grp`, and `chat`
     declares `CONTEXT_READS` for `chat_wrtr_grp`. `iam`'s own tables grant only `audit_rdr_grp`.
2. **The platform groups belong to platform-shared-postgres.**
   - `db_mgrtr_grp` (`DB_MIGRATOR_GROUP`) and `audit_rdr_grp` (`AUDIT_READER`) are defined in
     `platform-shared-postgres`, beside the code that creates `sys`; `platform-shared-iam-data` no longer exports them.
   - Every bootstrap creates both, whatever groups its caller passes; a login is still created only for each group the
     caller passes.
   - `migrate()` grants `audit_rdr_grp` `USAGE` on `sys` and `SELECT` on `sys.schema_migrations` in the step that
     creates the history table, running as the migrator, which owns `sys`. `iam`'s seed migration no longer grants
     on `sys`.

## Consequences

- Every group's privileges in the catalog are the same as before; only which migration (or `migrate()`) holds each
  GRANT changed. The migrations were regenerated once before go-live to move them.
- A new domain that reads `iam` edits only itself: it lists `iam`'s published reads in its `reads`. `iam` never
  revokes a grant a dependent declares, since schema sync compares only a domain's own recorded objects.
- `iamDomain.groups` becomes `['audit_rdr_grp']`; `fin`'s and `chat`'s groups and the tenant's group list
  (`groupsOf`, the union) are unchanged.
- Removing or renaming an `iam` column a dependent reads needs that dependent's `reads` updated first: the dependent's
  helpers refuse a read of a column the table no longer has.
- tools-schema names a helpers-only migration after the changed objects' tables, else their schemas
  (`tools/schema/src/sync.ts:93-99`), so a `fin` migration holding only a new read grant would be named after `iam`
  (`update_iam_schema_helpers`): misleading, not refused. Backlog.
- `users.kind` stays in `CONTEXT_READS` though the context check reads only `id` and `deleted_at`, so this change
  grants nothing new and revokes nothing; narrowing it is a one-line change.
- A test that runs `migrate()` on a server where no bootstrap ran creates `audit_rdr_grp` first, as the bootstrap
  would.

## Alternatives considered

- **`iam` names its readers (the old way):** `iam` knows every dependent, and each new domain edits `iam` and its
  migrations.
- **An `iam`-owned `iam_reader` group, with membership granted into each service group** (`GRANT iam_reader TO
  fin_rdr_grp, ...`, as spec 011 planned): a migration run by the migrator cannot grant membership in a server-wide
  group; only an admin holding `ADMIN` on the group can, so the bootstrap would have to know each domain's reads. And
  every dependent would get the same columns, though `chat` shows no user names.
- **A tools-schema check that a domain's helper object keys stay within its own schemas or its dependencies:** the
  `domainHelperObjects` refusal already covers reads, where they are declared.
- **The `sys` grants in `bootstrapTenant`:** the RDS admin that runs the bootstrap does not own `sys` and holds the
  migrator only `WITH INHERIT FALSE, SET TRUE`, so as itself it has none of the migrator's rights there. PostgreSQL
  lets a non-owner grant only privileges it holds with grant option: with none at all the GRANT fails, otherwise it
  warns and grants only those (https://www.postgresql.org/docs/17/sql-grant.html, Notes). The migrator owns `sys`, so
  its grant always takes effect.
