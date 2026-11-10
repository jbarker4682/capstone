# 0036. One database per tenant

- Status: Accepted
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R16

## Context

A later installer must build the system for each tenant (one customer installation). Spec 011 first required that no
migration name a database or schema, to leave the tenancy model open. Generated migrations (ADR 0035) name schemas,
so the model had to be chosen.

## Decision

Each tenant is its own PostgreSQL database. The process that runs the work receives the tenant only through its
connection URL; no migration or query names a database. Inside a tenant database, users are separated by row-level
security (ADR 0038).

## Consequences

- Strongest isolation short of separate servers: no shared tables or `search_path` between tenants.
- Per-tenant restore, encryption, and data residency are possible; a tenant moves to another server or region by
  changing its URL; a failed migration affects one tenant, and rollouts can go tenant by tenant.
- One connection pool per tenant database: a connection pooler is needed early as tenants grow.
- Cross-tenant reporting needs a separate analytics copy.
- Migrations run once per tenant (the migration job, ADR 0040).
- A process serves one tenant: it gets that tenant's database URLs at start, and there is no per-request tenant
  routing. Serving many tenants from one process would need a connection manager keyed by the authenticated tenant;
  that is decided with the login and deployment specs.

## Alternatives considered

- Schema per tenant: lighter for a few tenants, but catalog growth past thousands of schemas, whole-database restore
  only, and silent cross-tenant leaks from a wrong `search_path`.
- Shared tables with a tenant column and row-level security: lowest upkeep, weakest isolation, no per-tenant restore
  or residency.
