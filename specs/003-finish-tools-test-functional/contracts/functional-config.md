# Contract: `tools-test-isolated/functional`

```ts
export interface FunctionalTestConfigOptions { overrides?: ViteUserConfig }
export function createFunctionalTestConfig(options?: FunctionalTestConfigOptions): ViteUserConfig;
```

| Setting | Value |
|---|---|
| plugins | React (`@vitejs/plugin-react`) |
| `test.globals` | `true` |
| `test.include` | `['tests/functional/**/*.{ts,tsx}']` |
| `test.watch` | `false` |
| `test.setupFiles` | tool `src/shared/setup.ts` |
| `test.browser` | enabled, headless, Playwright provider, one `chromium` instance |

**Missing browser**: when Playwright's Chromium executable is absent, the factory throws:

```text
Chromium for functional tests is not installed. Run: pnpm nx run tools-test-isolated:install-browsers
```

## Bin

`vitest` (forwarder, unchanged from spec 002). Used by both `unit` and `functional` scripts.

## Tool's own scripts

| Script | Command |
|---|---|
| `unit` | `vitest run --passWithNoTests` |
| `typecheck-unit` | `tsc -p tsconfig.unit.json --pretty false` |
| `functional` | `vitest run --config vitest.functional.config.ts` (root: `fixtures/sample`) |
| `typecheck-functional` | `tsc -p tsconfig.functional.json --pretty false` |
| `install-browsers` | `playwright install chromium` |
