# Data Model: Finish tools-test-unit

## UnitTestConfigOptions

Input to `createUnitTestConfig`. Contract: [contracts/config-factory.md](./contracts/config-factory.md).

| Field | Type | Default | Validation |
|---|---|---|---|
| `environment` | `'node' \| 'dom'` | `'node'` | Only these two values (FR-004) |
| `overrides` | Vitest user config | none | Merged on top of defaults (FR-004) |

## Effective unit test config (derived)

| Setting | Value |
|---|---|
| globals | `true` (FR-006) |
| include | `src/**/*.unit.{ts,tsx}`, `tests/unit/**/*.{ts,tsx}` (FR-003) |
| environment | `node`, or `jsdom` when `environment: 'dom'` |
| watch | `false` |
| setupFiles | vi-axe `extend-expect`, resolved from `tools-test-unit` (FR-008) |

## Test global surface

Contract: [contracts/test-globals.md](./contracts/test-globals.md).

- Runtime globals: `describe`, `it`, `test`, `expect`, `vi`, `beforeAll`, `beforeEach`,
  `afterAll`, `afterEach`; matcher `toHaveNoViolations`.
- Explicit imports from `tools-test-unit`: `axe`, `configureAxe` (DOM-guarded).
- Typing: one file, `tools-test-unit/globals`, applied via the `tools-test-unit/tsconfig.unit.json`
  preset (FR-009, SC-005).

## Consumer project

Fields that must hold for each consumer (5 today):

| File | Requirement |
|---|---|
| `package.json` | `devDependencies['tools-test-unit'] = 'workspace:*'`; no `vitest`, `vi-axe`, `jsdom` (FR-012) |
| `tsconfig.unit.json` | `extends: ["<offset>tsconfig.base.spec.json", "tools-test-unit/tsconfig.unit.json"]` |
| `vitest.config.ts` | default export of `createUnitTestConfig(...)` |
| test files | no test-runner import (FR-011) |

Exception: `tools-test-unit` uses relative paths for its own preset and config (research R7).

## Environment selection (state)

```text
file has // @vitest-environment jsdom → jsdom
else config environment 'dom'          → jsdom
else                                   → node
axe/configureAxe called in node        → throws DOM-required error (R6)
```
