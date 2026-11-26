# tools-test-isolated

Isolated tests through Vitest: unit tests (Node or jsdom) and functional tests (a real Chromium through Playwright,
or Node with an optional PostgreSQL database). Projects call this tool's configs, presets, and helpers, and never
import Vitest, Playwright, or Testcontainers themselves ([ADR 0004](../../../docs/adr/0004-tooling-through-tool-projects.md),
[ADR 0009](../../../docs/adr/0009-test-tools-by-execution-model.md)). It is tooling only: nothing here reaches an
app's runtime output.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/95ec5ebc-42b1-41ee-9a8d-039ccdc18578/diagrams/661f5894-f315-4719-9841-ce09617a8ffc/version/v0.1/edit)

```mermaid
flowchart LR
  unitConfig["project vitest.config.ts"] --> createUnit["createUnitTestConfig"]
  createUnit -->|"environment: 'node' | 'dom'"| unitRun([unit run])
  funcConfig["project vitest.functional.config.ts"] --> createFunc["createFunctionalTestConfig"]
  createFunc -->|"environment: 'browser'"| browser([Playwright Chromium + React])
  createFunc -->|"environment: 'node'"| node([Node])
  createFunc -->|"database: 'postgres'"| setup["global-setup.ts<br/>Testcontainers starts postgres:17.11-alpine"]
  setup -->|Docker unreachable| docker["tools-test-common/docker<br/>Docker-missing message"]
  setup -->|provides admin URL| testDb["createTestDatabase()<br/>one database per test file"]
  setup -->|provides admin URL| testTenant["createTestTenant()<br/>(test-tenant.ts)<br/>caller's bootstrap, one login per group and per orchestrator"]
```

## Exports

| Export | Purpose |
|---|---|
| `tools-test-isolated/unit` | `createUnitTestConfig({ environment?: 'node' \| 'dom', overrides? })`; default `node` |
| `tools-test-isolated/functional` | `createFunctionalTestConfig({ environment?: 'browser' \| 'node', database?: 'postgres', overrides? })`; default `browser` |
| `tools-test-isolated/css` | `cssDeclarations(css)`: each declaration with selector, attributes, value parts and `@media` conditions (CSS checks without text matching) |
| `tools-test-isolated/postgres` | `createTestDatabase()` and `TestDatabase` (`url`, `drop()`); `createTestTenant({ groups, orchestrations?, bootstrap, names })` and `TestTenant` (`name`, `logins`, `drop()`), `TenantLogin`, `TenantOrchestration`, `TenantBootstrap`, `TenantRoleNames`; `createRdsLikeAdmin({ groups, password? })` and `RdsLikeAdmin` (`name`, `url`, `password`, `drop()`) |
| `tools-test-isolated/oauth` | `createJwtSigner()` and `JwtSigner` (`jwks`, `sign(claims, header?)`): an RSA 2048 key with a random `kid`, signing RS256 JWTs a verifier checks against `jwks`; `startTokenEndpoint(reply)` and `TokenEndpoint` (`url`, `requests`, `close()`): a local `POST /oauth2/token` (`TOKEN_PATH`) on `127.0.0.1` that records each form and answers `reply(form)`'s `{ status, body, delayMs? }`; other paths `404`, a non-form body `415`. Node built-ins only |
| `tools-test-isolated/generate` | `generate(schema, { seed, overrides? })`: random data fitting the schema the test hands in; `randomSource(seed)`: seeded values (from `tools-test-common`) |
| `tools-test-isolated/react` | `render` for browser functional tests |
| `tools-test-isolated/browser` | `page` and `userEvent`: real browser input |
| `tools-test-isolated` | `axe` and `configureAxe`: accessibility checks (needs a DOM) |
| `tools-test-isolated/tsconfig.unit.json` | unit preset (Node types and Vitest globals) |
| `tools-test-isolated/tsconfig.functional.json` | browser functional preset |
| `tools-test-isolated/tsconfig.functional.node.json` | Node functional preset (no browser-provider types) |
| `vitest` (bin) | the Vitest CLI, resolved from this tool's own dependencies |

