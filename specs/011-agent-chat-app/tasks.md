---

description: "Task list for spec 011, Data foundations for the agent (amended 2026-10-30, #90): Phases 1-2 as built; Phases 3-9 schema as code, iam and fin domains, tenant bootstrap, roles and row-level security, identity and change history, migration job, fin data access, audit export"
---

# Tasks: Data foundations for the agent

**Input**: Design documents from `specs/011-agent-chat-app/` (amended 2026-10-30, #90)

**Prerequisites**: plan.md, spec.md, research.md (R1–R22), data-model.md, contracts/ (schema-dsl, data-access, roles,
cli, tool-changes), quickstart.md

**Tests**: Required by the spec (FR-034, FR-035) and constitution Principle III. Each implementation task includes its
unit tests; functional tests connect as the service logins through `createTestTenant`, never as the superuser.

**Organization**: Phases 1 and 2 (T001–T029) are built and kept as they were, including their short path codes,
explained below. Phases 3–9 replace the unbuilt chat phases, which move to spec 012
([../012-agent-chat-mcp/spec.md](../012-agent-chat-mcp/spec.md)); they use real paths. Each task in Phases 3–9 is a
checklist line, then a **Purpose** line, then its steps.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US5 of the amended spec)
- Path codes, Phases 1–2 only: `CON` = `libs/runtime-agnostic/chat/contracts`; `APP` = `apps/platform/chat/app`;
  `PAGE` = `libs/web/pages/chat`; `WEB` = `apps/web/ui/chat/app`; `E2E` = `apps/web/ui/chat/e2e`; `DS` =
  `libs/design-system`; `PG` = `libs/platform/shared/postgres`; `OL` = `libs/ollama`; `FED` = `libs/federation/core`;
  `HOST` = `apps/web/ui/host/app`; `BLD` = `tools/build`; `TE` = `tools/test/e2e`. Document codes there: `R<n>` =
  research.md item, `DM` = data-model.md, `TOOL` = contracts/tool-changes.md; `HTTP`, `CAT`, `PLAN`, `OLC`, `FEDC` =
  the chat contracts, now in `specs/012-agent-chat-mcp/contracts/`.

## Rules for every task

- AGENTS.md §0.1: post the plan and wait for approval before any edit; §0.2: any failing `pnpm nx` /
  `pnpm install` / generator run → STOP and report.
- Projects call tool bins and configs only; no consumer imports vitest, Playwright, Testcontainers, or drizzle-kit
  (Principle II). `pg` is imported only inside `platform-shared-postgres`; Drizzle's query builder and schema builder
  only inside `platform-shared-postgres` and the domain libraries.
- Named exports, strict TypeScript, no `any` / casts / `@ts-ignore` / `eslint-disable`; relative self-imports; every
  boundary (CLI argument, setting, database row, cursor) narrowed with a zod schema or a narrowing function
  (Principle IV). No parameter properties, enums, or value namespaces (erasableSyntaxOnly).
- Never raw SQL text from callers; identifiers only from the schema module; values only as parameters.
- Nothing stored is trimmed, cut, or hard-deleted; no password and no value of a column marked `pii: 'possible'` in
  any log, error, or report (FR-049, FR-052, SC-008).
- No password is ever committed or put in a URL setting, including local and test ones: processes read
  `*_PASSWORD_FILE`; local values are generated into gitignored files; tests generate them per run: `createTestTenant`
  writes login passwords to mode `0600` temp files (`passwordFile`), while the shared test container keeps its admin
  password in memory (FR-059, ADR 0043, ADR 0057).
- Tests assert our behavior, not vendor internals or exact vendor text. Unit tests go in a `tests/` folder next to the
  file they test, named `*.unit.ts` (ADR 0029). Code is never checked by scanning its text: use a parser or the
  database catalog.
- Every workaround or override is explained inline where it is made.
- Before adding any dependency, post its synopsis (what, why, how chosen, three alternatives, against writing our
  own) and wait for approval.
- Stop for review after each phase; one issue and commit per phase on branch `011-agent-chat-app`, one PR after the
  last phase (milestone workflow).

---

## Phase 1: Setup

**Purpose**: prove the two risky integrations, add the approved dependency changes, and generate the new projects.

- [X] T001 Spike (a), R7, in the scratchpad (outside the repo), pass/fail report to the owner: a scratch node app importing `pg` 8.23.1, built with Vite 8.3.4 SSR and Rolldown as `BLD/src/node.ts` does but with npm packages bundled and `pg-native` external; run `node <out>/main.js` from another directory against a `postgres:17.11-alpine` container started with `docker run` on a random port; it connects and runs `SELECT 1`; `pg-native` is never loaded. Failure → STOP and propose the fallback (packages external, installed into the output with `pnpm deploy`).
- [X] T002 Spike (b), R8, in the scratchpad, pass/fail report: one Playwright 1.64.1 config with three `webServer` entries: a static server, a script that starts a Testcontainers 12.2.1 PostgreSQL container, sets `DATABASE_URL`, and runs a child `node` HTTP server that reads it and answers `/health`, and a stub `/api/chat` server; one test reaches all three; after the run `docker ps -a` shows no container from it. Failure → STOP and propose the fallback (Playwright global setup and teardown for the container, URL written to a file).
- [X] T003 Dependencies (plan approval item 1): `pnpm-workspace.yaml` catalog adds `ollama: 0.6.4`; `OL/package.json` `ollama` becomes `catalog:`; `TE/package.json` `dependencies` add `@testcontainers/postgresql` (`catalog:`); `pnpm install`; confirm `pnpm why ollama` and `pnpm why zod` each show one version (release-age rule refuses a version → STOP and ask).
- [X] T004 Generate the contracts library (R2): `pnpm nx g tools-workspace-generators:create-library contracts --family runtime-agnostic --group chat --layer contracts --skipInstall`; confirm `runtime-agnostic-chat-contracts` with tags `scope:chat`, `type:contracts`, `runtime:agnostic`; add `zod` (`catalog:`) to its `dependencies`.
- [X] T005 Generate the platform app: `pnpm nx g tools-workspace-generators:create-platform-app chat --e2e --skipInstall`; confirm `platform-chat-app` and `platform-chat-e2e` with `scope:chat`; add `zod` (`catalog:`), `platform-shared-postgres`, `ollama-lib`, `runtime-agnostic-chat-contracts` (`workspace:*`) to `APP/package.json`.
- [X] T006 Generate the web app: `pnpm nx g tools-workspace-generators:create-web-app chat --e2e --skipInstall`; confirm `chat-app`, `chat-page`, `chat-e2e`, and the `HOST/registry/local.json` entry at `/capstone/chat`; add `zod` (`catalog:`), `runtime-agnostic-chat-contracts`, `design-system` to `PAGE/package.json`. Then one `pnpm install` for T004–T006 (never concurrent installs, critique R1-C20), and the generated `lint`, `unit`, `functional`, `build`, `platform-chat-e2e:e2e`, and `chat-e2e:e2e` targets of the three projects pass.

**Checkpoint**: spikes pass, dependencies installed, generated projects green and unedited.

---

## Phase 2: Foundational

**Purpose**: the tool, library, and component changes every story needs, plus the schema and the app's skeleton.

### Tool and library changes

