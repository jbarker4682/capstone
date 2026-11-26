# Data Model: Demo Login with Persona Users (Spec 014)

## Terms

- **Role:** System classification (`member`, `auditor`, `system`) driving authorization and database pool selection.
- **Title:** Human-readable business label (keys `ceo`, `business_manager`, `auditor`, `developer`, `service_account`; labels `CEO`, `Business Manager`, `Auditor`, `Developer`, `Service Account`) shown in the UI.
- **PII possible:** Column metadata marking free-text fields that could hold personal data.
- **Role-access registry:** fin's table of access rules by role; see [research.md](research.md#terms).

## 1. Schema Extensions in `iam` (`libs/platform/shared/iam-data`)

### `iam.roles` & `iam.titles` (New Lookup Tables)

- **Kind:** lookup (via `lookup(iam, ..., { columns: { id, label }, value: 'label', values: [...], grants: { [AUDIT_READER]: ['select'] } })` + `changesOf(...)`, a soft-delete system table whose rows are declared in code and written by schema sync, giving both tables `created_at`, actor identity columns, and `iam.role_changes` / `iam.title_changes` granted `SELECT` to `AUDIT_READER`).
- **`iam.roles` columns:** `id` (`text` PK, the key, `^[a-z][a-z0-9_]{1,31}$`), `label` (`text` not null): `member` / Member, `auditor` / Auditor, `system` / System.
- **`iam.titles` columns:** `id` (`text` PK, the key), `label` (`text` not null): `ceo` / CEO, `business_manager` / Business Manager, `auditor` / Auditor, `developer` / Developer, `service_account` / Service Account.

### `iam.users` & `iam.user_profiles` (Extended)

- `iam.users` and `iam.user_profiles` (`kind: 'system'`, no RLS) grant `SELECT` to `AUDIT_READER` (plus `changesOf` tables). `FIN_READER` reads the columns of iam's `LOGIN_READS` through fin's `reads` (ADR 0073): `iam.users` (`id`, `kind`, `deleted_at`), `iam.user_profiles` (`user_id`, `login`, `first_name`, `last_name`, `role_id`, `title_id`, `deleted_at`) and `iam.titles` (`id`, `label`, `deleted_at`). Fin's schema sync writes the column grants as a fin migration.
- **Active person rule:** A login resolves only when `iam.users.deleted_at IS NULL`, `iam.user_profiles.deleted_at IS NULL`, `iam.users.kind = 'person'`, and `iam.user_profiles.role_id` is a key of fin's role-access registry (`member`, `auditor`; `system` is not one).
- **New columns on `iam.user_profiles` (none on `iam.user_profile_changes`, whose rows hold `before`/`after` jsonb images):**
  - `login`: `text` not null unique on `iam.user_profiles`, pattern `^[a-z][a-z0-9._-]{1,62}$` (`pii: 'possible'`)
  - `roleId`: `text` not null on `iam.user_profiles`, references `iam.roles.id`
  - `titleId`: `text` not null on `iam.user_profiles`, references `iam.titles.id`
  - `firstName`, `lastName`: `text` nullable (`pii: 'possible'`), filled for every person, empty for system users
- **Explicit expand/contract migration order:**
  1. Create `iam.roles` (`role_changes`) and `iam.titles` (`title_changes`); schema sync writes the 3 roles and 5 titles, and the triggers write their creation rows in `iam.role_changes` and `iam.title_changes`.
  2. Insert `DEMO_CEO_USER_ID`, `DEMO_MANAGER_USER_ID`, and `DEMO_AUDITOR_USER_ID` into `iam.users` with creation rows in `iam.user_changes`.
  3. Add `login`, `role_id`, `title_id`, `first_name`, `last_name` as **nullable** columns on `iam.user_profiles` only (`iam.user_profile_changes` gains no columns and no `NOT NULL` or `UNIQUE`, and historical change rows are never updated).
  4. Backfill existing `iam.user_profiles` rows (`LOCAL_USER_ID`, `SYSTEM_DB_MIGRATE_USER_ID`, `SYSTEM_AUDIT_USER_ID`) with update change rows (failing clearly if any unexpected profile remains), and insert the 3 new persona profiles (`avery.collins`, `jordan.patel`, `riley.morgan`, with first and last names) with creation rows in `iam.user_profile_changes`.
  5. Enforce `NOT NULL` on `login`, `role_id`, `title_id` and `UNIQUE(login)` on `iam.user_profiles` only.
- **No password storage:** `iam.user_credentials` is explicitly omitted; Cognito holds all passwords.