Every config turns on Vitest globals, registers the `toHaveNoViolations` matcher, and accepts `overrides`, merged
last.

Every config also turns on coverage, in CI and locally (`coverageSettings`, `src/shared/coverage-settings.ts`;
[ADR 0080](../../../docs/adr/0080-code-analysis-next-to-greptile.md)): `@vitest/coverage-v8` writes LCOV for
`src/**/*.{ts,tsx}`, test files and generated sources (`src/generated/`, gitignored) left out, to
`dist/reports/<project>/<unit|functional>/coverage/lcov.info`, each file named from the repo root. A config that runs
a second time in the same target sets its own folder (`coverageDir(kind, folder)`), since Vitest empties a coverage
folder before each run and refuses one another run is using. This tool's own browser fixture run turns coverage off,
since it could only measure the fixture, and its PostgreSQL fixture run uses `coverage-node`.

## Which files are tests

- Unit: `src/**/*.unit.{ts,tsx}` and `tests/unit/**/*.{ts,tsx}`.
- Functional, browser: `tests/functional/**/*.{ts,tsx}`.
- Functional, Node: `tests/functional/**/*.test.ts` only, so helpers and fixtures can sit beside the tests.

In CI, a JUnit report goes to `dist/reports/{projectRoot}/{unit|functional}/junit.xml`; locally only failure
attachments (such as screenshots) are written there.

On CI only (`src/shared/ci-test-settings.ts`, spec 013 Phase 4 plan P3):

- **Reporters:** Vitest's own defaults plus `junit`. Listing reporters replaces Vitest's defaults (Vitest reporters
  guide), so the defaults are kept, and with them the `github-actions` reporter, whose job summary lists flaky tests.
  Its summary is titled `<project>:<target>` from Nx's `NX_TASK_TARGET_PROJECT` and `NX_TASK_TARGET_TARGET`, since
  every Vitest run in a CI step appends to the same summary.
- **`retry: 1`:** a failed test runs once more; a pass on the retry is reported as flaky, never hidden (plan.md
  Complexity Tracking).
- **Browser traces:** a failed browser test keeps its Playwright trace (with its console) in
  `dist/reports/{projectRoot}/functional/traces/`, not beside the test file.
 This project's own `functional` target runs two configs, browser
then Node; the Node run writes `junit-node.xml` so it does not overwrite the browser run's report (#18).

## Test database

```ts
// vitest.functional.config.ts
import { createFunctionalTestConfig } from 'tools-test-isolated/functional';

export default createFunctionalTestConfig({ environment: 'node', database: 'postgres' });
```

```ts
// tests/functional/orders.test.ts
import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';

let database: TestDatabase;
beforeAll(async () => {
  database = await createTestDatabase(); // a new, empty database used only by this file
});
afterAll(() => database.drop());
```

