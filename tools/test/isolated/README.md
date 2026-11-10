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
  setup -->|provides admin URL| testTenant["createTestTenant()<br/>(test-tenant.ts)<br/>caller's bootstrap, one login per group"]
```

## Exports

| Export | Purpose |
|---|---|
| `tools-test-isolated/unit` | `createUnitTestConfig({ environment?: 'node' \| 'dom', overrides? })`; default `node` |
| `tools-test-isolated/functional` | `createFunctionalTestConfig({ environment?: 'browser' \| 'node', database?: 'postgres', overrides? })`; default `browser` |
| `tools-test-isolated/css` | `cssDeclarations(css)`: each declaration with selector, attributes, value parts and `@media` conditions (CSS checks without text matching) |
| `tools-test-isolated/postgres` | `createTestDatabase()` and `TestDatabase` (`url`, `drop()`); `createTestTenant({ groups, bootstrap })` and `TestTenant` (`name`, `logins`, `drop()`), `TenantLogin`, `TenantBootstrap` |
| `tools-test-isolated/react` | `render` for browser functional tests |
| `tools-test-isolated/browser` | `page` and `userEvent`: real browser input |
| `tools-test-isolated` | `axe` and `configureAxe`: accessibility checks (needs a DOM) |
| `tools-test-isolated/tsconfig.unit.json` | unit preset (Node types and Vitest globals) |
| `tools-test-isolated/tsconfig.functional.json` | browser functional preset |
| `tools-test-isolated/tsconfig.functional.node.json` | Node functional preset (no browser-provider types) |
| `vitest` (bin) | the Vitest CLI, resolved from this tool's own dependencies |

Every config turns on Vitest globals, registers the `toHaveNoViolations` matcher, and accepts `overrides`, merged
last.

## Which files are tests

- Unit: `src/**/*.unit.{ts,tsx}` and `tests/unit/**/*.{ts,tsx}`.
- Functional, browser: `tests/functional/**/*.{ts,tsx}`.
- Functional, Node: `tests/functional/**/*.test.ts` only, so helpers and fixtures can sit beside the tests.

In CI, a JUnit report goes to `dist/reports/{projectRoot}/{unit|functional}/junit.xml`; locally only failure
attachments (such as screenshots) are written there.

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
  `Docker is not running or not reachable: start Docker Desktop and run the tests again.`
- Calling `createTestDatabase()` without `database: 'postgres'` throws a message naming the missing option.
- The container's password is random per run and lives only in the URL handed to tests; nothing writes it to disk.

Decisions and alternatives: [ADR 0033](../../../docs/adr/0033-test-database-testcontainers.md).

## Test tenant

`createTestTenant` gives a test file its own tenant on the same container as `createTestDatabase`, so tests connect
as the tenant's service logins and never as the superuser (spec 011 FR-034, FR-035).

```ts
// tests/functional/expenses.test.ts
import { bootstrapTenant } from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';

let tenant: TestTenant;
beforeAll(async () => {
  tenant = await createTestTenant({ groups: ['fin_reader', 'fin_writer', 'audit_reader'], bootstrap: bootstrapTenant });
});
afterAll(() => tenant.drop());
// tenant.logins.migrator, tenant.logins.fin_reader, ...: each { url, passwordFile }
```

- The tenant name is `t_<random>`, so test files never collide. Logins are `<name>_migrator` and `<name>_<group>`.
- Each login gets a random password, written to its own file (mode `0600`) in a new temporary folder. Its `url`
  holds no password; pass both to `platform-shared-postgres` as `{ url, passwordFile }`.
- `bootstrap` is passed in, because a tool project cannot import a platform library. The helper calls it with the
  admin URL and `{ tenant, groups, logins }` (login suffix to password); `bootstrapTenant` fits that shape.
- `drop()` removes the tenant database, its logins, and the password folder. Group roles stay, as on a real server.
  If `bootstrap` fails, the helper cleans up the same way and rethrows.
- Without `database: 'postgres'` it throws the same missing-option message as `createTestDatabase()`.

## Own tests

```bash
pnpm nx run tools-test-isolated:unit
pnpm nx run tools-test-isolated:functional   # browser fixtures, then the PostgreSQL fixture (needs Docker)
```
