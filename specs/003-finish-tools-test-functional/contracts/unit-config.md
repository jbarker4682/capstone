# Contract: `tools-test-isolated/unit`

Unchanged behavior from spec 002's `tools-test-unit/config`, new import path.

```ts
export interface UnitTestConfigOptions {
  environment?: 'node' | 'dom';
  overrides?: ViteUserConfig;
}
export function createUnitTestConfig(options?: UnitTestConfigOptions): ViteUserConfig;
```

| Setting | Value |
|---|---|
| `test.globals` | `true` |
| `test.include` | `['src/**/*.unit.{ts,tsx}', 'tests/unit/**/*.{ts,tsx}']` |
| `test.environment` | `'node'`; `'jsdom'` when `environment: 'dom'` |
| `test.watch` | `false` |
| `test.setupFiles` | tool `src/shared/setup.ts` (registers `toHaveNoViolations`) |

Per-file DOM opt-in: `// @vitest-environment jsdom` (see spec 002 research R6 pitfall).
