# tools-test-isolated

Isolated tests through Vitest: unit tests (Node or jsdom) and functional tests (a real Chromium through Playwright,
or Node with an optional PostgreSQL database). Projects call this tool's configs, presets, and helpers, and never
import Vitest, Playwright, or Testcontainers themselves ([ADR 0004](../../../docs/adr/0004-tooling-through-tool-projects.md),
[ADR 0009](../../../docs/adr/0009-test-tools-by-execution-model.md)). It is tooling only: nothing here reaches an
app's runtime output.

## How it fits together

```mermaid
flowchart LR
  unitConfig["project vitest.config.ts"] --> createUnit["createUnitTestConfig"]
  createUnit -->|"environment: 'node' | 'dom'"| unitRun([unit run])
  funcConfig["project vitest.functional.config.ts"] --> createFunc["createFunctionalTestConfig"]
  createFunc -->|"environment: 'browser'"| browser([Playwright Chromium + React])
  createFunc -->|"environment: 'node'"| node([Node])
  createFunc -->|"database: 'postgres'"| setup["global-setup.ts<br/>Testcontainers starts postgres:17.11-alpine"]
  setup -->|Docker unreachable| docker["docker.ts<br/>Docker-missing message"]
  setup -->|provides admin URL| testDb["createTestDatabase()<br/>one database per test file"]
```

## Exports

| Export | Purpose |
|---|---|
| `tools-test-isolated/unit` | `createUnitTestConfig({ environment?: 'node' \| 'dom', overrides? })`; default `node` |
| `tools-test-isolated/functional` | `createFunctionalTestConfig({ environment?: 'browser' \| 'node', database?: 'postgres', overrides? })`; default `browser` |
| `tools-test-isolated/postgres` | `createTestDatabase()` and `TestDatabase` (`url`, `drop()`) |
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
- The container's password is a fixed local value, not a secret: the container lives only for the run.

Decisions and alternatives: [ADR 0033](../../../docs/adr/0033-test-database-testcontainers.md).

## Own tests

```bash
pnpm nx run tools-test-isolated:unit
pnpm nx run tools-test-isolated:functional   # browser fixtures, then the PostgreSQL fixture (needs Docker)
```
