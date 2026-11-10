# Contract: tool and library interface changes

Phase 2 changes (built, T007–T024) first; changes for the amended spec (2026-10-30, #90) at the end.

Ask-first changes (`AGENTS.md` §4), approved with the plan. Each keeps today's behavior by default.

## platform-shared-postgres: `migrate()` lock (FR-029, research R7)

- Signature unchanged: `migrate(database, { folder })`. (Phase 2 kept it; the Phase 3 amendment extended it to
  `migrate(db, { folder, domain, identity, extensions })`, `extensions` required; [data-access.md](./data-access.md).)
- Each step runs in a transaction that first takes `pg_advisory_xact_lock` on a fixed key; a pending file is
  re-checked against `schema_migrations` inside the lock and skipped if another run recorded it.
- Concurrent runs: one waits; each migration is applied once; `applied` lists only this run's files.

## tools-build: node build options (FR-031, research R7)

`build.config.ts`, node builds only:

| Option | Default | Effect |
|---|---|---|
| `bundleDependencies` | `false` | Bundle npm packages into `main.js`; `dist/.../package.json` then lists only `external` ones |
| `external` | `[]` | Package names left out of the bundle even with `bundleDependencies` (e.g. `pg-native`) |
| `files` | `[]` | Project-relative files or folders copied into the output beside `main.js` (e.g. `migrations`) |

Unknown fields and these fields in web or package builds still fail validation.

## tools-test-e2e (research R5, R8)

- `createE2EConfig({ cdn, services })`: `services?: WebServerOptions[]`, started with the CDN or with `webServer`;
  each must answer its `readyPath` before tests run. `cdn` gains `routes?: Record<string, string>`, passed to
  `serve-cdn` as `--route` options.
- Bin `with-postgres [--url-env <NAME>] [--secrets-dir-env <NAME>] [--setup <command>] [--seed <file.sql>] -- <command...>`: starts `postgres:17.11-alpine` through Testcontainers,
  runs the seed file with `psql` inside the container, runs the command with `DATABASE_URL` set, forwards
  signals, and removes the container when the command exits. Docker missing gives the ADR 0033 message.
- Bin `fake-ollama --replies <file.json> [--port <n>]`: answers `POST /api/chat` from the file: `{ "replies": {
  "<prompt>": [<reply or { "delayMs", "content" }>...] }, "default": ... }`, one reply per attempt in order;
  `GET /` answers `200` for readiness. Replies are keyed by the **first** `user` message, so retries stay on the same
  prompt key (critique R2-C8).
- `tools-test-e2e` gains the dependency `@testcontainers/postgresql` (catalog).

## tools-deploy: `serve-cdn` routes (research R6, plan approval item 7)

- `serve-cdn [--dir <cdn>] [--port <n>] [--route <prefix>=<url>]...`: a request whose path is `<prefix>` or starts
  with `<prefix>/` is forwarded to `<url>` with the prefix removed (`/api/chat/turns` → `<url>/turns`), keeping the
  method, query, headers (including `x-request-id`), and body, and streaming the response back with its status
  and headers. Routes are matched before the host page and files; the longest prefix wins.
- An unreachable target answers `502 { "error": "bad_gateway" }`; prefixes must start with `/`, must not be
  `/capstone` or under it, and must not repeat; an invalid `--route` fails at start with a message naming it.
- Without `--route`, behavior is unchanged.

## federation-core, host-app, e2e-deploy

See [spec 012 draft: federation-config.md](../../012-agent-chat-mcp/contracts/federation-config.md) (built in Phase 2).

## design-system (research R12)

New exports: `Table`, `Card`, `Form`, `NumberField`, `ConfirmDialog`, `ProgressIndicator`, `Alert`, `NavList`;
`TextField` already inherits `type` (including `'text'` and `'date'`) from `react-aria-components`
`TextFieldProps`. Each has functional and accessibility tests.

## Amendment (2026-10-30, #90)

### tools-test-isolated: `createTestTenant` (FR-035)

```ts
import { createTestTenant } from 'tools-test-isolated/postgres';
const tenant = await createTestTenant({ groups: groupsOf(orderDomains([iamDomain, finDomain])), bootstrap: bootstrapTenant });
// tenant.logins.migrator, tenant.logins.fin_reader, tenant.logins.fin_writer, tenant.logins.audit_reader, tenant.drop()
```

- Uses the same PostgreSQL container as `createTestDatabase`; the tenant name is `t_<random>`, so tenant databases and
  logins never collide between test files.
- `bootstrap` is passed in (the caller's `platform-shared-postgres` `bootstrapTenant`), because a tool project cannot
  import a platform adapters library; the helper supplies the admin connection, random passwords, and cleanup
  (`drop()` removes the database and the tenant's logins; group roles stay, shared by the server).
- Returns one login per name, `tenant.logins.<login>` (`{ url, passwordFile }`), so tests connect as service logins
  and never as the superuser (FR-034); the passwords are random, and each `passwordFile` is a mode `0600` file in a
  temporary folder removed by `tenant.drop()` (ADR 0057).

### tools-test-isolated: random container password (FR-059)

The shared functional-test container is started with a random password per run (`randomBytes`) instead of the fixed
`test`; the URL handed to tests already carries it, so no test changes. README line updated.

### tools-schema (new tool project)

One bin, `schema` (`sync`, `add-sql`); see [schema-dsl.md](./schema-dsl.md) and ADR 0046. Its third-party
dependencies are `drizzle-kit` (generates the SQL), `drizzle-orm` (reads the table objects), and `libpg-query`
(parses `add-sql` files; ADR 0055).

### tools-test-e2e

`with-postgres` gains `--url-env <NAME>` (default `DATABASE_URL`): the environment variable that carries the
container's (admin) URL to `--setup` and the command. `--setup` runs without a shell, so the job's
`ADMIN_DATABASE_URL` cannot be mapped any other way. Example:
`with-postgres --url-env ADMIN_DATABASE_URL --secrets-dir-env SECRETS_DIR --setup "node <db-migrate main.js> install" -- <command>`; `install`
derives each login's URL from the admin URL (same host and port, the tenant database, the login).

`createE2EConfig` also accepts neither `webServer` nor `cdn`, for an e2e project that tests a command-line job:
Playwright then starts no web server and has no `baseURL`. `platform-db-migrate-e2e` uses it, with its `e2e` script
wrapped in `with-postgres` so one database lives for the whole run (T048).

`with-postgres` also gains `--secrets-dir-env <NAME>`: it writes the container's admin password to `<dir>/admin` in a
new temporary folder (mode `0600`, removed on exit), sets `<NAME>` to that folder for `--setup` and the command, and
leaves the password out of the URL it passes (FR-059). Unit tests for parsing; the folder's removal on every exit
path is tested with the existing exit-path tests.

### tools-build: `files` entries with a destination (critique R3-C4)

`files` keeps accepting a project-relative path (copied to the same path under the output folder) and also accepts
`{ from, to }`: `from` any path (resolved from the project), `to` a relative path inside the output folder (a `to`
that leaves the output folder fails the build naming it). The tool knows nothing
about what is copied; `platform-db-migrate-app`'s build config maps each domain library's migrations folder to
`migrations/<domain>`. Unit tests for both forms and both failures; README updated.
