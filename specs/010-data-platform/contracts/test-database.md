# Contract: tools-test-isolated additions (Node functional tests and test database)

Changes to `tools-test-isolated`'s public interface (`AGENTS.md` §4: approved with this plan). Existing callers
keep working unchanged.

## `tools-test-isolated/functional`

```ts
export interface FunctionalTestConfigOptions {
  environment?: 'browser' | 'node';  // new; default 'browser' (today's behavior)
  database?: 'postgres';             // new; starts one PostgreSQL container for the run
  overrides?: ViteUserConfig;
}
export function createFunctionalTestConfig(options?: FunctionalTestConfigOptions): ViteUserConfig;
```

- `environment: 'node'`: no browser provider, no React plugin, no browser-installed check; includes
  `tests/functional/**/*.test.ts` only, so helpers and fixtures can sit beside the tests; reports as today (`dist/reports/{projectRoot}/functional/`).
- `database: 'postgres'`: a global setup starts `postgres:<pinned version>` through Testcontainers, provides the admin
  URL to tests, and stops the container at the end. Docker not reachable → the run fails at once with:
  `Docker is not running or not reachable: start Docker Desktop and run the tests again.` (FR-020).

## `tools-test-isolated/postgres` (new export, for test files)

```ts
export interface TestDatabase {
  /** Connection URL of a new, empty database used only by this test file. */
  readonly url: string;
  /** Drops the database; call in afterAll. */
  drop(): Promise<void>;
}
/** Creates a uniquely named database in the run's container (FR-019). Requires `database: 'postgres'`. */
export function createTestDatabase(): Promise<TestDatabase>;
```

- Calling it without `database: 'postgres'` throws a message naming the missing option.
- The container's password is a fixed local value, not a secret (spec Assumptions).

## `tools-test-isolated/tsconfig.functional.json`

Unchanged for browser projects (it loads the Playwright browser-provider types). Node projects extend a new preset
`tools-test-isolated/tsconfig.functional.node.json` (`types: ["node", "tools-test-isolated/globals/functional-node"]`,
Vitest globals without browser-provider types), exported beside it.
