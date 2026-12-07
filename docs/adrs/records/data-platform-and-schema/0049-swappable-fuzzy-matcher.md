# 0049. Fuzzy matching through a swappable matcher (pg_trgm)

- Status: Accepted; amended by [0055](0055-helper-objects-keyed-and-fingerprinted.md) (the index is in table(), migrate() installs the extension); amended by [0096](0096-word-similarity-fuzzy-matching.md) (word similarity %> and transaction-local 0.45 threshold via Matcher.prepare); amended by [0099](0099-opt-in-fuzzy-search-indexes.md) (the index, the USAGE on sys and `like` only on columns marked searchable)
- Date: 2026-11-04
- Source: spec 011 owner decisions (research R22; FR-055, FR-061)

## Terms

- **`pg_trgm`, trigram, GIN index, similarity, word similarity:** see the [glossary](../../../glossary.md); this record
  chose similarity, and [0096](0096-word-similarity-fuzzy-matching.md) moved to word similarity.
- **Matcher (`Matcher`), transaction-local GUC:** see the [glossary](../../../glossary.md).
- **Keyset cursor, RLS (row-level security), schema-sync:** see the [glossary](../../../glossary.md).
- **Contrib module, trusted extension:** an extension shipped with PostgreSQL itself; a trusted one may be installed
  by a role that is not a superuser, given the `CREATE` privilege on the database.
- **Superuser:** a PostgreSQL role that passes every permission check.
- **Managed PostgreSQL host:** a cloud service that runs PostgreSQL for you, such as Amazon RDS, and decides which
  extensions it offers.
- **`ILIKE`:** PostgreSQL's case-insensitive `LIKE`, the operator behind the `contains` filter.
- **`fuzzystrmatch` (Levenshtein, Soundex, Metaphone):** a bundled extension with edit-distance and sound-alike
  functions.
- **PL/V8, PL/Python, untrusted language:** languages for writing database functions in JavaScript and Python; an
  untrusted one runs with the server's full rights, so only a superuser may create its functions.
- **`fuse.js`:** a JavaScript fuzzy-search library, which filters rows in the app.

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
- Similarity uses `pg_trgm`'s default threshold (0.3); matching is by spelling, not meaning. Amended by
  [0096](0096-word-similarity-fuzzy-matching.md): `like` now uses word similarity (`%>`), with
  `pg_trgm.word_similarity_threshold` pinned to 0.45 per transaction via `Matcher.prepare`.
- 2026-12-02, #366: amended by [0099](0099-opt-in-fuzzy-search-indexes.md). The index is no longer on every text
  dimension: only on columns marked `searchable: true`, which also decide the readers' `USAGE` on `sys` and where the
  metadata offers `like`. Three columns are marked.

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