## 2. Predefined Users & Persona Seeds (`libs/platform/shared/iam-data/src/ids.ts` & Migration)

| Constant | UUID | `kind` | `login` | `firstName` | `lastName` | `displayName` | `role` | `title` |
|---|---|---|---|---|---|---|---|---|
| `SYSTEM_DB_MIGRATE_USER_ID` | `00000000-0000-4000-8000-000000000001` | `system` | `system.db-migrate` | none | none | `Migration job` | `system` | `service_account` |
| `SYSTEM_AUDIT_USER_ID` | `00000000-0000-4000-8000-000000000002` | `system` | `system.audit` | none | none | `Audit export` | `system` | `service_account` |
| `LOCAL_USER_ID` | `00000000-0000-4000-8000-000000000100` | `person` | `local.developer` | `Local` | `Developer` | `Local developer` | `member` | `developer` |
| `DEMO_CEO_USER_ID` | `00000000-0000-4000-8000-000000000101` | `person` | `avery.collins` | `Avery` | `Collins` | `Avery Collins` | `member` | `ceo` |
| `DEMO_MANAGER_USER_ID` | `00000000-0000-4000-8000-000000000102` | `person` | `jordan.patel` | `Jordan` | `Patel` | `Jordan Patel` | `member` | `business_manager` |
| `DEMO_AUDITOR_USER_ID` | `00000000-0000-4000-8000-000000000103` | `person` | `riley.morgan` | `Riley` | `Morgan` | `Riley Morgan` | `auditor` | `auditor` |

## 3. Sample Data Marker, Row-Level Security, & Access Rules

- **Sample expenses (`apps/platform/db-migrate/app`):** Identified by `created_by_app_version = '0.0.0-sample'` (`SAMPLE_APP_VERSION`); expense ids are identity columns, so no seed or reset chooses one. `seed` populates distinct sample expenses for `local.developer`, `avery.collins`, and `jordan.patel`, and 0 rows for `riley.morgan`. `reset` soft-deletes every live expense the persona owns (sample or not), then inserts fresh samples owned by the persona's UUID, with change rows, in one transaction.
- **`member` (`CEO`, `Business Manager`, `Local developer`):**
  - `chat` and `data-mcp` connect as `fin_rdr_lgn` / `chat_wrtr_lgn` / `chat_fin_orc_lgn` with `ctx.user_id` set to the persona's UUID.
  - PostgreSQL RLS (`ownerPolicies` & `changePolicies`) restricts `SELECT`, `INSERT`, and `UPDATE` to rows where `owner_user_id = current_setting('ctx.user_id')::uuid`.
- **Access by role (`libs/platform/shared/fin-data/src/role-access/`):** a registry keyed by role. Each option names its finance read group and whether finance writes are allowed: `member` (`FIN_READER`, writes allowed) and `auditor` (`AUDIT_READER`, no finance writes). `chat` and `data-mcp` look the signed role up and use the pool of its read group; no code branches on a role name.
- **`auditor` (`Auditor`):**
  - **Chat conversations & turns (`conversationsRoute`, `turnsRoute`):** Use `chat_wrtr_lgn` with `ctx.user_id` set to the resolved user's id (`DEMO_AUDITOR_USER_ID` for `riley.morgan`), as for every role, so the Auditor owns and writes its own chat conversations and turns.
  - **Finance reads, turn refresh, & row history (`data-mcp` `query_dataset` / `aggregate_dataset`, `chat` `historyRoute`, `POST /turns/:id/refresh` finance queries):** Connect as `audit_rdr_lgn` (`AUDIT_READER` group), which has `SELECT ... USING (true)` on the tables that grant it (`fin.expenses` and `fin.categories`, `libs/platform/shared/fin-data/src/schema/expenses.ts:15` and `categories.ts:21`; also chat's tables, which `chat` never reads through this pool). The login, its group membership and its secret already exist (`apps/platform/db-migrate/app/src/login-secrets.ts:20`, `tools/infra/src/demo-stack.ts:93`); the `cli.ts` of `chat` and of `data-mcp` read `AUDIT_READER_PASSWORD_SECRET` and build the pool.
  - **Finance write refusal:** for a role without finance writes, `POST /actions` returns `403 { error: 'forbidden' }`, `turnsRoute` refuses write tool/action proposals (`isError: true` read-only refusal, i18n text, no action card), and fin's write path refuses before opening a finance writer transaction (`fin_wrtr_grp` / `chat_fin_orc_lgn`, #266). Chat writes on `chat_wrtr_lgn` are not affected.
