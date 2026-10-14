# Contract: unit test globals and accessibility API

## Globals (no import)

`describe`, `it`, `test`, `expect`, `vi`, `beforeAll`, `beforeEach`, `afterAll`, `afterEach`, and
the `expect(...).toHaveNoViolations()` matcher.

`vi.mock(...)` is hoisted above imports as usual.

## Typing

A project's `tsconfig.unit.json`:

```json
{
  "extends": ["<offset>tsconfig.base.spec.json", "tools-test-unit/tsconfig.unit.json"],
  "compilerOptions": { "tsBuildInfoFile": ".out-tsc/tsconfig.unit.tsbuildinfo" },
  "include": ["src/**/*.ts", "src/**/*.tsx", "tests/unit/**/*.ts", "tests/unit/**/*.tsx"]
}
```

The preset sets `compilerOptions.types` to `["node", "tools-test-unit/globals"]`. Functional and
e2e tsconfigs do not extend the preset and therefore do not see these globals.

## DOM environment

- Whole project: `createUnitTestConfig({ environment: 'dom' })`.
- Single file: first-line comment `// @vitest-environment jsdom`.

## Accessibility API (`import { axe, configureAxe } from 'tools-test-unit'`)

| Export | Behavior |
|---|---|
| `axe(target, options?)` | Runs axe on an element or HTML string; resolves to results for `toHaveNoViolations` |
| `configureAxe(options)` | Returns an `axe`-like runner with defaults (`globalOptions`, `impactLevels`) |

Both throw, when `document` is undefined:

```text
Accessibility checks require the DOM environment: use createUnitTestConfig({ environment: 'dom' }) or add // @vitest-environment jsdom to the test file.
```

`toHaveNoViolations` failure output lists each violated rule id (e.g. `image-alt`).
Color-contrast rules are disabled by default (jsdom limitation, inherited from vi-axe).
