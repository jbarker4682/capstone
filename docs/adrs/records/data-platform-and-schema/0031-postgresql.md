# 0031. PostgreSQL as the platform database

- Status: Accepted
- Date: 2026-10-27
- Source: spec 010 (PostgreSQL data platform), Decisions; research R8

## Terms

- **Amazon RDS for PostgreSQL, Aurora PostgreSQL, Identity column, GIN index, A2UI:** see the
  [glossary](../../../glossary.md) (Amazon RDS for PostgreSQL, Aurora PostgreSQL is under RDS).
- **`platform-shared-postgres`, `postgres:17.11-alpine`, Connection URL, Docker, Docker Desktop, Functional test,
  JSONB (`jsonb`), Platform app, Runtime tag (`runtime:*`), Spec (FR, SC, research R):** see the
  [ADR index](../../README.md#terms).
- **Managed service:** see the [Data Platform and Schema terms](../../data-platform-and-schema-000.md#terms).
- **`statement_timeout`:** the PostgreSQL setting that cancels a statement running longer than a set time.
- **pgvector:** a PostgreSQL extension that stores embeddings (lists of numbers standing for a text's meaning) and
  finds the closest ones.

## Context

The agent chat app (spec 011) and later platform apps need to store data: conversations, and documents such as
A2UI messages. The database had to be free to use, run locally in Docker during development, and be offered as a
managed service by the clouds the project may deploy to (AWS and Snowflake), so that moving to the cloud means
changing a connection URL, not the data layer. The database layer got its own spec, before the chat app, so spec 011
stays reviewable and any later platform app can reuse it.

## Decision

- PostgreSQL is the platform database, version 17 (image `postgres:17.11-alpine` in tests).
- Only standard PostgreSQL features that Amazon RDS for PostgreSQL, Aurora PostgreSQL, and Snowflake Postgres all
  offer are used (identity columns, `jsonb`, GIN indexes, `statement_timeout`).
- Only Node code reaches the database, through a platform adapters library (`platform-shared-postgres`, `runtime:node`);
  browsers never connect to it.
- This spec is local only: the database runs in Docker. Cloud deployment, logins, and secrets come in a later spec.

## Consequences

- JSONB stores documents with indexes for queries inside them; pgvector is available later for embeddings.
- Developers need Docker Desktop to run the database's functional tests.
- Version 17 is the newest major every named service offers; moving to a newer major waits until they all do.

## Alternatives considered

- MySQL: GPL license and Oracle ownership; weaker JSON support than JSONB.
- SQLite through `node:sqlite`: fine for local files, but not a managed cloud database.
- DuckDB: an analytics engine, not an application store.
