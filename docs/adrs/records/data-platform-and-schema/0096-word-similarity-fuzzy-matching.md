# 0096. Fuzzy matching by word similarity, with a pinned threshold

- Status: Accepted
- Date: 2026-12-01
- Source: issue "pgTrgmMatcher: match by word similarity so typos in multi-word descriptions match" (#145), from the
  spec 011 critique (round 11, R11-C22); agreed by Claude and Gemini in
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/` (turns 26-35) and approved by the owner; built as
  Unit 5 of "Batch E: schema and database" (#198), plan
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/33-gemini.md` (private `capstone-governance-logs` archive) as amended by
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/35-gemini.md` (private `capstone-governance-logs` archive); amends
  [0049](0049-swappable-fuzzy-matcher.md)

## Terms

- **`pg_trgm`, trigram, GIN index:** see the [glossary](../../../glossary.md); in short, `pg_trgm` compares text by its
  three-letter pieces (trigrams), and a GIN index lists, for each trigram, the rows that hold it.
- **Similarity, word similarity, strict word similarity:** see the [glossary](../../../glossary.md); similarity (`%`)
  compares the whole term with the whole text, word similarity (`<%`, `%>`) compares the term with the best-matching
  run of words in the text, and strict word similarity (`<<%`, `%>>`) with whole words only.
- **Threshold:** the score at or above which a `pg_trgm` operator counts two texts as matching; each operator reads its
  own setting (`pg_trgm.similarity_threshold`, `pg_trgm.word_similarity_threshold`,
  `pg_trgm.strict_word_similarity_threshold`).
- **Commutator:** the same operator with its two sides swapped: `column %> term` means `term <% column`.
- **Matcher (`Matcher`), transaction-local GUC:** see the [glossary](../../../glossary.md).
- **Round trip:** one statement sent to the database and its answer.

## Context

- ADR 0049's matcher used similarity (`%`) at `pg_trgm`'s default threshold (0.3). Similarity divides the trigrams two
  texts share by all the trigrams of both, so a long text dilutes a short term: `grocries` against
  `Weekly groceries at Costco` scores 7/29 (0.24) and misses, while against `Groceries` alone it matches. The shared
  matcher suite stored one-word values only, so it passed (spec 011 critique, R11-C22).
- The threshold was the server's setting: nothing in the code chose it.

## Decision

- `pgTrgmMatcher.condition` is `<column> OPERATOR(sys.%>) <term>`: word similarity, the commutator of `<%`, with the
  column on the left, where the existing GIN trigram index (`sys.gin_trgm_ops`) serves it. No index or migration
  changes.
- The threshold is pinned at 0.45 (`pg_trgm.word_similarity_threshold`) for the caller's transaction only, by a new
  optional `Matcher.prepare(tx)`, which runs `set_config(..., true)`. A matcher that needs no setting leaves `prepare`
  out; callers run `matcher.prepare?.(tx)` and never name `pg_trgm`.
- `platform-shared-fin-data`'s `prepareFilters(tx, filters)` runs it when a query has a `like` filter, after the query
  is checked and before its SQL, in `listDataset` and `summarizeDataset`; a query without `like` costs no extra round
  trip.
- 0.45 sits just under the score of one wrong letter in the middle of a 7-letter word (5/11, 0.455). One wrong letter
  in an 8-letter word scores at least 0.5, `Fod` against `Food` 0.5, `Grocerys` against `Groceries` 0.667, and
  `grocries` against `Weekly groceries at Costco` 7/12 (0.583); an unrelated word scores near 0.
- The shared matcher suite runs every query in a transaction that first runs the matcher's `prepare`, and stores each
  word also inside a longer value: one wrong letter matches both, and an unrelated word matches neither.

## Consequences

- A typo in one word of a long description matches, as #145 asked.
- A short term acts as a word prefix: word similarity scores the term against part of the text, so `gro` (3 of its 4
  trigrams) matches every description with a word starting with "gro", and a single letter every word starting with it.
- A `like` query costs one more statement (`SELECT set_config(...)`) in its transaction.
- Code that runs `matcher.condition` without `prepare`, or outside a transaction, falls back to the server's default
  (0.6), so fewer rows match; the matcher suite and the install test run it as callers must.
- The GIN index serves `%>`; the suite's index test checks that the planner still chooses it.
- Changing the threshold is one constant in `libs/platform/shared/iam-data/src/helpers/matcher.ts`; the matcher suite
  and the dataset tests pin the behavior it gives.

## Alternatives considered

- Similarity (`%`) at 0.3, as before: misses a typo in one word of a long description (`grocries` against
  `Weekly groceries at Costco`, 0.24).
- Word similarity at the server's default (0.6): `Fod` against `Food` (0.5) and one wrong letter in the middle of an
  8-letter word (0.5) stop matching, and the server's setting, not the code, decides what matches.
- Strict word similarity (`%>>`) at its default (0.5): compares whole words only, so `Grocerys` against `Groceries`
  scores 6/13 (0.46) and misses.
