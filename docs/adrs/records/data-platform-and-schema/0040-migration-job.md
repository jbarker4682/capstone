# 0040. Migrations are applied by a dedicated job

- Status: Accepted; partly superseded by [0057](0057-migration-job-history-and-secrets-layout.md) (`migrate()` creates the history table)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R20

## Terms

- **Migration job (`platform-db-migrate-app`), Migration, `bootstrap`, `migrate`, `install`, Tenant, Migrator login:**
  see the [glossary](../../../glossary.md) (`bootstrap`, `migrate`, `install` is under Job command; Migrator login is
  under Tenant login).
- **`migrate()`, `sys.schema_migrations`, Admin URL, Bin, CLI (command-line interface), Domain library, Least
  privilege, Migrator, Spec (FR, SC, research R), Supersede, Target (Nx):** see the
  [ADR index](../../README.md#terms).
- **Init container:** a container that runs to completion before an application's main containers start.

## Context

Spec 011 first gave `platform-chat-app` a `migrate` command, so a running service held a login able to change
tables, and one app ran migrations for tables that are not its own. With domain libraries owning their migrations
(ADR 0035, 0037), something still has to run them.

## Decision

- `platform-db-migrate-app` is a CLI job: `bootstrap` (create a tenant's database and logins, with the admin URL),
  `migrate` (apply each domain library's migrations in dependency order with the tenant's migrator login), and
  `install` (both). It depends on the domain libraries and owns none of their tables.
- Running services never hold the migrator login.
- History is one table, `sys.schema_migrations`, keyed by `(domain, version)`, created by the bootstrap, because a
  domain's first migration creates its own schema.

## Consequences

- Least privilege: services can only read and write rows.
- Deploys run the job before services start (an init container or deploy step later).
- Local development and e2e run `install`; the local database targets move to the job's project.

## Alternatives considered

- A `migrate` command in each service: services hold table-changing logins.
- Migrations at service start-up: the same, plus races between replicas.
- A tool bin: tools may not import runtime libraries, and the job ships to production.
