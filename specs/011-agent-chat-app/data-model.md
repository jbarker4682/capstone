# Data model: Data foundations for the agent

Amended 2026-10-30 (#90) and 2026-11-04 (owner: column roles, value sets, lookups, updates, user profiles; research
R21, R22). Tables are defined in each domain's schema module and generated as migrations
([contracts/schema-dsl.md](./contracts/schema-dsl.md)); this document is the reviewed description of what the modules
produce. One database per tenant. PostgreSQL 17 standard features only (ADR 0031). Names are snake_case; the
TypeScript and API side uses camelCase.

## Schemas in a tenant database

| Schema | Holds | Owner (table owner) | Created by |
|---|---|---|---|
| `sys` | `schema_migrations` (every domain's history), the `pg_trgm` extension (FR-061) | `<tenant>_migrator` | bootstrap (schema); `migrate()` (history and `REQUIRED_EXTENSIONS`; ADR 0055, ADR 0057) |
| `iam` | `users`, `user_profiles`, `apps`, their change tables | `<tenant>_migrator` | `iam` migrations |
| `fin` | `categories`, `expenses`, their change tables | `<tenant>_migrator` | `fin` migrations |
| `public` | nothing (`CREATE` revoked from `PUBLIC`) | — | — |

Spec 012 adds `chat`. Dependencies point toward `iam`: `fin` (and later `chat`) may reference `iam`; peer business
domains never reference each other.

## Columns every table gets (schema helpers)

| Column | Type | Rule |
|---|---|---|
| `created_at` | `timestamptz not null default now()` | Indexed on every table |
| `created_by_user_id` | `uuid not null default current_setting('ctx.user_id')::uuid` | References `iam.users` (amended 2026-11-04), so it shows as the user's name |
| `created_by_app_id` | `text not null default current_setting('ctx.app_id')` | Plain value, e.g. `platform-chat-app` |
| `created_by_app_version` | `text not null default current_setting('ctx.app_version')` | Plain value, e.g. `0.1.0` |
| `created_by_db_role` | `text not null default current_user` | Set by PostgreSQL |

Callers can never supply these: `INSERT` is granted per column, never on the identity columns, `owner_user_id`, or
any `deleted_*` column, so an insert that names one is refused (critique R3-C1, R6-C3). Rows written by change
triggers copy the actor from the triggering row and use `session_user` as the database role, since `current_user`
inside a `SECURITY DEFINER` function is the migrator. A `BEFORE INSERT` trigger (`set_identity`) also overwrites the
five `created_*` columns and clears `updated_*` and `deleted_*` for every role, the owning migrator included
(ADR 0056).

Tables with removable records also get `deleted_at timestamptz`, `deleted_by_user_id uuid`, `deleted_by_app_id text`,
`deleted_by_app_version text`, `deleted_by_db_role text` (all null until a soft delete; set together, checked by a
constraint). A soft delete sets only `deleted_at`; a `BEFORE UPDATE` trigger
fills the other four from the context and `session_user` and refuses any other change to them. Reads with no
requested order use `created_at`, then the primary key.

Every record table also gets `updated_at timestamptz`, `updated_by_user_id uuid` (references `iam.users`),
`updated_by_app_id text`, `updated_by_app_version text`, `updated_by_db_role text` (amended 2026-11-04): null until
the first update, then set together by a `BEFORE UPDATE` trigger on each update from the context and `session_user`.
`deleted_by_user_id` also references `iam.users`. A soft-deleted row cannot be updated.

`current_setting` without a default raises when the setting is missing, so an insert outside a request context
fails (FR-047).

## Column roles (deduced; amended 2026-11-04)

The helpers give every column one role, from where it comes from and its type. A domain column may override its
deduced role once (for example a numeric code that is a dimension, not a measure). The role decides visibility and,
with the type, the operators (FR-055).

| Column | Role | Visible to users |
|---|---|---|
| domain numeric column | measure | yes |
| other domain column | dimension | yes |
| foreign key to a lookup or record table | dimension (reference) | yes, as the referenced value |
| `created_at`, `updated_at` | audit time | yes |
| `created_by_user_id`, `updated_by_user_id` | audit user (reference to the profile name) | yes, as the user's display name |
| primary key, `owner_user_id`, a change table's record column | key | no |
| `*_by_app_id`, `*_by_app_version`, `*_db_role` | internal | no |
| `deleted_at`, `deleted_by_user_id` (null in every row a read returns, since reads leave deleted rows out; amended 2026-11-28, #326) | internal | no |

| Type | Operators |
|---|---|
| text | `eq`, `in`, `contains`, `like` |
| uuid (only reached through a reference, so filtered as its value's type) | as the value |
| date, timestamptz | `eq`, `range` |
| integer, numeric | `eq`, `in`, `range` |
| jsonb | none |

Every visible column is sortable. Dimensions are groupable (dates and timestamps by `month` and `year`); measures
aggregate with `sum`, `avg`, `min`, `max`, and every dataset has `count`. A table declares its value column once (the
column a reference to it shows): `fin.categories` → `label`; `iam.users` → `iam.user_profiles.display_name`, through
the profile's 1:1 foreign key. `amount` declares its measure unit: `{ unit: 'currency', currency: 'USD' }` (one fixed
currency in this spec). No column label is stored anywhere; labels are the UI's.

Only domain record tables are datasets (`fin.expenses`). Lookups (`fin.categories`) appear as values of the columns
that reference them. `iam.*`, `sys.*`, and change tables are never datasets; change tables feed auditable views only.

## sys

### sys.schema_migrations

| Column | Type | Rule |
|---|---|---|
| `domain` | `text not null` | `iam`, `fin`, … |
| `version` | `integer not null` | Primary key `(domain, version)` |
| `name` | `text not null` | File name part after the version |
| `checksum` | `text not null` | SHA-256 of the file, checked on every run (spec 010) |
| `trace_id` | `text not null` | The migration run's W3C trace id (this table has no change table) |
| identity columns | | Filled from the migration job's context (`SYSTEM_DB_MIGRATE_USER_ID`) |

## iam

### iam.users

| Column | Type | Rule |
|---|---|---|
| `id` | `uuid` primary key | Opaque; never personal data |
| `kind` | `text not null` | `person` or `system` |
| `system_name` | `text` | For `system` users only, e.g. `db-migrate`; unique; null for people |
| identity, updates, soft delete | | |

Table kind `system`. Seeded by a custom `iam` migration with fixed ids: the local user (`kind = person`,
`LOCAL_USER_ID`) and the users whose `system_name` is `db-migrate` and `audit` (`SYSTEM_DB_MIGRATE_USER_ID`,
`SYSTEM_AUDIT_USER_ID`). No
row-level security (system data: services read it to check a context's user); no personal fields. `iam.user_pii`
(encrypted personal fields) is the login spec's. `kind` declares its value set as an inline list.

### iam.user_profiles (added 2026-11-04)

| Column | Type | Rule |
|---|---|---|
| `user_id` | `uuid` primary key, references `iam.users` | 1:1 with the user; key |
| `display_name` | `text not null` | `pii: 'possible'`; the value column of `iam.users` (references show it) |
| identity, updates, soft delete | | |

Table kind `system`, with its change table `iam.user_profile_changes`. The only place a user's personal data is kept
in this spec (FR-052). Seeded by the custom `iam` migration for the three seeded users (`Local developer`,
`Migration job`, `Audit export`). `fin_reader` and `fin_writer` may read `user_id` and `display_name` only.
`iam.users`, `iam.user_profiles`, and `iam.apps` are defined in `users.ts` and `apps.ts` (`users` and `userProfiles`
share `users.ts` to avoid a file cycle).

### iam.apps

| Column | Type | Rule |
|---|---|---|
| `id` | `text` primary key | Stable service name: `platform-db-migrate-app`, `platform-chat-app`, `platform-audit-app`; spec 012 adds `platform-data-mcp-app` |
| `description` | `text not null` | |
| identity, updates, soft delete | | |

Table kind `system`. Seeded by the custom `iam` migration. A request context must name an app listed here.

## fin

### fin.categories (lookup; amended 2026-11-04)

| Column | Type | Rule |
|---|---|---|
| `id` | `text` primary key | Key, never shown: `food`, `transport`, `housing`, `utilities`, `entertainment`, `health`, `other` |
| `label` | `text not null unique` | The value column: `Food`, `Transport`, `Housing`, `Utilities`, `Entertainment`, `Health`, `Other` |
| identity, updates, soft delete | | |

Declared with `lookup()` in `libs/platform/shared/fin-data/src/schema/categories.ts`, values included; the table and
its rows are generated into the `fin` migrations (FR-060). `position` is removed (owner, 2026-11-04: display order is
the UI's). No row-level security. Not a dataset: `expenses.category_id` shows its `label`.

### fin.expenses (user-data table)

| Column | Type | Rule | Role (deduced) |
|---|---|---|---|
| `id` | `bigint generated always as identity` primary key | | key |
| `owner_user_id` | `uuid not null` references `iam.users` | Row owner; index `(owner_user_id, spent_on)` | key |
| `spent_on` | `date not null` | Not after today in the configured time zone (library check) | dimension |
| `description` | `text not null` | 1–200 characters after trimming (`check`); stored as given; trigram index (FR-061) | dimension, `pii: 'possible'` |
| `category_id` | `text not null` references `fin.categories` | Given and filtered by its value (`Food`) | dimension (reference → `label`) |
| `amount` | `numeric(12,2) not null` | `check (amount > 0)` | measure, `{ unit: 'currency', currency: 'USD' }` |
| identity, updates, soft delete | | | audit time, audit user, internal |

Row-level security enabled and forced; its change table is `fin.expense_changes`. The schema module states only the
overrides: `pii` on `description` and the measure unit on `amount`.

### Change tables (one per table, generated)

Every table except change tables and `sys.schema_migrations` has one change table, `<record>_changes`, made by the
helpers' `changesOf(table)`: `iam.user_changes`, `iam.user_profile_changes`, `iam.app_changes`,
`fin.category_changes`, `fin.expense_changes`
(critique R3-C7). The domain's schema entry exports each one (`export const expenseChanges = changesOf(expenses)`),
so drizzle-kit creates it and it appears in `erd.md` and `tables.json`; `schema sync` refuses an entry that leaves
one out ([contracts/schema-dsl.md](./contracts/schema-dsl.md)). Each has the shape below; `owner_user_id` only when
the record has a row owner.

### fin.expense_changes (append-only, change table of a user-data table)

| Column | Type | Rule |
|---|---|---|
| `id` | `bigint generated always as identity` primary key | |
| `expense_id` | `bigint not null` references `fin.expenses` | Safe now that nothing is hard-deleted |
| `owner_user_id` | `uuid not null` references `iam.users` | Copied from the expense (its row owner), for row-level security |
| `kind` | `text not null` | `created`, `updated`, `soft_deleted` (inline value list); the same words as audit actions |
| `before` | `jsonb` | Null for `created` |
| `after` | `jsonb not null` | The expense as stored, every value as text (amount as a decimal string) |
| `trace_id` | `text not null` | `check` 32 lowercase hex characters (W3C); indexed |
| `span_id` | `text` | `check` 16 lowercase hex characters when present |
| identity | | Same values as the change it records |

Indexes: `created_at`, `expense_id`, `trace_id`. Business rows carry no trace column, since one column links only
one event; a change row is written once, for exactly one event, so it holds that event's trace (ADR 0039).

Written only by the expense's change trigger (`after insert or update`, `SECURITY DEFINER`, owned by the migrator),
in the same transaction: `trace_id` from `current_setting('ctx.trace_id')`, `span_id` from
`current_setting('ctx.span_id', true)` (null when the setting is absent, as in migration runs); a missing trace or a
failed check aborts the transaction (critique R6-C4). *(amended 2026-11-04)* An update that changes dimension or
measure columns writes kind `updated` with the row before and after; an update that changes a key or identity
column raises `feature_not_supported`. A `before update or delete` trigger refuses any change to a change
row. Row-level security forced, with `audit_read_every_user`, `history_insert` (critique R6-C1), and
`read_accessible_changes` (`SELECT` for `fin_reader`, `owner_user_id = current_setting('ctx.user_id')::uuid`), so a
user's auditable views read their own records' history.
Every table, not only change tables, refuses `DELETE` and `TRUNCATE` through `BEFORE DELETE` and `BEFORE TRUNCATE`
triggers, including for the migrator that owns it (critique R7-C2).

## Row-level security and privileges

See [contracts/roles.md](./contracts/roles.md) ("Terms": acting user, record owner, accessible rows). User-data
tables (`fin.expenses`): `ENABLE` and `FORCE`; policies `read_accessible_non_deleted` (select, for roles granted only
`select`), `read_accessible_all` (select, for roles granted `soft-delete`: PostgreSQL checks an `UPDATE`'s new row
against the select policy, so a deleted filter would refuse every soft delete; critique R3-C3), `insert_own`,
`update_accessible`, and `audit_read_every_user` (select, `true`) for `audit_reader`. Their change tables
(`fin.expense_changes`): `ENABLE` and `FORCE` with only `audit_read_every_user` and `history_insert` (insert with
check `owner_user_id = current_setting('ctx.user_id')::uuid`, for the `db_migrator` group, since the history trigger
runs as the migrator, which owns the table), so a trigger cannot write a change record for another user either.
*(amended 2026-11-04)* They also get `read_accessible_changes` (select, for `fin_reader`, the acting user's change
records), which the auditable views use.

## Validation rules (library, before SQL)

- Request context: `userId` is a uuid present in `iam.users` and not soft-deleted; `appId` is in `iam.apps`;
  `appVersion` is a semver string; `traceId` 32 lowercase hex; `spanId` 16 lowercase hex if given.
- Add expense: `spentOn` an ISO date not after today in the time zone the caller passes (its `TIME_ZONE` setting,
  default America/New_York; no library default); `description` 1–200
  characters after trimming (stored untrimmed); `categoryId` one of the lookup's values (`Food`, …; amended
  2026-11-04), resolved to its key in SQL; `amount` matches `^\d{1,10}(\.\d{1,2})?$` and is greater than zero
  (`expenseValues`, derived from the schema module).
- Update expense (added 2026-11-04): a row handle (`ref`) and at least one dimension or measure value; each given
  value follows the add-expense rule for its column; a key, identity, or internal column is refused before SQL.
- List and summary: every column, filter operator, sort, group, and measure must be allowed by the column metadata;
  filters and group keys on a reference take its values; page size 1–`maxPageSize`; the cursor must have been issued
  for the same query.

## State transitions

- Expense: created → updated (any number of times) → (soft) deleted; a soft-deleted expense is never updated. Each
  transition writes one change row, with its trace, in its transaction.
- Category: created → updated (its label) → (soft) deleted, only through generated migrations.
- User, profile, and app: created → updated → (soft) deleted (the tables carry `updated_*` and `deleted_*` columns and
  change triggers; no command in this spec updates or deletes them).
- Migration: pending → applied (with its history row, in one transaction under the migration lock).
