# Multi-tenant data and row-level security

Why the data layer is one PostgreSQL database per tenant, a schema declared as code, row-level security per user, a
unit-of-work orchestrator for writes that span domains, and an audit trail on every row. For architects and senior
engineers.

---

## Problem

- **Tenancy (ADR 0036).** The system is built once per tenant, and generated migrations name schemas, so the tenancy
  model had to be chosen.
- **One source for the schema (ADR 0035).** The first plan kept the same facts in several places (hand-written SQL, a
  hand-kept registry of datasets and columns for the model's tools, validation rules, diagrams); they would drift.
- **Owner scoping (ADR 0038).** It existed only in application code. With queries built from model-chosen arguments,
  one forgotten filter or compiler bug could expose another user's data.
- **Writes across domains (ADR 0070).** Making a form submit atomic across `fin.expenses` and `chat.turn_events` had
  granted the finance writer an `INSERT` on a chat table, which coupled the two domains.
- **History (ADR 0034).** Early designs trimmed values before storage, hard-deleted conversations and stored rows with
  no link to their log lines, while any record must be traceable to who did what, when, and with what result.

---

## Chosen architecture

- **One database per tenant (ADR 0036).** Each tenant is its own PostgreSQL database. A process receives its tenant
  only through its connection URL, and no migration or query names a database. Tenants share no tables, and restore,
  encryption and data residency are possible per tenant. Costs: one connection pool per tenant database, migrations
  run once per tenant, and cross-tenant reporting needs a separate analytics copy.
- **Schema as code (ADR 0035).** Each domain (`iam`, `fin`, `chat`) has its own PostgreSQL schema and one TypeScript
  schema module, the only source of its tables, keys, indexes, grants, row-level security policies, change tables and
  column metadata. `tools-schema` generates the forward-only SQL migrations and the ERD from it; developers never
  edit a migration file by hand, and the migration job applies them with a migrator login no running service holds.
- **Row-level security per user (ADR 0038).** Privileges belong to group roles that cannot sign in; each tenant has
  one login per service, a member of one group, and no application login is a superuser or has `BYPASSRLS`. Every
  user-data table has row-level security enabled and forced, limited to the request context's user, which is set per
  transaction. A query that forgets its owner filter returns only that user's rows, and a write for another is refused.
- **Unit-of-work orchestrator (ADR 0070).** A write across domains runs as one transaction through `withUnitOfWork` on
  the one orchestrator login of that domain set, the only exception to one group per login. It holds no table
  privileges of its own: for each operation it switches to that domain's writer group with `SET LOCAL ROLE`, then back
  to none. `fin` and `chat` hold no grants on each other's tables, and the operations commit or roll back together.
- **Audit trail on every row (ADR 0034, ADR 0039).** Every row records when it was created and by which user, app, app
  version and database role, filled by the database from the request context, never by the caller. Removal is a soft
  delete; nothing stored is trimmed or hard-deleted. A trigger writes each create, update or soft delete to the record
  table's append-only change table in the same transaction, with the event's trace id, the link to the log store.

The status of each of these items is in the [competency register](../competencies.md#4-data).

---

## Rejected alternatives

- Tenancy ([0036](../adrs/records/data-platform-and-schema/0036-database-per-tenant.md)): **schema per tenant**
  (catalog growth past thousands of schemas, whole-database restore only, silent leaks from a wrong schema search
  path); **shared tables with a tenant column and row-level security** (weakest isolation, no per-tenant restore).
- Schema ([0035](../adrs/records/data-platform-and-schema/0035-schema-as-code.md)): **a hand-kept registry beside
  hand-written SQL**, the first plan (two sources that drift); **Prisma, Atlas, DBML** (metadata only in comments or
  notes, or not TypeScript); **our own schema builder** (we would own schema diffing for migrations).
- Access ([0038](../adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md)): **application-level
  scoping only** (one forgotten filter leaks data); **`BYPASSRLS` for the audit reader** (one login would sit outside
  every policy); **one login per tenant that switches roles** (the model path's login could become a writer).
- Cross-domain writes ([0070](../adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)):
  **granting the finance writer group `INSERT` on `chat.turn_events`** (couples `fin` and `chat`); **one orchestrator
  per workflow** (duplicate logins and secrets when two workflows bridge the same domains).
- Audit ([0034](../adrs/records/data-governance-and-audit/0034-audit-standard.md)): **leaving audit to a later spec**
  (data recorded without the fields cannot be audited later); **operational logs in PostgreSQL** (volume and
  retention churn in the application database).

---

## Evidence and ADRs

- Topic entries, with each thread's current rule: [Data Platform and Schema](../adrs/data-platform-and-schema-000.md),
  [Data Governance and Audit](../adrs/data-governance-and-audit-000.md).
- Records: [0036, one database per tenant](../adrs/records/data-platform-and-schema/0036-database-per-tenant.md),
  [0035, schema as code](../adrs/records/data-platform-and-schema/0035-schema-as-code.md),
  [0038, roles and row-level security](../adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md),
  [0070, unit-of-work orchestrator](../adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md),
  [0034, audit standard](../adrs/records/data-governance-and-audit/0034-audit-standard.md),
  [0039, row identity and history](../adrs/records/data-governance-and-audit/0039-identity-history-and-log-links.md).
- Architecture: [tables in a tenant database](../architecture/agent-chat.md#tables-in-a-tenant-database),
  [audit standard](../architecture/audit-standard.md).
- Projects: [platform-shared-postgres](../../libs/platform/shared/postgres/README.md),
  [platform-shared-iam-data](../../libs/platform/shared/iam-data/README.md),
  [platform-shared-fin-data](../../libs/platform/shared/fin-data/README.md),
  [platform-shared-chat-data](../../libs/platform/shared/chat-data/README.md),
  [platform-db-migrate-app](../../apps/platform/db-migrate/app/README.md), [tools-schema](../../tools/schema/README.md).

---

Shared repository concepts are defined in the [glossary](../glossary.md) and data-governance terms in
[Audit standard](../architecture/audit-standard.md#terms).