- [X] T007 [P] `PG/src/migrate.ts` + `PG/tests/functional/migrations.test.ts` (TOOL, R7, FR-029): every step runs in `database.transaction` that first executes `SELECT pg_advisory_xact_lock(<fixed bigint key, named constant>)`: creating `schema_migrations`, then each pending file, re-reading its version in `schema_migrations` inside the lock and skipping it if present; `applied` lists only this run's files; signature unchanged. New functional test: two `migrate()` calls started together on one test database both resolve, each migration has one history row, and the two `applied` lists together name each file once. Existing migration tests still pass.
- [X] T008 [P] `BLD/src/config.ts`, `BLD/src/node.ts`, `BLD/src/plugins/deps.ts`, `BLD/src/cli.ts` + unit tests in `BLD/src/tests/` (TOOL, R7): node-only options `bundleDependencies?: boolean` (default `false`), `external?: string[]` (default `[]`), `files?: string[]` (default `[]`); with `bundleDependencies` npm packages are bundled except those in `external`, and the output `package.json` lists only the external ones; `files` entries are copied beside `main.js` (missing path → build error naming it); these fields in web or package builds fail validation as today. Unit tests: validation of each field, the import decision with and without `bundleDependencies`, the copied-files list. Existing node builds unchanged.
- [X] T009 [P] Same-origin routing (TOOL, R6, R8, plan approval item 7): `tools/deploy/src/serve.ts`, `tools/deploy/src/cli.ts` + `tools/deploy/src/tests/`: `serve-cdn` takes repeatable `--route <prefix>=<url>`; a path equal to `<prefix>` or under `<prefix>/` is forwarded with the prefix removed, keeping method, query, headers (including `x-request-id`), and body, and the response is streamed back with its status and headers; routes are matched before the host page and files, longest prefix first; an unreachable target answers `502 { "error": "bad_gateway" }`; a prefix not starting with `/`, equal to or under `/capstone`, or repeated fails at start naming it; no `--route` behaves as today. Tests run a target `node:http` server and a CDN on port 0. Then `TE/src/config.ts` + `TE/src/tests/config.unit.ts`: `createE2EConfig` accepts `services?: WebServerOptions[]` with `cdn` or `webServer`, and `cdn.routes?: Record<string, string>` passed to `serve-cdn` as `--route`; Playwright gets one `webServer` entry per server in order (CDN or `webServer` first); each waits for its `readyPath`. Unit tests: CDN with a route plus two services gives three entries with the right commands and URLs; existing option combinations unchanged. Update `tools/deploy/README.md` (`serve-cdn`).
- [X] T010 [P] `TE/src/with-postgres.ts`, `TE/bin/with-postgres.js`, `TE/package.json` `bin` + `TE/src/tests/with-postgres.unit.ts` (TOOL, R8): `with-postgres [--seed <file.sql>] -- <command...>` starts `postgres:17.11-alpine` through `@testcontainers/postgresql`, copies the seed file into the container and runs `psql -v ON_ERROR_STOP=1 -f`, runs the command with `DATABASE_URL` set (shell-free `spawn`, inherited stdio), forwards SIGINT/SIGTERM, exits with the command's code, and stops the container on every exit path; Docker missing → the ADR 0033 message. Argument parsing and the Docker-message mapping are pure functions with unit tests.
- [X] T011 [P] `TE/src/fake-ollama.ts`, `TE/bin/fake-ollama.js`, `TE/package.json` `bin` + `TE/src/tests/fake-ollama.unit.ts` (TOOL, R5): `fake-ollama --replies <file.json> [--port <n>]` serves `GET /` (200) and `POST /api/chat`; reads the file's `{ replies: { "<prompt>": [reply...] }, default }`, where a reply is a string or `{ delayMs, content }`; picks by the first `user` message (not the last; critique R2-C8), one reply per attempt in order (the last repeats); answers in Ollama's non-streamed shape `{ model, message: { role: 'assistant', content }, done: true }`. Unit tests start it on port 0 and check selection, attempt order, delay, and the default.
- [X] T012 `FED/src/registry.ts`, `FED/src/contract.ts` + tests (FEDC, R6): registry entries accept optional `config` (object of string values, at most 20 keys, keys `^[a-zA-Z][a-zA-Z0-9]*$`; otherwise a registry error naming the entry); `MountProps` gains `config: Readonly<Record<string, string>>`. Unit tests for valid, missing, and each invalid shape.
- [X] T013 `HOST/src/` (loader and `Slot`) + unit tests, and `apps/web/ui/host/e2e` (FEDC): the host passes the entry's `config` (or `{}`) to `mount`, also under `mfe-override`; a host-e2e fixture micro-frontend renders a config value it received. Depends on T012.
- [ ] T014 `TE/src/deploy.ts` + `TE/src/tests/` (FEDC, R8): `e2e.deploy.json` accepts an optional `config` per app, written to that app's test-CDN registry entry; unit test for the written registry.
- [X] T015 [P] `OL/src/client.ts`, `OL/src/errors.ts`, `OL/src/index.ts`, `OL/package.json` scripts and test configs + `OL/src/tests/client.unit.ts` (OLC, R4): `createModelClient({ host, model, timeoutMs = 120000 })` checks `host` with `new URL()` (`ModelConfigError` naming the setting) and returns `{ chat({ messages, format?, signal? }) }`, which calls the `ollama` client's `chat` with `stream: false`, `think: false`, `options: { temperature: 0 }`, `format`, and returns `message.content`; the timeout and caller signal reach the request through a `fetch` passed to `new Ollama({ host, fetch })` that adds `AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])`; failures map to `ModelUnavailableError`, `ModelResponseError` (`status`), `ModelTimeoutError`. Delete `OL/src/smoke.ts` (plan approval item 6). Unit tests run a `node:http` server in the test: success, HTTP 500, body without `message.content`, slow reply past the timeout, closed port.

### Contracts library

