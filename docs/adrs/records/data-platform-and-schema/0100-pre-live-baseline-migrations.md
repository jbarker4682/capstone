# 0100. Pre-live baseline migrations, built from each domain's current schema

- Status: Accepted
- Date: 2026-12-02
- Source: issue "A per-tenant go-live flag replaces the go-live date" (#366), its item "settle the pre-live migration
  squash and the go-live snapshot"; agreed by Claude and Gemini in
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/` (turns 75-78) and approved by the owner; built
  as the last unit of "Batch E: schema and database" (#198), plan
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/77-gemini.md` (private `capstone-governance-logs` archive); amends
  [0095](../data-governance-and-audit/0095-per-tenant-go-live-flag.md)

## Terms

- **Baseline migration (squash), go-live record:** see the [glossary](../../../glossary.md); in short, a domain's
  pre-live migrations replaced by a fresh set written from its current schema, and the row that marks a tenant live.
- **Schema sync, `schema add-sql`, `tables.json`:** `tools-schema`'s commands that write a domain's next migration
  from its schema code, and its next migration from hand-written SQL (seed rows), and the file where both record what
  each migration left ([0046](0046-schema-sync-names-migrations.md), [0055](0055-helper-objects-keyed-and-fingerprinted.md)).
- **History refusal (FR-015):** `migrate()` stops when a migration it recorded as applied is missing from the folder or
  its file changed (`libs/platform/shared/postgres/src/migration-files.ts`).
- **Foreign key:** a column whose value must be a key of another table's row.
- **Lookup:** see the [glossary](../../../glossary.md); a table of shared rows declared in code, inserted by the migration
  that creates it.
- **Expand/contract:** a change made in steps that each leave the database working: add a nullable column, fill it,
  then make it required.
- **fxt:** the migration job's test fixture domain (`apps/platform/db-migrate/app/tests/functional/fixtures/`), whose
  two migrations are a schema before and after a column is added.

## Context

- [0095](../data-governance-and-audit/0095-per-tenant-go-live-flag.md) settled that the pre-live migrations are squashed into one baseline before
  go-live, so a live tenant starts from the schema as it is, not from its history.
- Before the squash: iam had 7 migrations, fin 4 and chat 4, and the fixture fxt 3. They held steps that only moved a
  database from one shape to the next: spec 014's expand/contract for the personas' login, role and title, and
  helper-only updates.
- [0099](0099-opt-in-fuzzy-search-indexes.md) removes 39 trigram indexes. In a baseline they are never created, so no
  migration drops them.

## Decision

- **Regenerated, not edited.** Each domain's migrations folder is written again from its current schema by schema sync
  and `schema add-sql`; no generated file is edited by hand.
  - fin: one file, `0000_create_fin_categories_and_expenses_tables.sql`.
  - chat: one file, `0000_update_chat_6_tables.sql`.
  - iam: four files, two from schema sync and two seeds:
    - `0000_create_iam_users_table.sql`
    - `0001_seed_users.sql`
    - `0002_create_iam_apps_and_roles_and_titles_and_user_profiles_tables.sql`
    - `0003_seed_profiles_and_apps.sql`
  - fxt: two files, before and after its `topic` column, written by the `schema` program run in the fixture's folder,
    which is no Nx project (owner, H1).
- **Why iam takes four.** The migration that creates the roles and titles lookups also inserts their rows, written by
  the migration job as its own user, and every `created_by_user_id` is a foreign key to `iam.users`. The users must
  therefore exist first, so the first sync is run with only `users` and `user_changes` in the schema entry, and their
  seed follows. A profile references a role and a title, so the profiles' seed comes after the lookups.
- **The last regeneration.** After go-live, a schema change is a new migration ([0095](../data-governance-and-audit/0095-per-tenant-go-live-flag.md)).

## Consequences

- A database migrated before the squash fails the history refusal: `<file> changed after it was applied`.
  - The demo: the deploy that brings the squash updates the stack, then stops at "Migrate the demo tenant's
    database", so publish, release and the smoke test do not run. The owner then recreates the demo and reruns the
    failed job, in the order of `tools/infra/README.md`, "Going live with the demo tenant".
  - A developer's local database: `platform-db-migrate-app:db-recreate`, the developer's to run
    (`apps/platform/db-migrate/app/README.md`).
- 0095's "one baseline migration" reads per domain: iam's baseline is four files, for the reason above.
- The tests of spec 014's expand/contract went with its migrations; `persona-migration.test.ts` checks the identity
  rows on the baseline.

## Alternatives considered

- One iam file: the lookups' rows would fail their foreign key, because no user exists yet.
- Keep the pre-live histories: go-live would freeze steps written for databases that no longer exist.
- Write one iam file by hand: `tables.json` records each file's fingerprint, and the next sync or `schema add-sql`
  would refuse a file it did not write.
- Let the deploy accept the changed history: the history refusal is what keeps a live tenant from running migrations
  that differ from what it ran.
