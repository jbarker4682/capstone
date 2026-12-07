# 0037. One schema per domain, references point toward identity

- Status: Accepted; refined by [0048](0048-column-roles-and-value-resolution.md) (the audit identity user columns are foreign keys to `iam.users`); amended by [0073](../data-governance-and-audit/0073-dependent-domains-declare-their-reads.md) (a dependent domain grants on its dependencies' tables from its own module)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R20

## Terms

- **Domain:** one business area (identity, finance, chat) with its own PostgreSQL schema and data library.
- **Schema:** a named folder of tables inside one database, such as `iam` or `fin`.
- **Foreign key:** a column whose value must match a row of another table, checked by the database.
- **Migration, tenant, read declaration:** see the [glossary](../../../glossary.md).

## Context

A tenant database holds several domains (identity, finance, later chat and invoices). Their tables need clear
ownership, migrations that hold a domain's related changes together, and rules for how domains may refer to each
other so that one domain can change without breaking another.

## Decision

- One schema per domain, named with 3–4 characters: `iam` (users, apps), `fin` (finance), `chat` (spec 012); `sys`
  holds the migration history, keyed by domain; `public` stays empty.
- Each domain's schema module, migrations, and data access live in one library (`platform-shared-<domain>-data`).
- References: foreign keys freely inside a domain; nothing at all between peer business domains (no column, foreign
  key, or relationship table; they connect only through traces, the trace ids on change rows, ADR 0039); every
  domain may refer to `iam`: the record owner by foreign key, the audit identity columns as plain values.
- Dependencies point toward `iam`; the migration job applies `iam` first.

## Consequences

- A domain's migrations hold only its own tables; one domain never sees another's history.
- Privileges are granted per schema and table from each module.
- A peer domain can later move to its own database by turning only its `iam` foreign key into a plain id.
- `iam.users.id` is a public contract: its type and meaning cannot change.

## Alternatives considered

- All tables in `public`: no ownership boundaries, privileges per table only.
- Foreign keys between any domains (first proposed, withdrawn): couples peer domains, e.g. finance would need chat's
  tables to exist.
- Relationship tables for every cross-domain reference: still coupled through their own foreign keys, and an extra
  join on every row-level security check.
- Plain ids everywhere (no foreign keys to `iam`): fully decoupled, but the record owner is a business relationship
  worth enforcing.
