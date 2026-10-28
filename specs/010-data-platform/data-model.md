# Data model: PostgreSQL data platform

Entities from [spec.md](./spec.md) Key Entities, with the rules from its requirements.

## Connection settings (in memory, not stored)

| Field | Type | Default | Rule |
|---|---|---|---|
| `url` | string | none | Required. Scheme `postgres:` or `postgresql:`, with host and database name; else `DatabaseConfigError` naming `url` (FR-003). Its password is never shown (FR-009). |
| `maxConnections` | integer | 10 | 1 or more (FR-004). |
| `connectTimeoutMs` | integer | 5000 | 1 or more (FR-010). |
| `statementTimeoutMs` | integer | 30000 | 1 or more (FR-010). |

## Migration (file in the consumer's migration folder)

- File name `<version>_<name>.sql`: `version` is 4 digits, unique in the folder; `name` is lowercase words joined by
  `_` (e.g. `0001_create_sample.sql`). Other files in the folder are ignored; a `.sql` file that doesn't match the
  pattern stops the run with a report naming it.
- Applied in ascending `version` order (FR-012). Content is fixed once applied: its SHA-256 checksum is recorded.
- Forward only: no undo script (clarification 2).

## Migration history (table `schema_migrations`, created by the runner)

| Column | Type | Rule |
|---|---|---|
| `version` | `integer` | Primary key. |
| `name` | `text` | Not null. |
| `checksum` | `text` | Not null; SHA-256 hex of the file content. |
| `applied_at` | `timestamptz` | Not null, default `now()`. |

State per migration: **pending** (in folder, not in table) → **applied** (row written in the same transaction as
the migration's statements). A failed migration stays pending (FR-014). A row whose version is missing from the
folder, or whose checksum differs from the file, stops the run before anything is applied (FR-015).

## Sample record (table `sample_records`, test fixture only)

Created by the fixture migration `0001_create_sample_records.sql` in the library's functional tests (FR-016); not
part of the library's runtime schema.

| Column | Type | Rule |
|---|---|---|
| `id` | `integer generated always as identity` | Primary key. |
| `name` | `text` | Not null; unique (gives the tests a constraint to violate). |
| `document` | `jsonb` | Not null, default `'{}'`. Indexed with GIN for queries inside the document (FR-007). |
| `created_at` | `timestamptz` | Not null, default `now()`. |