- [X] T016 [P] `CON/src/a2ui.ts` + `CON/src/tests/a2ui.unit.ts` (CAT, R1): zod schemas and types for A2UI v0.9.1 `createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface` (each with `version: 'v0.9.1'` and exactly one message key), JSON Pointer paths, and the client action (`name`, `surfaceId`, `sourceComponentId`, `timestamp`, `context`). Tests: valid examples parse; a second message key, a wrong version, and a path without `/` fail.
- [X] T017 [P] `CON/src/catalog.ts` + tests (CAT): `EXPENSES_CATALOG_ID = 'urn:jrb-capstone:a2ui:catalog:expenses:v1'`; component schemas for `Column` (`children: string[]`), `Card` (`title`, `count`, `total`, `asOf` bindings), `DataTable` (`title`, `columns: { key, label, kind: 'date' | 'text' | 'money' | 'count' }[]`, `rows`, `totalRows` bindings), `Form` (`title`, `fields: { key, label, kind: 'date' | 'text' | 'money' | 'category' }[]`, `categories` binding, `action: { event: { name: 'addExpense' } }`); a component list is valid only with exactly one `root` and every referenced child defined. Tests: an unknown component type and an unknown property fail.
- [X] T018 [P] `CON/src/api.ts`, `CON/src/expense.ts` + tests (HTTP, DM): schemas for `ConversationSummary`, `TurnView` (`status: 'answered' | 'failed' | 'timed_out'`), request bodies (`POST /turns`, `POST /actions`), `ErrorBody`, and add-expense values: `spentOn` ISO date, `description` "1–200 characters" after trimming, `category` one of `food`, `transport`, `housing`, `utilities`, `entertainment`, `health`, `other`, `amount` matching `^\d{1,10}(\.\d{1,2})?$` and greater than zero (the "not after today" check is the server's, which knows today). Tests for each rule. Then `CON/src/index.ts` exports T016–T018.

### design-system components (R12, TOOL)

Each: a component file in `DS/src/`, its CSS through `useStyles` and tokens as `TextField.tsx` does, an export in
`DS/src/index.ts`, and functional tests in `DS/tests/functional/` with `axe` and keyboard checks.

- [X] T019 [P] `DS/src/Table.tsx`: react-aria-components `Table` with a visible `title` wired with `aria-labelledby` (not a `<caption>`), column headers, rows, right-aligned numeric columns, and an `emptyState` slot.
- [X] T020 [P] `DS/src/Card.tsx`: a titled region (`<section aria-labelledby>`) with a body and optional `kicker` and `meta` (not a footer).
- [X] T021 [P] `DS/src/Form.tsx`, `DS/src/NumberField.tsx`, and `TextField` `type` (inherited from React Aria's `TextFieldProps`): react-aria `Form` with `validationErrors` (server field errors), `NumberField` with currency formatting and a minimum, native date input through `TextField`.
- [X] T022 [P] `DS/src/ConfirmDialog.tsx`: react-aria `DialogTrigger`/`Modal`/`Dialog` with a title, message, confirm and cancel buttons; focus returns to the trigger.
- [X] T023 [P] `DS/src/ProgressIndicator.tsx` and `DS/src/Alert.tsx`: indeterminate react-aria `ProgressBar` with a label; `Alert` with `tone: 'info' | 'warning' | 'error'`, text plus an icon (never color alone), `role="status"` or `role="alert"` by tone, and an optional action button.
- [X] T024 [P] `DS/src/NavList.tsx`: a labelled `nav` with a list of links, `aria-current="page"` on the current one, and an optional per-item action button (used for delete).

### Schema and app skeleton

- [X] T025 `APP/migrations/0001_create_categories.sql`, `0002_create_expenses.sql`, `0003_create_expense_changes.sql`, `0004_create_conversations.sql` (DM, FR-026–FR-028a): exactly the tables, columns, checks, and indexes in DM, including `categories` rows (`food`, `transport`, `housing`, `utilities`, `entertainment`, `health`, `other` with labels and positions), `expenses.amount numeric(12,2) not null check (amount > 0)`, `description` "1–200 characters" check, the `expense_changes` `before update or delete` trigger that raises, `turns.status` check `answered | failed | timed_out`, `turn_data.reason` check `answer | refresh | action`; no database or schema names.
- [X] T026 `APP/src/config.ts` + `APP/src/tests/config.unit.ts` (R11): add settings `DATABASE_URL` (required), `OLLAMA_HOST` (required), `OLLAMA_MODEL` (default `qwen3.6:27b`), `MODEL_TIMEOUT_MS` (120000), `PROMPT_MAX_LENGTH` (2000), `TABLE_ROW_LIMIT` (200), `OWNER_ID` (default `local`), `CURRENCY` (default `USD`, three capital letters), reported all at once like the generated ones; `DATABASE_URL` never appears in an error message.
- [X] T027 `APP/src/main.ts`, `APP/build.config.ts` + unit tests (R7, FR-028, FR-031): `node main.js migrate` runs `migrate(database, { folder: <migrations beside main.js> })`, logs the applied files, exits 0 (failure: logs the redacted reason, exits 1); `node main.js` serves; any other argument exits 1 with usage. `build.config.ts`: `bundleDependencies: true`, `external: ['pg-native']` (comment: `pg` loads it only in forced native mode, ADR 0032), `files: ['migrations']`. Add script `migrate` (`node ../../../../dist/apps/platform/chat/app/main.js migrate`).
- [X] T028 `APP/src/api/router.ts`, `APP/src/api/body.ts`, `APP/src/server.ts` + unit tests (HTTP, R6, R11): a router matching method and path patterns (`/conversations/:id`, `/turns/:id/refresh`), 404 and 405 answers; no CORS headers (the browser reaches the app on its own origin through a gateway route that strips `/api/chat`, R6); JSON body reading with a 64 KiB limit (413) and zod validation (400 with `ErrorBody`); the owner attached to each request from `OWNER_ID` in one function (FR-016).
- [X] T029 `APP/tests/functional/` setup and `APP/vitest.functional.config.ts`, `APP/tsconfig.functional.json`, `APP/package.json` scripts (`typecheck-functional`, `functional`): `createFunctionalTestConfig({ environment: 'node', database: 'postgres' })`; a helper that creates a test database and runs the app's migrations; `migrations.test.ts`: an empty database plus `migrate` has the four tables and seven categories (FR-028a), and updating or deleting an `expense_changes` row raises.

**Checkpoint**: tools, contracts, components, schema, and app skeleton pass §5 verification; no story yet.

**Amendment notes (2026-10-30, #90)** on the built tasks above:

- T014 (test-CDN registry `config` in `e2e-deploy`) was not built; only the chat e2e needs it, so it moves to spec 012.
- Removed in this spec (Phase 3, T041): T025's migrations (their tables move to `fin` here and `chat` in spec 012),
  T027's `migrate` command, and T029's migrations test.
- Reworked in spec 012: T017's catalog (`DataTable` columns from the result's column metadata, accepts rules, R17),
  T018's `addExpenseValues` (forms validate from metadata constraints), T026's settings (`DATABASE_URL` and `OWNER_ID`
  give way to one URL per login and the request context), and T028's owner from `OWNER_ID`.

---

## Phase 3: Foundations rework

**Goal**: the tools, library changes, new projects, and schema helpers that every story needs; the chat app's own
migrations removed.

- [X] T030 Drizzle re-check spike in the scratchpad `drizzle-spike/` folder (outside the repo), pass/fail report to the owner
  - **Purpose**: confirm, before anything is built, the drizzle-kit behaviors the design depends on.
  - Steps: with `drizzle-orm` 0.45.x, `drizzle-kit` 0.31.x, and `drizzle-zod` ≥ 0.8.3 at their newest allowed patch
    versions, define two schemas (`iam` with `users`; `fin` with `expenses` referencing `iam.users`) using `pgSchema`,
    a `pgRole(..., { existing: true })`, and `pgPolicy`; generate per schema into separate folders and check:
    (a) each domain's first migration starts with `CREATE SCHEMA` and qualifies every name; (b) the `fin` migration
    contains no `iam` objects except the foreign key; (c) file names can be made to match
    `^(\d{4})_([a-z0-9]+(?:_[a-z0-9]+)*)\.sql$` (`libs/platform/shared/postgres/src/migration-files.ts`) through
    drizzle-kit's `migrations.prefix` and `--name`, and `meta/` can stay out of the applied folder; (d) whether
    `FORCE ROW LEVEL SECURITY`, `SECURITY DEFINER` functions, and triggers can come from the schema module, or must be
    SQL the helpers write into the generated migration; (e) `createInsertSchema` from `drizzle-zod` builds with the
    workspace's zod 4.6.5 (no second zod).
  - Record the answers in research R16 and the chosen mechanism for (d) in `contracts/schema-dsl.md`. Any failure →
    STOP and propose the fallback.

- [X] T031 Dependencies `drizzle-orm`, `drizzle-zod`, `drizzle-kit` (plan approval item 1)
  - **Purpose**: add the three approved packages once, through the pnpm catalog.
  - Steps: post each package's synopsis and wait for approval; `pnpm-workspace.yaml` catalog entries at the versions
    T030 used; one `pnpm install` after T032; `pnpm why zod`, `pnpm why drizzle-orm` each show one version
    (release-age rule refuses a version → STOP and ask).

- [X] T032 Generate the new projects (plan approval item 6)
  - **Purpose**: create every new project from the workspace generators, unedited, before any change by hand.
  - Steps, one at a time with `--skipInstall`, then one `pnpm install`:
    `create-library iam-data --family platform --group shared --layer adapters` (`platform-shared-iam-data`),
    `create-library fin-data --family platform --group shared --layer adapters` (`platform-shared-fin-data`),
    `create-library data-contracts --family runtime-agnostic --group shared --layer contracts`
    (`runtime-agnostic-shared-data-contracts`), `create-platform-app db-migrate --e2e` (`platform-db-migrate-app`,
    `platform-db-migrate-e2e`), `create-platform-app audit` (`platform-audit-app`), `create-tooling-project schema`
    (`tools-schema`). Confirm each project's tags with `pnpm nx show project <name> --json`; add `drizzle-orm`,
    `drizzle-zod`, `zod` (`catalog:`) to the two domain libraries, `drizzle-orm` to `platform-shared-postgres` (its
    synopsis posted with the others), `zod` to `runtime-agnostic-shared-data-contracts`,
    `drizzle-kit` to `tools-schema`; the generated targets of every new project pass.

- [X] T033 [P] `platform-shared-postgres`: `withSettings`, `run`, `migrate` by domain, in `libs/platform/shared/postgres/src/`
  - **Purpose**: the library changes in `contracts/data-access.md` that the request context, the query builder, and
    per-domain migrations need (FR-058, plan approval item 2).
  - Steps: `src/settings.ts` `withSettings(db, settings, work)`: a transaction that first runs
    `set_config(name, value, true)` per setting, names matching `^ctx\.[a-z_]+$` (else `TypeError` naming it), and
    `setSettings(tx, settings)` exported alongside it for a transaction already open; `src/run.ts`
    `run(tx, query, parse)`: accepts only a Drizzle `SQL`, `select`, `insert`, or `update` query, compiled with
    `PgDialect`, rows through `parse`; strings and other values refused; `src/migrate.ts`
    `migrate(db, { folder, domain, identity, extensions })` (`extensions` required, each installed into `sys` before
    pending files run; ADR 0055): history
    in `sys.schema_migrations` (`domain`, `version`, `name`, `checksum`, `trace_id`, identity columns; key
    `(domain, version)`), filtered by `domain` (`^[a-z]{3,4}$`), each step inside `withSettings` from `identity`
    (`userId`, `appId`, `appVersion`, `traceId`, all required: `ctx.user_id`, `ctx.app_id`, `ctx.app_version`,
    `ctx.trace_id`), so seed rows and their change rows get the same identity and trace; lock, checksums, and
    forward-only rules unchanged; export `DB_MIGRATOR_GROUP = 'db_migrator'`. Unit tests in `src/tests/`; functional
    tests in `tests/functional/`: existing migration tests adapted to `sys` (bootstrap-created in the test), two
    domains' histories stay apart, settings never survive into the next transaction on a pooled connection.

- [X] T034 [P] `platform-shared-postgres`: `bootstrapTenant`, in `libs/platform/shared/postgres/src/bootstrap.ts`
  - **Purpose**: create a tenant's database, logins, and `sys` schema exactly as `contracts/roles.md` "Bootstrap"
    says (FR-044).
  - Steps: signature `bootstrapTenant(admin, { tenant, groups, logins }): Promise<{ created: boolean }>`; tenant
    `^[a-z][a-z0-9_]{1,30}$`; steps 1–4 of `contracts/roles.md` in order, each skipped when done: `CREATE DATABASE`
    runs from the admin's maintenance database outside any transaction, then the migrator is granted `CREATE` on the
    tenant database only; identifiers quoted by
    the library, passwords as literals quoted by the library and never logged. Functional tests (admin connection from
    `createTestDatabase`): first run `created: true`, second `false` and nothing changed; logins are `NOSUPERUSER
    NOCREATEDB NOCREATEROLE NOBYPASSRLS`; `PUBLIC` cannot connect; `sys` is owned by the migrator; a bad tenant name
    is refused before SQL runs; a failure's error text holds no password; the migrator can `CREATE SCHEMA` in the
    tenant database and cannot create anything in `public`.

- [X] T035 `tools-test-isolated`: `createTestTenant`, in `tools/test/isolated/src/postgres/`
  - **Purpose**: let functional tests connect as service logins (FR-035, FR-034, `contracts/tool-changes.md`).
  - Steps: `createTestTenant({ groups, bootstrap })` on the same container as `createTestDatabase`; tenant name
    `t_<random>`; random passwords; calls the given `bootstrap`; returns `name`, `logins` (one per login: `migrator`
    and each group, each `{ url, passwordFile }` with a passwordless `url` and a mode `0600` `passwordFile`), and
    `drop()` (removes the tenant database and its logins; group roles stay); export from the `postgres`
    entry point. Tests use a minimal bootstrap function written in the test, since the tool cannot import
    `platform-shared-postgres`. Depends on T034 only for the shape.

- [X] T036 [P] `tools-test-e2e`: `with-postgres --url-env`, in `tools/test/e2e/src/with-postgres.ts`
  - **Purpose**: pass the container URL to the migration job under `ADMIN_DATABASE_URL` (`contracts/tool-changes.md`).
  - Steps: `--url-env <NAME>` (default `DATABASE_URL`, name `^[A-Z][A-Z0-9_]*$`) sets that variable for `--setup` and
    the command; usage text updated; unit tests for parsing (default, custom, invalid name).

- [X] T037 `tools-schema`: `schema sync` and `schema add-sql`, in `tools/schema/`
  - **Purpose**: keep a domain's migrations, `migrations/tables.json`, and `erd.md` in step with its schema module,
    each migration named after what changed (FR-039, FR-040, `contracts/schema-dsl.md`, ADR 0046).
  - Steps: one `schema` bin (`tools/schema/bin/schema.js`, `package.json` `bin`), run from a domain library root;
    it imports `src/schema/index.ts` by path (no project dependency). `schema sync` compares the tables (read with
    `getTableConfig`) with `migrations/tables.json`, derives the migration name from the change, runs drizzle-kit
    `generate` with fixed flags (no `drizzle.config.ts`), appends the schema entry's `helperSql` for created tables
    (built: diffs keyed, fingerprinted `helperObjects` and `domainHelperObjects` and writes `lookupRows`/`lookupSql`;
    ADR 0055),
    and rewrites `tables.json` and `erd.md` (Mermaid `erDiagram` from the table objects, not from text); it fails on
    drizzle-kit stderr output (exit 0 on a rename question without a terminal), on disagreement with drizzle-kit,
    and when a recorded table's helper SQL would change (T059). `schema add-sql --name <words>` writes an empty,
    correctly numbered migration (built: `schema add-sql --name <words> --file <path>` validates and copies the SQL
    from `<path>`; ADR 0055). Unit tests for naming, comparison, the ERD writer, and sync runs on a plain Drizzle
    fixture in a temporary library (seed file then a column change keeps the seed bytes, critique R4-C3). The
    pre-commit hook that runs `nx affected -t schema-sync` is #108.

- [X] T038 [P] `runtime-agnostic-shared-data-contracts`: result envelope and metadata types, in `libs/runtime-agnostic/shared/data-contracts/src/`
  - **Purpose**: the dataset-independent shapes both the `fin` library and spec 012's browser use (FR-057, R17).
  - Steps: zod schemas and types for `DatasetQuery` (`dataset`, `filters`, `sort`, `page: { size, after }`),
    `ResultColumn` (`key`, `label`, `kind: 'date' | 'text' | 'money' | 'count' | 'number'`, `sortable`, `filters`),
    `ColumnMetadata` and `FieldConstraints` (`required`, `maxLength`, `min`, `pattern`, allowed values; built:
    `ColumnMetadata` includes `pii` and `constraints: FieldConstraints`, with `minValue` and `maxValue`),
    `RowsResult` and `SummaryResult` exactly as `contracts/data-access.md` "Generic result" (rows hold
    `string | number | null`; money, dates, `bigint`, and `numeric` values as strings, so no value passes through a
    JavaScript number; `resultId` uuid; `asOf` ISO with offset), and the trail `AuditEvent` shape (`at`, `schema`,
    `table`, `recordId`, `action`, `identity: { userId, appId, appVersion, dbRole }`, `traceId`, `spanId`, `values`);
    export from `src/index.ts`. Unit tests: valid examples parse; a row value that is an object and a bad `kind` fail;
    a summary without `groupBy` (totals over every match) parses. Built: `SummaryQuery.groupBy` is `{ column, part? }[]`,
    `SummaryRow` has `measures: [{ column, fn, value }]`, and `QueryRefusedError` has
    `{ dataset, field, reason, allowed }`.

- [X] T039 Schema helpers: columns, identity, soft delete, grants, metadata, in `libs/platform/shared/iam-data/src/helpers/`
  - **Purpose**: one place that gives every table its identity columns, soft delete, grants, and metadata
    (FR-038, FR-045, FR-048, FR-049, `contracts/schema-dsl.md`).
  - Steps: `domain(name, { dependsOn })` (name `^[a-z]{3,4}$`), `table(domain, name, { kind, softDelete?, grants,
    columns })`, `column(builder, { meta, rules })` (not `column.*` with `.meta()`/`.check()`); every table gets `created_at timestamptz not null
    default now()` (indexed), `created_by_user_id uuid not null default current_setting('ctx.user_id')::uuid`,
    `created_by_app_id text not null default current_setting('ctx.app_id')`, `created_by_app_version text not null
    default current_setting('ctx.app_version')`, `created_by_db_role text not null default current_user`;
    callers can never supply an identity column: `INSERT` is granted per column, never on the identity columns,
    `owner_user_id` (T040), or any `deleted_*` column, so an insert that names one is refused (critique R6-C3); `softDelete: true` adds
    the five `deleted_*` columns with an all-or-none check, `UPDATE (deleted_at)` only for roles granted
    `soft-delete`, and a `BEFORE UPDATE` trigger (not `SECURITY DEFINER`) that, when `deleted_at` is set, fills
    `deleted_by_user_id`, `deleted_by_app_id`, `deleted_by_app_version` from the context and `deleted_by_db_role`
    from `session_user`, and refuses any other change to them; grants per role from `grants` (never `DELETE`,
    `TRUNCATE`, `REFERENCES`, `TRIGGER`), plus `USAGE` on the schema for every granted role in the migration that
    creates the schema;
    metadata per column (`label`, `kind`, `sort`, `filter`, `group`, `aggregate`, `pii`, `display`, and `constraints`
    derived from the column and its checks) exported as plain data; a table without `kind` does not type-check.
    Export from the `./schema` subpath. Unit tests on table objects and the metadata export, and a type test that a
    table without `kind` fails to compile; functional tests: an insert that supplies any identity column is refused,
    and a soft delete records the context's user, app, version, and the executing login. Built: the `set_identity`
    `BEFORE INSERT` trigger also overwrites the `created_*` columns for every role (critique R8-C4).

- [X] T040 Schema helpers: user-data tables and change tables, in `libs/platform/shared/iam-data/src/helpers/`
  - **Purpose**: row-level security and change records, each with its event's trace, that no table can lack (FR-046,
    FR-050, FR-051, `contracts/roles.md`, data-model.md).
  - Steps: `kind: 'user-data'` adds `owner_user_id uuid not null default current_setting('ctx.user_id')::uuid
    references iam.users`, its index, `ENABLE` and `FORCE` row-level security, and the policies of
    `contracts/roles.md` (acting user, record owner, accessible rows), generated from the table's grants:
    `read_accessible_non_deleted` (select) for roles granted only `select`, also requiring `deleted_at IS NULL`;
    `read_accessible_all` (select) for roles granted `soft-delete`, without it (PostgreSQL checks an `UPDATE`'s new
    row against the select policy, so a policy that hid deleted rows would refuse every soft delete; the library
    filters them for the writer); `insert_own` (insert with check); `update_accessible` (update; using and with
    check); and `audit_read_every_user` (select, `true`) for `audit_reader`. Kinds `user-data`, `reference`, and
    `system` per `contracts/schema-dsl.md` (critique R6-C8). Every table except change tables and
    `sys.schema_migrations` has one change table, `<record>_changes`, from `changesOf(table)`: a Drizzle table (`id`;
    `<record>_id` referencing the record; `owner_user_id` referencing the row owner's users table when the record has
    one; `kind` `created` / `soft_deleted` (later `updated`), the audit action words; `before jsonb`; `after jsonb not
    null`, images holding every value as text; `trace_id text not null` checked as 32 lowercase hex; `span_id text`
    checked as 16 lowercase hex when present; identity; indexes on `created_at`, `<record>_id`, and `trace_id`; for
    user data, the policies `audit_read_every_user` and `history_insert` for `db_migrator`). Its name comes from the
    singular record name (`ies` → `y`, else drop the final `s`), so `table()` refuses a name that is not plural and a
    table without exactly one primary-key column. Each domain's schema entry exports it
    (`export const expenseChanges = changesOf(expenses)`), so drizzle-kit creates it and it appears in `erd.md` and
    `tables.json`; `requiredTables(table)` returns `[changesOf(table)]` for a record table and `[]` for a change
    table, and the entry re-exports it with `helperSql`. The record's change trigger is `SECURITY DEFINER`, owned by
    the migrator, `SET search_path = pg_catalog`, with every name schema-qualified; an insert is kind `created`, an
    update that sets `deleted_at` is kind `soft_deleted`, and any other update raises `feature_not_supported`; it
    copies the actor from the triggering row's identity columns with `session_user` as the database role (inside the
    function `current_user` is the migrator), and takes `trace_id` from `current_setting('ctx.trace_id')` and
    `span_id` from `current_setting('ctx.span_id', true)` (null when absent, as in migration runs), so a missing trace
    aborts the transaction (critique R6-C4). Change tables have a refuse-change trigger and `SELECT` for
    `audit_reader` only; the change table of a user-data table also forces row-level security; the change tables of
    reference and system tables do not force it (critique R6-C1). Every table, including change tables, gets a
    `BEFORE DELETE` row trigger and a `BEFORE TRUNCATE` statement trigger that call `sys.refuse_change()` (as
    `sys.schema_migrations` does), so even the owning migrator cannot hard-delete or empty a table (FR-045, critique
    R7-C2); change tables' refuse-change triggers also cover `UPDATE`. SQL the schema builder cannot express (the
    change trigger, refuse triggers, grants, `FORCE` row-level security) is produced by T030's mechanism. In
    `tools/schema`, `schema sync` reads the entry's optional `requiredTables` export and refuses (exit 1, nothing
    written) when a required table is not exported; when change tables are created with their record tables, the
    migration is named after the record tables only. Unit tests on the produced definitions and SQL statements for a
    test table, and on the tools-schema check; functional tests on the fixture schema. Built: `changesOf` and the
    triggers copy `created_*` on insert, `updated_*` on update, and `deleted_*` on soft delete
    (`actor('created' | 'updated' | 'deleted')`), with `session_user` as the database role; helper SQL is emitted as
    keyed, fingerprinted `helperObjects` and `domainHelperObjects` (ADR 0055, ADR 0056).