- `database: 'postgres'` starts one `postgres:17.11-alpine` container per run through Testcontainers, on a random
  port, and removes it at the end (Testcontainers' cleanup container removes it too if the run is killed).
- Docker Desktop must be running. If Docker can't be reached, the run fails at once with:
  `Docker is not running or not reachable: start Docker Desktop and run the tests again.` The check is a step of
  its own (`ensureDockerRunning` from `tools-test-common/docker`, which asks Testcontainers for a container runtime
  before starting anything), so it does not depend on the wording of Testcontainers' errors (#80).
- Calling `createTestDatabase()` without `database: 'postgres'` throws a message naming the missing option.
- The container's password is random per run and lives only in the URL handed to tests; nothing writes it to disk.

Decisions and alternatives: [ADR 0033](../../../docs/adr/0033-test-database-testcontainers.md).

## Test tenant

`createTestTenant` gives a test file its own tenant on the same container as `createTestDatabase`, so tests connect
as the tenant's service logins and never as the superuser (spec 011 FR-034, FR-035).

```ts
// tests/functional/expenses.test.ts
import { bootstrapTenant, tenantRoleNames } from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';

let tenant: TestTenant;
beforeAll(async () => {
  tenant = await createTestTenant({
    groups: ['fin_rdr_grp', 'fin_wrtr_grp', 'audit_rdr_grp'],
    bootstrap: bootstrapTenant,
    names: tenantRoleNames,
  });
});
afterAll(() => tenant.drop());
// tenant.logins.db_mgrtr, tenant.logins.fin_rdr, ...: by login base, each { url, password }
```

- The tenant name is `t` and four random base-36 characters, within the tenant name rule; the helper picks one no
  database on the server has yet (up to five tries), so test files never collide. Logins are
  `<name>_db_mgrtr_lgn` and `<name>_<base>_lgn` per group `<base>_grp`, and one per orchestrator.
- `orchestrations` (optional) lists `{ base, group, members }`, as `platform-shared-iam-data`'s `orchestrationsOf`
  gives them; the tenant then has a login for each, under `tenant.logins[base]` (ADR 0070).
- Each login gets a random password, held in memory and never written to a file (ADR 0089). Its `url` holds no
  password; pass both to `platform-shared-postgres` as `{ url, password }`.
- `bootstrap` and `names` are passed in, because a tool project cannot import a platform library: `names` gives the
  login bases and login names (`platform-shared-postgres`'s `tenantRoleNames`), so every name still comes from that
  one builder. The helper calls `bootstrap` with the admin URL and `{ tenant, groups, orchestrations, logins }`
  (login base to password); `bootstrapTenant` fits that shape.
- `drop()` removes the tenant database and its logins. Group roles stay, as on a real server.
  If `bootstrap` fails, the helper cleans up the same way and rethrows.
- Without `database: 'postgres'` it throws the same missing-option message as `createTestDatabase()`.

## RDS-like admin

`createRdsLikeAdmin` gives a test a login like RDS's master user (`rds_superuser`), for code that must work without
a superuser (spec 013 FR-014), with no `pg` import in the test.

```ts
import { createRdsLikeAdmin } from 'tools-test-isolated/postgres';

const admin = await createRdsLikeAdmin({ groups: ['fin_rdr_grp', 'fin_wrtr_grp', 'audit_rdr_grp'] });
await bootstrapTenant({ url: admin.url, password: admin.password }, options);
await admin.drop();
```

- The login is `t_rds_<random>`: `LOGIN NOSUPERUSER CREATEDB CREATEROLE`, `createrole_self_grant` off, and `ADMIN` on
  `db_mgrtr_grp` and the given groups, which must already exist (bootstrap one tenant as the superuser first).
- `password` is random unless given (e.g. the admin password a test hands the migration job), held in memory;
  `url` holds no password and connects to the run's admin database.
- `drop()` removes every database the login owns, each one's `<database>_*` logins, then the login.
- Role names are checked (`^[a-z][a-z0-9_]*$`) before any DDL, and the driver quotes the password.

## Own tests

```bash
pnpm nx run tools-test-isolated:unit
pnpm nx run tools-test-isolated:functional   # browser fixtures, then the PostgreSQL fixture (needs Docker)
```

## Competencies

Rows in [docs/competencies.md](../../../docs/competencies.md); diagrams: "How it fits together" above and the
overview in that file.

- Implemented:
  - Test tools by execution model (unit, functional, e2e): Built. Diagram: "How it fits together" above. Row: the
    same name in [10. Testing](../../../docs/competencies.md#10-testing).
  - Real PostgreSQL in tests (Testcontainers), with a Docker check by step: Built for local runs; its proof is open in
    #80 (on 2026-11-13 the quickstart's `DOCKER_HOST` test did not show it failing). Diagram: "How it fits together"
    above (`global-setup.ts`). Row: "Real PostgreSQL in tests (Testcontainers)" in
    [10. Testing](../../../docs/competencies.md#10-testing).
  - An RDS-like admin for tests of code that must run without a superuser: Built. No diagram of its own. Row:
    "Logging and tracing test tools (span capture, log lines) and an RDS-like admin, all in tools projects" in
    [10. Testing](../../../docs/competencies.md#10-testing).
  - Test tenants with orchestrator logins, for the privilege-boundary tests of "Atomic writes across domains, each
    under its own domain's writer group (unit of work)": Built (#231). Diagram: "How it fits together" above
    (`createTestTenant`). Row: that name in [4. Data](../../../docs/competencies.md#4-data).
  - Flaky tests on CI retried once and reported (job summary, JUnit), with traces of failed browser tests: Built
    (spec 013 Phase 4; [ADR 0065](../../../docs/adr/0065-github-actions-ci-and-cd.md)). No diagram of its own. Row: "A
    flaky task retried once on CI and recorded (annotation, job summary, `verify` text, Vitest flaky list, browser
    traces)" in [6. Reliability (SRE)](../../../docs/competencies.md#6-reliability-sre).
  - `tools-test-isolated/generate`, the entry point test projects import `generate` and `randomSource` from, so they
    reach `tools-test-common` only through this tool: Built (spec 012 Phase 4a, #222). Details:
    [tools-test-common](../common/README.md#exports). No diagram of its own. Row: "Generated test data from a
    contract's own schema" in [10. Testing](../../../docs/competencies.md#10-testing).
  - Code coverage on every unit and functional run, as LCOV named from the repo root, for SonarQube Cloud:
    Built (#255 commit 2). No diagram of its own. Row: "Code coverage from every unit and functional run (LCOV)" in
    [10. Testing](../../../docs/competencies.md#10-testing).
  - `tools-test-isolated/oauth`, a test signing key (JWKS) and a local token endpoint, so the chat service's sign-in
    tests run with no network and no real user pool: Built (spec 014 Phase 3, T011). No diagram of its own. Row:
    "Login as a predefined demo user (Amazon Cognito)" in [8. Security](../../../docs/competencies.md#8-security).
- Planned:
  - A real proof of the Docker-missing check, locally and as a CI step that stops Docker: Later, #80. Diagram: "How it
    fits together" above (Docker unreachable). Row: "Real PostgreSQL in tests (Testcontainers)" in
    [10. Testing](../../../docs/competencies.md#10-testing).
  - `tool-unit`'s inputs do not list `src/generate.ts`, so a change to it alone may not rerun a cached unit run:
    Later, #244 (Batch H). No diagram or row of its own.

## Terms

- **Functional test:** a test that runs a project's code against real dependencies (a browser, a database) but not
  the deployed app.
- **JUnit report:** an XML test-result file that CI systems read.
- **Testcontainers:** a library that starts throwaway Docker containers for tests.
- **Flaky test:** a test that fails and then passes on the same code.
- **Playwright trace:** a recording of a browser test's steps, network and console, opened in Playwright's viewer.
- **rds_superuser, tenant, group role, login, role base, orchestrator:** see [docs/glossary.md](../../../docs/glossary.md).
- **RDS, unit of work:** see [docs/glossary.md](../../../docs/glossary.md). **Docker:** the program that runs
  containers; Testcontainers starts the PostgreSQL container through it.
- **Base-36:** digits written with `0`-`9` and `a`-`z`, so a short name holds many values.
- **Generated test data, seed, Standard Schema:** see [tools-test-common](../common/README.md#terms); generated
  fixture: see the glossary.
- **Entry point (of a package):** a path a package lets others import (`tools-test-isolated/generate`), listed in its
  `package.json` `exports`.
- **Code coverage, LCOV:** see [docs/glossary.md](../../../docs/glossary.md). **V8 coverage:** coverage counted by
  Node's and Chromium's JavaScript engine while the tests run, with no rewriting of the code.
- **JWT, JWKS, token endpoint:** see [docs/glossary.md](../../../docs/glossary.md). **kid:** the key id in a JWT's
  header, naming which JWKS key checks it. **RS256:** a JWT signature made with an RSA key over a SHA-256 hash.
  **Loopback address:** `127.0.0.1`, an address only the same machine can reach.
- More terms: [docs/glossary.md](../../../docs/glossary.md).
