# 0035. One schema module per data domain is the source of truth

- Status: Accepted; partly superseded by [0046](0046-schema-sync-names-migrations.md) (schema sync and migration names); refined by [0048](0048-column-roles-and-value-resolution.md) (column roles and value resolution); amended by [0055](0055-helper-objects-keyed-and-fingerprinted.md) (generated helper objects; checked hand-written SQL)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R16, R20; owner review of Phase 3's plan

## Terms

- **Drizzle ORM, drizzle-kit, Migration, Row-level security, Change table, Soft delete:** see the
  [glossary](../../../glossary.md) (Row-level security is under RLS (row-level security); Change table is under Change
  table, change event).
- **`migrate()`, `platform-shared-postgres`, Domain library, Entry point, ERD (entity-relationship diagram), Schema
  module, Spec (FR, SC, research R), Supersede:** see the [ADR index](../../README.md#terms).
- **`tools-schema`, `schema-generate`, `schema-check`, Column metadata:** see the
  [Data Platform and Schema terms](../../data-platform-and-schema-000.md#terms).
- **Data domain:** one business area of the data, with its own tables and its own data library.

## Context

Spec 011 first planned hand-written SQL migrations per app (ADR 0032) and, for the model's tools, a hand-kept
registry of datasets and columns. The owner rejected keeping the same facts in several places: tables, the metadata
the model's tools read, validation rules, and diagrams would drift apart, and every new table would need edits in
many files. The project's aim is configuration and convention over tightly coupled code.

## Decision

- Each data domain is one TypeScript schema module, written with Drizzle ORM's schema builder (0.45.x) and our own
  helpers (`platform-shared-iam-data/schema`). It is the only source of the domain's tables, keys, indexes, grants,
  row-level security policies, change tables (with each event's trace), column metadata (labels, display kinds,
  what may be filtered, sorted, grouped, aggregated, field constraints, possible personal data), and value schemas.
- Migrations are generated from the module by drizzle-kit as plain, forward-only SQL files in the domain library and
  applied by our `migrate()`; SQL the module cannot express goes in generated empty migrations written by hand.
- The ERD (Mermaid) is generated from the module. `tools-schema`'s `schema-generate` writes both; `schema-check`
  fails lint when either is stale.
- Queries are built with Drizzle's query builder from schema identifiers only, and run through one
  `platform-shared-postgres` entry point that accepts only Drizzle query objects; raw SQL text is still never accepted.
- This partly supersedes ADR 0032: data access stays behind our own `platform-shared-postgres` interface, but
  migrations are generated, owned by domain libraries, and applied by a job (ADR 0040).

## Consequences

- A new table gets identity columns, soft delete, grants, policies, and its change table from the helpers, with no
  extra code; a table definition missing them does not type-check.
- New dependencies: `drizzle-orm`, `drizzle-zod`, `drizzle-kit` (tooling only).
- drizzle-kit writes schema-qualified names; with domain schemas (ADR 0037) that is correct, and nothing names
  `public`.
- Moving to Drizzle 1.0 later needs a check of its migration folder layout.

## Alternatives considered

- Prisma schema with a custom generator: metadata only in comments; heavy runtime client.
- Atlas (HCL): strong migration linting, but not TypeScript and no place for exposure metadata.
- DBML: diagrams and SQL, weak migrations, metadata only as notes.
- Our own schema builder: full control, but we would own schema diffing for migrations.
- Hand-kept registry beside hand-written SQL (the first plan): two sources that drift.
