# Data Model: Isolated test tooling

## Entry points (package exports)

| Subpath | Side | Content |
|---|---|---|
| `.` | runtime (both levels) | `axe`, `configureAxe` |
| `./react` | runtime (functional only) | `render` |
| `./unit` | config (Node) | `createUnitTestConfig`, `UnitTestConfigOptions` |
| `./functional` | config (Node) | `createFunctionalTestConfig`, `FunctionalTestConfigOptions` |
| `./globals/unit` | types | unit globals + matcher |
| `./globals/functional` | types | functional globals + browser types + matcher |
| `./tsconfig.unit.json` | preset | types → `["node", "tools-test-isolated/globals/unit"]` |
| `./tsconfig.functional.json` | preset | types → `["tools-test-isolated/globals/functional"]` |

## Config options

| Factory | Option | Type | Default |
|---|---|---|---|
| unit | `environment` | `'node' \| 'dom'` | `'node'` (`dom` → jsdom) |
| unit | `overrides` | Vitest config | none |
| functional | `overrides` | Vitest config | none |

Effective defaults: see [contracts/unit-config.md](./contracts/unit-config.md) and
[contracts/functional-config.md](./contracts/functional-config.md).

## Consumer project

| File | Unit | Functional |
|---|---|---|
| `package.json` | `devDependencies['tools-test-isolated'] = 'workspace:*'` | same dependency |
| scripts | `unit`: `vitest run --passWithNoTests` | `functional`: `vitest run --config vitest.functional.config.ts --passWithNoTests` |
| config | `vitest.config.ts` → `createUnitTestConfig()` from `tools-test-isolated/unit` | `vitest.functional.config.ts` → `createFunctionalTestConfig()` from `tools-test-isolated/functional` |
| tsconfig | `tsconfig.unit.json` extends `[base.spec, "tools-test-isolated/tsconfig.unit.json"]` | `tsconfig.functional.json` extends `[base.spec, "tools-test-isolated/tsconfig.functional.json"]` |

## Workspace version policy

| Location | Entries |
|---|---|
| `catalog` | react, react-dom, @types/react, @types/react-dom, vitest, @vitest/browser-playwright, axe-core |
| `overrides` | react, react-dom, @types/react, @types/react-dom → `catalog:` |
| `publicHoistPattern` | `vitest`, `@vitest/*` |

## Migration map

| Before | After |
|---|---|
| `tools/test/unit` / `tools-test-unit` | `tools/test/isolated` / `tools-test-isolated` |
| `tools-test-unit/config` | `tools-test-isolated/unit` |
| `tools-test-unit/globals` | `tools-test-isolated/globals/unit` |
| `tools-test-unit/tsconfig.unit.json` | `tools-test-isolated/tsconfig.unit.json` |
| `tools-test-unit` (`axe`, `configureAxe`) | `tools-test-isolated` |
| `tools/test/functional` | removed |