- [X] T041 Remove the chat app's migrations and `migrate` command (plan approval item 5)
  - **Purpose**: the chat app's tables move to `fin` (here) and `chat` (spec 012); no service holds a migration
    login (FR-028).
  - Steps: delete `apps/platform/chat/app/migrations/` and the migrations functional test; `apps/platform/chat/app/src/main.ts`
    keeps only serving (any argument → exit 1 with usage); `build.config.ts` drops `files: ['migrations']`; remove the
    `migrate` script; `apps/platform/chat/e2e` drops its migrate check (moves to T048). Settings stay as built until
    spec 012.

- [X] T042 [P] Secrets reader and the test passwords (ADR 0043, FR-059)
  - **Purpose**: no password in the repo or in a URL setting; every process reads passwords from files, and tests use
    random ones.
  - Steps: `libs/platform/shared/postgres/src/config.ts` `DatabaseConfig.passwordFile?`: read the file, remove one
    trailing newline only, refuse a URL that already holds a password together with `passwordFile`
    (`DatabaseConfigError`, never naming the file's contents); unit and functional tests (connect with a password
    file). `tools/test/isolated/src/postgres/global-setup.ts`: random password per run (`randomBytes`) instead of
    `test`, `tools/test/isolated/README.md` line 76 updated. `tools/test/e2e/src/with-postgres.ts`:
    `--secrets-dir-env <NAME>` per `contracts/tool-changes.md` (temporary folder, `<dir>/admin` mode `0600`, removed
    on every exit path, password left out of the URL); unit tests. `.gitignore`: `apps/platform/db-migrate/app/.local/`.

