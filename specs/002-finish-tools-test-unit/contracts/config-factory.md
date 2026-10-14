# Contract: `tools-test-unit/config`

## Export

```ts
export interface UnitTestConfigOptions {
  environment?: 'node' | 'dom';
  overrides?: ViteUserConfig; // from vitest/config, re-exported as a type
}
export function createUnitTestConfig(options?: UnitTestConfigOptions): ViteUserConfig;
```

Named export only. Consumers call it from `vitest.config.ts` (default export required by Vitest).

## Defaults

| Setting | Value |
|---|---|
| `test.globals` | `true` |
| `test.include` | `['src/**/*.unit.{ts,tsx}', 'tests/unit/**/*.{ts,tsx}']` |
| `test.environment` | `'node'` |
| `test.watch` | `false` |
| `test.setupFiles` | absolute path of `vi-axe/extend-expect`, resolved from `tools-test-unit` |

## Options

| Option | Effect |
|---|---|
| `environment: 'dom'` | `test.environment = 'jsdom'` |
| `overrides` | deep-merged over the defaults (Vitest `mergeConfig`); arrays replace |

## Bin

`tools-test-unit` provides `vitest` in consumers' `node_modules/.bin`, forwarding all arguments to
Vitest's CLI. Consumer `unit` script: `vitest run --passWithNoTests`.

## Package exports

| Subpath | Target |
|---|---|
| `.` | types `./.out-tsc/index.d.ts`, default `./src/index.ts` |
| `./config` | types `./.out-tsc/config.d.ts`, default `./src/config.ts` |
| `./globals` | types `./types/globals.d.ts` |
| `./tsconfig.unit.json` | `./presets/tsconfig.unit.json` |
