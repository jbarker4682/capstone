# 0049. Fuzzy matching through a swappable matcher (pg_trgm)

- Status: Accepted; amended by [0055](0055-helper-objects-keyed-and-fingerprinted.md) (the index is in table(), migrate() installs the extension)
- Date: 2026-11-04
- Source: spec 011 owner decisions (research R22; FR-055, FR-061)

## Context

Users need a fuzzy text filter (`like`) that tolerates typos, next to the exact `eq` and `in` and the substring
`contains`. It must keep database paging, totals, keyset cursors, and row-level security working, run on managed
PostgreSQL hosts, and be replaceable later without changing operators, metadata, or results.

## Decision

- `like` uses PostgreSQL's `pg_trgm` (trigram similarity), a contrib module bundled with PostgreSQL and marked
  trusted, created by the migrator in schema `sys` (`CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA sys`), with a GIN
  trigram index on every text dimension.
- The implementation sits behind one `Matcher` interface in the schema helpers
  (`libs/platform/shared/iam-data/src/helpers/matcher.ts`): `name`, `setupSql`, `indexSql`, and `condition`. One line
  selects the matcher. Schema sync writes its setup and indexes; the query engine puts its `condition()` straight into
  the query, so PostgreSQL can use the index.
- One shared test suite runs against whichever matcher is selected.

## Consequences

- Swapping the matcher means a new `Matcher` and changing the selection line; schema sync regenerates the setup and
  indexes. Before go-live migrations are regenerated; after it, replacing indexes in place is part of the schema sync
  upgrade work tracked in the Backlog.
- The trigram index also speeds `contains` (`ILIKE`).
- Similarity uses `pg_trgm`'s default threshold (0.3); matching is by spelling, not meaning.

## Alternatives considered

- `fuzzystrmatch` (Levenshtein, Soundex, Metaphone): bundled and trusted, but no index support, so every match scans
  the table.
- PL/V8 (JavaScript in the database): not bundled, needs a custom image, absent from most managed hosts, and has no
  `require` for packages.
- PL/Python with a fuzzy library: an untrusted language, so superuser-only functions with full server access; absent
  from managed hosts.
- Filtering in the app (for example `fuse.js`): breaks database paging, totals, and cursors.
- Our own SQL function: a slower, weaker `pg_trgm`.
- Wrapping the condition in a database function: simpler to swap in SQL, but a function call hides the operator from
  the planner, so the index is not used.