**Checkpoint**: tools, library changes, helpers, and the generated projects pass §5 verification; no domain yet.

---

## Phase 4: User Story 1 - Install a tenant from nothing (Priority: P1) 🎯 MVP

**Goal**: an operator bootstraps a tenant and runs the migration job; a developer gets the same locally with sample
data.

**Independent Test**: bootstrap and migrate an empty server; the tenant has `iam`, `fin`, and `sys`, roles, grants,
policies, categories, and the seeded users; a second run changes nothing.

- [X] T043 [P] [US1] `iam` schema module, migrations, and seeds, in `libs/platform/shared/iam-data/`
  - **Purpose**: the identity domain every other domain refers to (data-model.md "iam").
  - Steps: `src/schema/` (one file per table, `index.ts`) with `iam.users` (`kind: 'system'`; `id uuid` primary key; `kind text not null`, `person` or `system`;
    `system_name text`, unique, null for people; identity, soft delete; no row-level security) and `iam.apps` (`id
    text` primary key, `description text not null`, identity, soft delete; also `kind: 'system'`); grants per `contracts/roles.md`
    (`fin_reader` and `fin_writer`: `SELECT (id, kind, deleted_at)` on users, `SELECT (id, deleted_at)` on apps;
    `audit_reader`: `SELECT`); the change tables `userChanges` and `appChanges` (`changesOf`) and `requiredTables`
    exported from the entry, and any loop over the entry's exports skips change tables, which are not record tables;
    `schema-sync` (uncached) and `schema-add-sql` scripts; generated
    migration, then an `add-sql` migration seeding the local user and the users whose `system_name` is `db-migrate` and
    `audit`, with fixed ids, and apps `platform-db-migrate-app`, `platform-chat-app`, `platform-audit-app`, and
    granting `audit_reader` `USAGE ON SCHEMA sys` and `SELECT ON sys.schema_migrations` (critique R6-C3); generated
    `erd.md`. Exports
    `iamGroups = ['audit_reader']`, `LOCAL_USER_ID`, `SYSTEM_DB_MIGRATE_USER_ID`, `SYSTEM_AUDIT_USER_ID`, and
    `iamDomain = { name: 'iam', migrations: <source folder> }` (used only by build configs and tests; the built job
    never reads a source path), all from the package root, where `fin` imports `users` from. Built: `iamDomain` is a
    `DomainDescriptor` (`describeDomain`), and `groupsOf` replaces `iamGroups` (#142). Schema helpers: the
    `indexes` table option (`contracts/schema-dsl.md`), with unit tests.

- [X] T044 [US1] `fin` schema module, migrations, and seeds, in `libs/platform/shared/fin-data/`
  - **Purpose**: the finance domain (data-model.md "fin").
  - Steps: `src/schema/` (one file per table, `index.ts`) exactly as `contracts/schema-dsl.md`, with the same scripts as T043: `fin.categories` (`kind: 'reference'`; `id text`
    primary key, `label text not null`, `position smallint not null`); `fin.expenses` (`kind: 'user-data'`,
    `owner: () => users.id`, `softDelete`; `id bigint generated always as identity`; `spent_on date not null`;
    `description text not null` with `check (char_length(btrim(description)) BETWEEN 1 AND 200)`, stored as given,
    `pii: 'possible'`; `category_id text not null references fin.categories`; `amount numeric(12,2) not null` with
    `check (amount > 0)`; `indexes: [['ownerUserId', 'spentOn']]`) with the metadata in data-model.md
    (`categoryId`'s `allowedValues` is null, `contracts/schema-dsl.md` "Metadata"); their change tables `categoryChanges` and
    `expenseChanges` (`changesOf`) and `requiredTables` exported from the entry; grants per `contracts/roles.md`;
    `dependsOn: ['iam']`;
    generated migration, then an `add-sql` migration seeding `food`, `transport`, `housing`, `utilities`,
    `entertainment`, `health`, `other` with labels and positions; generated `erd.md`. Exports `finGroups =
    ['fin_reader', 'fin_writer']`, `finDomain = { name: 'fin', migrations: <source folder> }`, `finDatasets` (plain
    data, no Drizzle types; built from the record tables only, so it skips the exported change tables). Not parallel
    with T043, since `fin` imports `iam` (critique R8-C19). Built: `finDomain` is a `DomainDescriptor`
    (`describeDomain`), and `groupsOf` replaces `finGroups` (#142).

- [X] T045 [US1] `platform-db-migrate-app` commands, in `apps/platform/db-migrate/app/src/`
  - **Purpose**: the job that bootstraps tenants and applies every domain's migrations (FR-028, FR-031,
    `contracts/cli.md`).
  - Steps: first, `tools/build`: `files` also accepts `{ from, to }` entries (`from` any path, `to` a path inside the
    output folder; no knowledge of domains), with unit tests and the `tools/build` README. Then
    `node main.js secrets-init | bootstrap | migrate | install`, replacing the generated HTTP server
    (`src/server.ts` and its test are removed: the job opens no port); each command reads only its settings
    (`ADMIN_DATABASE_URL`, `MIGRATOR_DATABASE_URL` (neither holding a password), `TENANT`, `SECRETS_DIR`), reported
    all at once, no URL or password in any message; the app version is `version` in the `package.json` beside
    `main.js` (`contracts/cli.md`); `secrets-init` checks the tenant with `platform-shared-postgres`'s exported
    `isTenantName` (the rule `bootstrapTenant` uses) and keeps every path inside `SECRETS_DIR`; `secrets-init --tenant <name>` writes a
    random value (32 bytes, base64url) for `<SECRETS_DIR>/admin` and each `<SECRETS_DIR>/<tenant>/<login>` that does
    not exist, mode `0600`, never overwriting or printing one; `bootstrap` calls `bootstrapTenant` with
    `groupsOf(orderDomains([iamDomain, finDomain]))` and the passwords from `SECRETS_DIR`, and prints `created` or `exists`; `migrate` applies `iam` then `fin` with
    `migrate(db, { folder: <main.js folder>/migrations/<domain>, domain, identity, extensions: REQUIRED_EXTENSIONS })`, identity being
    `SYSTEM_DB_MIGRATE_USER_ID`, `platform-db-migrate-app`, the app version, and a fresh W3C trace id per run (logged), and
    prints each file or `nothing to apply`; `install` runs both, deriving the migrator URL from the admin URL; every
    connection uses a URL without a password plus `passwordFile` (`<SECRETS_DIR>/admin` for the admin,
    `<SECRETS_DIR>/<tenant>/migrator` for the migrator); each command runs inside `platform-shared-logging`'s
    `withRequestContext` with its run's trace id before its first log line (critique R6-C15); exit 0 or 1. `build.config.ts`:
    `bundleDependencies: true`, `external: ['pg-native']` (comment: `pg` loads it only in forced native mode, ADR
    0032), `files: [iamDomain, finDomain].map((d) => ({ from: d.migrations, to: `migrations/${d.name}` }))`. Unit tests for argument parsing, settings,
    `secrets-init` (creates missing files with mode `0600`, never overwrites, prints no value), reading
    `SECRETS_DIR`, URL derivation, and reading the app version.

- [X] T046 [US1] Install functional tests, in `apps/platform/db-migrate/app/tests/functional/`
  - **Purpose**: prove US1 scenarios 1–4 and FR-028a against a real server.
  - Steps: on an empty test server, a tenant from `createTestTenant` (a random name, so test files run in parallel)
    bootstrapped with the job's groups, then the job's `migrate`: schemas `iam`, `fin`, `sys` exist and `public` has
    no objects and refuses `CREATE`; the group and login roles exist; seven categories; the three seeded users and
    the apps; history rows, seed rows, and their change rows recorded as `SYSTEM_DB_MIGRATE_USER_ID` with the run's
    trace id (scenario 1); a second `migrate` applies nothing
    (scenario 2); two `migrate` runs started together apply each file once (scenario 3); with two tenants, each
    tenant's logins fail to connect to the other database (scenario 4). Assertions read as the tenant's
    `audit_reader` and the catalogues.

- [X] T047 [US1] Local tenant and sample data, in `apps/platform/db-migrate/app/`
  - **Purpose**: one documented way to get a local tenant with sample expenses (FR-030, US1 scenario 5).
  - Steps: `compose.yaml` (one `postgres:17.11-alpine` service, host port `${CAPSTONE_DB_PORT:-5432}`, named volume,
    `.local/secrets` mounted read-only at `/run/secrets/capstone` and `POSTGRES_PASSWORD_FILE` set to
    `/run/secrets/capstone/admin` (the path inside the container); no password in the file); the local
    secrets come from `secrets-init` for tenant `local` into `.local/secrets/` (gitignored, T042); `dev/sample-expenses.sql`: about 60
    expenses over the last three months for the local user across every category, run through the writer login as one
    `BEGIN … COMMIT` that first calls `set_config(…, true)` for `ctx.user_id` (the local user), `ctx.app_id`,
    `ctx.app_version`, and `ctx.trace_id` (transaction-local settings end with an autocommit statement), then inserts
    only `spent_on`, `description`, `category_id`, and `amount`, so identity and change records (with the trace) fill
    as in real use (critique R6-C5); Nx targets `db-up`
    (`secrets-init`, then Compose), `db-install` (build then `install` with `SECRETS_DIR=.local/secrets`), `db-seed`,
    `db-down`, each `cache: false`.

- [X] T048 [US1] `platform-db-migrate-e2e`: the build output runs alone, in `apps/platform/db-migrate/e2e/`
  - **Purpose**: prove US1 scenario 6 and FR-031 from `dist/` (the migrate check removed from the chat e2e in T041).
  - Steps: first, `tools-test-e2e`: `createE2EConfig` accepts neither `webServer` nor `cdn`
    (`contracts/tool-changes.md`), with unit tests and the README. The job opens no port, so it cannot be a Playwright
    web server: the `e2e` script is `with-postgres --url-env ADMIN_DATABASE_URL --secrets-dir-env SECRETS_DIR --
    playwright test`, one database for the whole run; the tests run `node <copy>/main.js secrets-init --tenant e2e`,
    then `install` with `TENANT=e2e`, where `<copy>` is the build output copied to a temporary folder outside the
    repository, so no source migration folder is reachable; tests: the output holds no `node_modules` and
    `migrations/iam` and `migrations/fin`, and the job installs a tenant; a second `migrate` prints `nothing to
    apply`; the generated health test is removed; `package.json` `dependsOn` the app's `build`.

**Checkpoint**: US1 works from build output and locally (MVP).

---

## Phase 5: Metadata model and User Story 2 - Each user sees and changes only their own records (Priority: P2)

**Goal**: the user-facing shape of every dataset comes from schema metadata by fixed rules (amended 2026-11-04,
owner; research R21, R22); finance data is reached only through the `fin` library inside a request context, and
PostgreSQL enforces ownership and least privilege.

**Independent Test**: with two users' expenses, each service login sees only the context user's rows with or without
an owner filter; forbidden writes are refused; lists show references by value, never ids; `like` matches a typo.

- [X] T066 [US2] Data contracts for the metadata model, in `libs/runtime-agnostic/shared/data-contracts/src/`
  - **Purpose**: one shape for column metadata, results, and history events (FR-057, FR-062).
  - Steps: `columnMetadata` v2 `{ key, role, type, filters, sortable, group, aggregates, values, measure, pii,
    constraints }` with no `label` or `display`; `resultColumn` merged into it; `filterOperator` adds `like`; rows
    `{ ref, values }` (`ref` null in summaries); `auditAction` adds `updated`; a history event shape
    `{ at, kind, by, ref, changes: [{ column, before, after }] }`; `auditEvent.identity` adds `userName` (the display
    name from `iam.user_profiles`) next to `userId` (amended 2026-11-04). Unit tests for each schema.

- [X] T067 [US2] Schema helpers: roles, references, lookups, updates, in `libs/platform/shared/iam-data/src/helpers/`
  - **Purpose**: metadata deduced from every column, and the database side of updates (FR-038, FR-045, FR-046,
    FR-048, FR-050, FR-055, FR-060).
  - Steps: role deduction (data-model.md "Column roles") with one `role` override; `meta` reduced to `pii`,
    `measure`, `role`; type → operators, group, aggregates; `datasetMetadata` lists visible columns only, references
    under their own key with the value column's type and value set; `value` on a table and `lookup(domain, name, { columns, value, values, grants })` (unique
    value column, soft delete, declared rows as helper SQL for the seed migration); `updated_*` columns and their
    `BEFORE UPDATE` trigger on every record table; foreign keys from every `*_by_user_id` column to `iam.users`;
    the `update` grant (`UPDATE` on dimension and measure columns); the change trigger records `updated` and refuses
    changes to key, identity, and internal columns; `read_accessible_changes` on user-data change tables for roles
    granted only `select`; `update_accessible` for roles granted `update` or `soft-delete`; `recordInfo(table)`.
    Unit tests for deduction, metadata, and the generated SQL; functional tests in `tests/functional/helpers.test.ts`
    for an update, a refused key change, and the owner read policy on changes.

- [X] T068 [P] [US2] Matcher, in `libs/platform/shared/iam-data/src/helpers/matcher.ts`
  - **Purpose**: the `like` operator behind one swappable module (FR-061, ADR 0049).
  - Steps: the `Matcher` interface (built as `{ name, extension, index, condition }`, with `migrate()` installing
    `REQUIRED_EXTENSIONS`, ADR 0055; contracts/schema-dsl.md "Matcher"); `pgTrgmMatcher` (`CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA sys`, `GIN (<column>
    sys.gin_trgm_ops)`, `<column> OPERATOR(sys.%) <term>` as an inline Drizzle `SQL`); the one selection line; the
    helpers emit the setup and an index for every text dimension. A shared functional test suite taking any
    `Matcher`: a typo matches, an unrelated word does not, `%` and `_` are literal, and `EXPLAIN` shows the index in
    use on a table large enough to choose it.

- [X] T069 [US2] `tools-schema`: lookup rows and matcher SQL, in `tools/schema/src/`
  - **Purpose**: generated migrations carry lookup rows and the matcher's setup and indexes (FR-039, FR-060, FR-061).
  - Steps: `schema sync` writes a lookup's declared rows into the domain's seed migration and the matcher's setup and
    indexes with the tables that need them; `tables.json` records lookup values. No upgrade logic (replacing helper
    functions, diffing lookup values against applied migrations): open a Backlog issue for it, for go-live. Unit tests
    with a fixture domain.

- [X] T070 [US2] `iam`: user profiles and regenerated migrations, in `libs/platform/shared/iam-data/`
  - **Purpose**: user names to show, and migrations in the final shape (FR-052, FR-039 pre-live rule).
  - Steps: `iam.user_profiles` (`user_id` key and 1:1 foreign key, `display_name` with `pii: 'possible'`; its change
    table); `users` declares `value: () => userProfiles.displayName`; `users.kind` and change `kind` as inline value
    lists; grants per contracts/roles.md; delete `migrations/` and regenerate with `schema sync`, then the hand-written
    seed (`schema add-sql`) with the three users, their profiles (`Local developer`, `Migration job`,
    `Audit export`), the apps, and the `sys` grants; `erd.md` and `tables.json` regenerated. Update the install
    functional tests (T046) for the new tables.

- [X] T071 [US2] `fin`: categories lookup, expenses overrides, regenerated migrations, in `libs/platform/shared/fin-data/`
  - **Purpose**: the `fin` schema in the metadata model (FR-055, FR-060).
  - Steps: `categories` as `lookup()` with its seven values and no `position`; `expenses` with only its overrides
    (`pii` on `description`, measure `{ unit: 'currency', currency: 'USD' }` on `amount`) and the `update` grant for
    `fin_writer`; `finDatasets` holds `expenses` only; delete `migrations/` and regenerate with `schema sync`; update
    the db-seed sample SQL (T047) where it names `position` or anything else that changed.

- [X] T072 [US2] Reinstall the local tenant (owner-approved step), in `apps/platform/db-migrate/app/`
  - **Purpose**: the local tenant matches the regenerated migrations.
  - Steps: after the owner approves: `pnpm nx run platform-db-migrate-app:db-down`, remove the Compose volume,
    `install`, `db-seed`; check the 60 sample expenses and the profile names are present.

- [X] T049 [P] [US2] `withDataContext`, in `libs/platform/shared/iam-data/src/context.ts`
  - **Purpose**: every unit of work names its user, app, version, and trace, or does not run (FR-047).
  - Steps: validate `userId` (uuid), `appId`, `appVersion` (semver), `traceId` (32 lowercase hex), `spanId?` (16
    lowercase hex); check the user and app exist and are not soft-deleted. Both checks are one query, and every setting is set in one
    statement (`SELECT set_config(...), set_config(...)`); if `withSettings` (T033) still sends one statement per
    setting, change it here, so a unit of work costs two round trips before its own queries. Then `withSettings` with `ctx.user_id`,
    `ctx.app_id`, `ctx.app_version`, `ctx.trace_id`, `ctx.span_id`, all inside `platform-shared-logging`'s
    `withRequestContext(traceId, …)`; unknown user or app → `RequestContextError`, nothing runs. Built:
    `setSettings(tx, settings)`, exported from `platform-shared-postgres`, is called by `withDataContext`. Unit tests for
    validation; functional tests (as `fin_writer`) for unknown and soft-deleted users and apps, and that a line
    logged inside the unit of work carries the trace id.

- [X] T050 [P] [US2] Metadata-driven list and summary, in `libs/platform/shared/fin-data/src/operations/`
  - **Purpose**: generic, exact, deterministic reads for any dataset in the metadata (FR-053, FR-055, FR-057,
    US2 scenarios 7, 10, 11).
  - Steps: `listDataset(tx, query)` and `summarizeDataset(tx, query)` returning `RowsResult` / `SummaryResult`;
    every column, operator, sort, group, and measure checked against `finDatasets` first (`QueryRefusedError` naming
    it, before SQL; operators `eq`, `in`, `contains`, `like`, `range`, each as the column's type allows); references
    joined from the foreign key metadata and selected, filtered, grouped, and sorted by their value (category `Food`,
    the created-by display name); `like` through the selected matcher's `condition()`; `contains` as `ILIKE` with
    `%`, `_`, and `\` escaped; page size 1–`maxPageSize` (default 200); order: the requested sort, then `created_at`
    ascending, then the primary key ascending (FR-053); keyset cursor as base64url of the last row's sort values and
    id, bound to a hash of the query (a cursor from another query is refused; `bigint` keys kept as strings); rows
    `{ ref, values }` with `ref` the base64url primary key and only visible columns in `values`, no labels; sums and
    averages in SQL on `numeric`, returned as strings; soft-deleted rows left out; queries built with Drizzle's
    builder and run through `run`. Unit tests for checking and cursor encoding; functional tests as `fin_reader` with
    two users: exact totals (`"0.30"` from `"0.10"` + `"0.20"`), filters by category value and created-by name,
    `like` matching a typo, grouping by category and month, paging across pages ascending and descending with no gaps
    or repeats, and no key or internal column in any result. Built: `SummaryRow` has `measures: [{ column, fn, value }]`,
    `groupBy` is `[{ column, part? }]`, and `QueryRefusedError` is `{ dataset, field, reason, allowed }`.

- [X] T051 [P] [US2] `expenseValues`, `addExpense`, `updateExpense`, `softDeleteExpense`, in `libs/platform/shared/fin-data/src/operations/`
  - **Purpose**: the user commands, validated once from the schema (FR-056).
  - Steps: `expenseValues` from `drizzle-zod` plus the column rules and value sets: `spentOn` an ISO date,
    `description` 1–200 characters after trimming (stored untrimmed), `categoryId` (not `category`) one of the lookup's
    values, such as `'Food'` (resolved to its key in SQL), `amount` matching `^\d{1,10}(\.\d{1,2})?$` and greater than zero;
    `addExpense(tx, values, { timeZone, now })` adds "not after today" in `timeZone`, which the caller must pass (no
    library default; services read their `TIME_ZONE` setting, default `America/New_York`), and returns the stored row
    as `{ ref, values }`; `updateExpense(tx, ref, values, { timeZone, now })` validates each given value, changes only
    dimension and measure columns, and returns the row; `softDeleteExpense(tx, ref)` sets only `deleted_at`;
    `NotFoundError` for an unknown, another user's, or already deleted row; a malformed `ref` refused before SQL.
    Unit tests for each value rule and for a date that is today in one zone and tomorrow in another; functional tests
    as `fin_writer`. Built: in `expense-commands.ts`, with `valueSchema(table)` and `writableColumns(table)` from
    `iam-data/src/helpers/value-schema.ts`; `now` in `CommandOptions` is optional; `softDeleteExpense` returns `void`.

- [X] T073 [P] [US2] Auditable views, in `libs/platform/shared/fin-data/src/operations/record-history.ts`
  - **Purpose**: a user sees when their records' values changed or a row was deleted (FR-062).
  - Steps: `recordHistory(tx, { dataset, ref })` and `changesSince(tx, { dataset, since })` read the dataset's change
    table (through `read_accessible_changes`), compare `before` and `after` to list the changed visible columns,
    resolve references to values and `created_by_user_id` to the display name, and return history events (T066) in
    time order. Functional tests as `fin_reader`: an add, two updates, and a soft delete give four events with the
    right changed fields (`Food` → `Transport`); `changes` lists data columns only (`soft_deleted` has `changes: []`);
    `changesSince` after the first update returns the later two (`updated` and `soft_deleted`, since `>` excludes the
    first update's own timestamp); B's history is not visible to A, and no visible history returns `[]`.

- [X] T052 [US2] Isolation and least-privilege functional tests, in `libs/platform/shared/fin-data/tests/functional/isolation.test.ts`
  - **Purpose**: prove US2 scenarios 1–6, 8, 9, SC-002, and SC-007 as the service logins.
  - Steps: with `createTestTenant` and two users' expenses: a query with no owner filter in A's context returns only
    A's rows (1); inserting an expense owned by B in A's context is refused and nothing is saved (2); `fin_reader`
    insert and update are refused, and a `fin_writer` insert naming `deleted_at` is refused (3; critique R6-C3); every service login's `DELETE` on any table and update of a change record are
    refused (4); A's soft-deleted expense is gone from `listDataset`, a direct `SELECT` as `fin_reader` cannot see it, and
    `audit_reader` still reads it with its deleted fields (5); reads and writes with no request context are refused (6);
    A updates their expense and the row and an `updated` change record show it (8); updating B's expense, A's
    soft-deleted expense, or a key, identity, or internal column is refused and nothing changes (9); `fin_reader`
    reads only A's change records; no service login can `CREATE`, `ALTER`, or `DROP` a table (SC-007).

**Checkpoint**: US1 and US2 pass.

---

## Phase 6: User Story 3 - Every record says who, what, and when (Priority: P3)

**Goal**: identity and change records, each with its event's trace, are filled by the database on every event, and
fail closed.

**Independent Test**: add and soft-delete an expense with a known trace id; every identity field and change record,
with its trace, is right.

- [X] T053 [US3] Identity and history functional tests, in `libs/platform/shared/fin-data/tests/functional/identity-history.test.ts`
  - **Purpose**: prove US3 scenarios 1–6, FR-048, FR-050, FR-051, and SC-004.
  - Steps: in a context (user, `platform-chat-app` 0.1.0, trace id) add an expense: its row holds `created_at`, the
    user, app, version, and `created_by_db_role` = the writer login, with no value passed by the code (1); one change
    record (`created`, `before` null, `after` the stored expense with the amount as a decimal string, the context's
    trace id) exists (2), also in a context with no span id (null `span_id`); with a span id that fails the change
    table's check (set through `withSettings` directly), the add fails and neither the expense nor a change record
    exists (3); a soft delete fills the deleted fields, writes a change record of kind `soft_deleted` with the
    delete's trace id, and the row stays (4; critique R6-C4); every login's update and delete of change records is
    refused, including the migrator, and the migrator login's `DELETE` and `TRUNCATE` of `fin.categories`,
    `iam.users`, `fin.expenses`, and `fin.expense_changes` are refused (5; critique R7-C2); change rows record the
    writer login, not the migrator, as their database role; an update fills `updated_at` and the `updated_by_*`
    columns and writes a change record of kind `updated` with the values before and after and the update's trace id
    (6; amended 2026-11-04). Built: the migrator's `DELETE` on a `FORCE ROW LEVEL SECURITY` table matches 0 rows
    (filtered by row-level security before the trigger), and `TRUNCATE` of a referenced table fails with `0A000` before
    its trigger.

- [X] T054 [US3] Whole-schema checks from the catalog, in `apps/platform/db-migrate/app/tests/functional/schema-rules.test.ts`
  - **Purpose**: prove SC-003 for every table, present and future, from the installed database rather than by hand.
  - Steps: after `install`, query `pg_catalog`: every table in `iam`, `fin`, and `sys` has the five identity columns
    and an index on `created_at`; every record table has the five `updated_*` columns and foreign keys from its
    `*_by_user_id` columns to `iam.users` (amended 2026-11-04); every text dimension has the matcher's index; every table except change tables and `sys.schema_migrations` has a
    `<record>_changes` table, and every change table has `trace_id` and `span_id` and an index on `trace_id`; every
    user-data table has `relrowsecurity` and `relforcerowsecurity` and the
    `read_accessible_non_deleted`, `read_accessible_all`, `insert_own`, `update_accessible`, and
    `audit_read_every_user` policies, and its change table `read_accessible_changes`; no
    group role holds `DELETE`, `TRUNCATE`, `REFERENCES`, or `TRIGGER`; every table has the `BEFORE DELETE` and
    `BEFORE TRUNCATE` refusal triggers (critique R7-C2); `public` holds nothing.

- [X] T055 [US3] No secrets or personal values in logs, in `libs/platform/shared/fin-data/tests/functional/logging.test.ts` and `apps/platform/db-migrate/app/tests/`
  - **Purpose**: prove SC-008 and FR-052 for the paths built here.
  - Steps: the logging rule in the libraries: errors and log lines never include bound parameters, row values, or
    values of `pii: 'possible'` columns (`QueryRefusedError` and validation errors name the field, never the value;
    database errors keep only their code and constraint name). Capture log output through a `stream` passed to
    `createLogger` for a refused add, a validation error, and a database error in the middle of a transaction, each
    with the description `lunch with Jane Smith`, and for a migration job run with a wrong password; neither the
    description, the password, nor a full database URL appears, and the failed migration run's stderr carries its
    trace id (critique R6-C15). Also check a failing functional test's error output (a deliberately refused
    connection inside the test) never contains the password (SC-008 test reports).

**Checkpoint**: US1–US3 pass.

---

## Phase 7: User Story 4 - Extract an audit trail (Priority: P4)

**Goal**: an auditor gets the database side of any trail as JSON, through the audit login.

**Independent Test**: after US3's add and soft delete, export by expense, user, and trace; each returns the same
events, with identity, in time order.

- [X] T056 [P] [US4] Trail readers, in `libs/platform/shared/iam-data/src/audit-iam.ts` (`auditIam`) and `libs/platform/shared/fin-data/src/audit-fin.ts` (`auditFin`), sharing `auditDomain` in `iam-data/schema`
  - **Purpose**: each domain reads its own part of a trail, without one domain reading the other's tables and
    without a dependency between them.
  - Steps: each domain library exports a reader returning `AuditEvent`s (T038) for `{ recordId } | { userId } |
    { traceId }` over its records and their change records (with trace and span ids), soft-deleted rows included
    (readers query the exported change tables, e.g. `expenseChanges`, and never use `listDataset`); "by user" means
    rows whose `created_by_user_id`, `updated_by_user_id`, or `deleted_by_user_id` is that user; events include kind
    `updated`, and each event's identity carries `userName` from `iam.user_profiles` beside `userId` (amended
    2026-11-04). Functional tests as `audit_reader`.

- [X] T057 [US4] `platform-audit-app export`, in `apps/platform/audit/app/src/`
  - **Purpose**: the audit export command (FR-054, `contracts/cli.md`).
  - Steps: the composer lives here (the app already depends on both domain libraries): it calls each domain's
    reader and sorts events by `at`, then table and id. `node main.js export --expense <id> | --user <uuid> | --trace
    <trace id>` with `AUDIT_DATABASE_URL` and `AUDIT_DATABASE_PASSWORD_FILE`; runs inside `withDataContext` as
    `SYSTEM_AUDIT_USER_ID`; writes one JSON document `{ query, events }` to stdout as the command's result, logs to stderr; never logs
    values of `pii: 'possible'` columns; exit 0 or 1. Build options as T045 (no `files`). Unit tests for arguments;
    functional tests for US4 scenarios 1–4: by expense (after an update and a soft delete, the row and its `updated`
    and `soft_deleted` change records are in the trail; amended 2026-11-04); by user, for a normal user (their `fin` events) and for `SYSTEM_DB_MIGRATE_USER_ID`
    (the `iam` seed rows), soft-deleted rows included; by trace, through the change rows' `trace_id`; the audit login
    reads every user's rows and its writes are refused. Each event's identity has `userId` and `userName` (the display
    name from `iam.user_profiles`; amended 2026-11-04).

**Checkpoint**: US1–US4 pass.

---

## Phase 8: User Story 5 - A developer changes a schema safely (Priority: P5)

**Goal**: the generated files cannot drift from the schema module, and a generated change applies to an installed
tenant.

**Independent Test**: change a schema module; `schema-sync` writes the next migration and `erd.md`, a second run
writes nothing, and the new migration applies with rows kept.

- [X] T058 [US5] Drift and custom-migration tests, in `tools/schema/src/tests/`
  - **Purpose**: prove US5 scenarios 1 and 3 and SC-006.
  - Steps: with the tool's fixture module in a temporary library: add a column → `schema sync` writes a migration
    named after the column and an updated `erd.md`, and a second sync writes nothing; `schema add-sql --name
    backfill_fin_expenses_note --file <path>` → validates and copies the checked SQL from `<path>` (rather than
    creating an empty file) as the file numbered after the last, and records its sha256 in `tables.json` (ADR 0055). The pre-commit hook (#108) covers the
    commit refusal.

- [X] T059 [US5] A generated change applies to an installed tenant, in `apps/platform/db-migrate/app/tests/functional/schema-change.test.ts`
  - **Purpose**: prove US5 scenarios 2 and 4: a new column or table arrives with everything the helpers add, and
    existing rows are kept.
  - Steps: a test fixture domain module (in the test's `fixtures/` folder, using the helpers) with a user-data table,
    generated with `schema sync` once and committed as fixture migrations; then a second fixture version adding a
    column (sync generates the helper SQL for the changed table); install a tenant, add rows, apply the second migration: rows are kept, the new column exists, and T054's
    catalog checks pass for the fixture table. Built: the `fxt` migrations (`0000` and `0001`) are committed in
    `apps/platform/db-migrate/app/tests/functional/fixtures/migrations/`, applied through `migrate()` with
    `REQUIRED_EXTENSIONS`, and their helper-object SHA-256 fingerprints are checked against
    `fixtures/migrations/tables.json`.

**Checkpoint**: all five stories pass.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Goal**: documentation, decisions checked against what was built, full verification, and the hand-off to spec 012.

- [X] T060 [P] READMEs with a Mermaid diagram of how the parts fit together (FR-036)
  - **Purpose**: every new project explains its purpose, interface, settings, how to run and test it.
  - Steps: `libs/platform/shared/iam-data/README.md` (helpers, request context), `libs/platform/shared/fin-data/README.md`
    (schema, operations, result), `libs/runtime-agnostic/shared/data-contracts/README.md`,
    `apps/platform/db-migrate/app/README.md` (commands, local steps from quickstart), `apps/platform/audit/app/README.md`,
    `tools/schema/README.md`; each diagram saved in the README and uploaded to Mermaid Chart.

- [X] T061 [P] Update READMEs of projects changed in Phases 2–3
  - **Purpose**: the built tool and library changes are documented where they live.
  - Steps: `libs/platform/shared/postgres/README.md` (lock, `withSettings`, `run`, `migrate` by domain,
    `bootstrapTenant`), `tools/build` README (node options), `tools/test/e2e` README (`services`, `with-postgres` with
    `--setup`, `--seed`, `--url-env`, `fake-ollama`), `tools/test/isolated` README (`createTestTenant`),
    `tools/deploy/README.md` (`serve-cdn --route`, if not already), `libs/federation/core` and
    `apps/web/ui/host/app/README.md` (registry `config`), `libs/design-system` (new components), `libs/ollama`
    README, `libs/runtime-agnostic/chat/contracts/README.md`, `apps/platform/chat/app/README.md` (migrations moved).

- [X] T062 ADRs 0035–0040 and 0043 against the build
  - **Purpose**: the decision records match what was built (FR-037).
  - Steps: compare each of `docs/adrs/records/*/0035`–`0040` and `0043` with the code; where T030's spike or the build changed a decision
    (for example how forced row-level security and triggers are produced), add a superseding ADR rather than rewriting
    one; update `docs/architecture/agent-chat.md` if a diagram changed, and its Mermaid Chart copy. The superseding and
    added ADRs are 0046, 0048, 0049, 0050, 0055, 0056, and 0057.

- [X] T074 Reconcile the documents with what was built
  - **Purpose**: close the stale wording that critique rounds 8–10 kept for this phase (their Reason cells in
    `critique.md`).
  - Steps: constitution Principle VI's `created_by` and log-link wording against the identity columns (created,
    updated, deleted, with user, app, version, and database role) and the trace on change rows (an amendment, or a
    Complexity Tracking row); FR-048's refuse wording against the owner overwrite (`set_identity`); roles.md and
    data-model.md on who creates `sys.schema_migrations` (`migrate()`); `AUDIT_DATABASE_PASSWORD_FILE` in
    `contracts/cli.md`'s settings table; research R15, R16 (tables in `public`), and R18 marked superseded; a
    Complexity Tracking row for the `platform-shared-iam-data/schema` subpath (Principle IV).

- [X] T063 §5 verification
  - **Purpose**: the definition of done for every touched project.
  - Steps: `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache`,
    then (after asking) `pnpm nx affected -t typecheck-e2e e2e --skip-nx-cache`; each output saved to the scratchpad
    and read in full; zero new warnings.

- [X] T064 Quickstart walk-through
  - **Purpose**: the documented steps work on the owner's machine.
  - Steps: walk through `quickstart.md` (local tenant install, isolation by hand, audit export, schema change); the
    owner runs the steps marked **Owner step** (they read password files), the agent runs the rest and checks exit
    codes and `git status` (critique R6-C16); record the results in the phase report.

- [X] T065 Hand-off to spec 012
  - **Purpose**: spec 012 starts in a fresh chat with only what the repository and memory do not already record.
  - Steps: update `specs/012-agent-chat-mcp/spec.md`'s draft header with what this spec delivered; write
    `specs/012-agent-chat-mcp/handoff.md` through the milestone skill's `handoff` (last `main` commit, issues,
    decisions not yet in the spec, open questions, files to read first, T014 and the Phase 2 rework list above).

**Checkpoint**: §5 verification green; PR ready after the milestone `finish`.

---

## Dependencies & Execution Order

- Phases 1–2 built. Phase 3 → Phase 4 (US1) → Phase 5 (US2) → Phase 6 (US3) → Phase 7 (US4) → Phase 8 (US5) →
  Phase 9.
- US2 needs US1's installed tenant and domains; US3 tests the triggers US1 installs and the commands US2 adds; US4
  reads what US3 records; US5 uses the helpers, the job, and US3's catalog checks.
- Phase 3: T030 first (a failure stops the phase) → T031 → T032 (install at the end of T032) → T041 (removes the
  chat app's `migrate()` caller, so T033's signature change never breaks typecheck) → T033, T034, T036, T038, T042
  in parallel; T035 after T034; T037 after T030; T039 → T040 (both after T033 and T037).
- US1: T043 → T044 (`fin` imports `iam`) → T045 → T046, T047, T048.
- US2 (amended 2026-11-04): T066 → T067 → T068 and T069 in parallel → T070 → T071 → T072 (owner-approved) → T049,
  T050, T051, T073 in parallel → T052.
- US3: T053, T054, T055 in parallel.
- US4: T056 → T057.
- US5: T058 and T059 in parallel.
- Polish: T060 and T061 in parallel → T062 → T074 → T063 → T064 → T065.

## Parallel Example: Phase 3

```text
T030 spike → T031 dependencies → T032 generators → T041 chat app clean-up
then T033 postgres changes | T034 bootstrap | T036 with-postgres --url-env | T038 data contracts | T037 tools-schema | T042 secrets
then T035 createTestTenant (after T034) and T039 → T040 helpers (after T033, T037)
```

## Parallel Example: User Story 2

```text
T066 data contracts → T067 schema helpers → T068 matcher | T069 tools-schema → T070 iam → T071 fin → T072 local reinstall
then T049 request context | T050 list and summary | T051 add, update, soft delete | T073 auditable views
then T052 isolation tests
```

## Implementation Strategy

- MVP: Phases 3–4 (US1): a tenant installed from nothing by the migration job, from build output and locally.
- Then US2 (isolation and operations), US3 (identity and history), US4 (audit export), US5 (schema changes),
  Polish.
- If the spec grows too large for one PR, the split point is after Phase 6 (US3): the data foundations are complete
  and auditable; US4 and US5 become a follow-up spec. Reassessed at the end of each phase.
- One GitHub issue and commit per phase (milestone workflow); the PR opens after Phase 9.
