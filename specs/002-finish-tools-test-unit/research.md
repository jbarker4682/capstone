# Research: Finish tools-test-unit

Spike environment (2026-10-14, scratchpad, outside the repo): pnpm 12.10.1 (repo `packageManager`),
default isolated linker, TypeScript 7.0.2, Vitest 5.0.4, `@types/node` 26. Root `node_modules`
contained only `typescript` and `@types`; `vitest` was visible only to the tool package — same
isolation as the repo.

## R1. Location of global test typings

- **Decision**: Option A. `tools-test-unit` ships `types/globals.d.ts` (references `vitest/globals`
  and `vi-axe/extend-expect`) exported as `tools-test-unit/globals`, and a preset
  `presets/tsconfig.unit.json` exported as `tools-test-unit/tsconfig.unit.json` with
  `compilerOptions.types: ["node", "tools-test-unit/globals"]`. Each project's
  `tsconfig.unit.json` uses `"extends": ["<offset>tsconfig.base.spec.json", "tools-test-unit/tsconfig.unit.json"]`.
- **Spike results** (`tsc` in a consumer):

  | Variant | Result |
  |---|---|
  | A, `types: ["vitest/globals"]` in tool preset | TS2688 cannot find `vitest/globals` |
  | B, `types: ["vitest/globals"]` in root base | TS2688 cannot find `vitest/globals` |
  | A, `types: ["tools-test-unit/globals"]` | pass |
  | B, `types: ["tools-test-unit/globals"]` | pass |
  | Functional-style config extending `tsconfig.base.spec.json` | `describe` undefined (no leak) |

- **Rationale**: `types` entries resolve from the compiled project, not from the declaring config.
  Under pnpm the consumer cannot see `vitest`, so direct references fail in both A and B; routing
  through the tool (which can see its own deps) works in both. The user's prior success with B on
  Yarn Berry relied on hoisting. A keeps the setup inside the tool (Principle II); user chose A.
- **Alternatives considered**: B with routing (works; root config would reference a workspace
  package); editing `tsconfig.base.spec.json` (leaks into functional/e2e); `publicHoistPattern`
  for vitest (masks the dependency boundary).

## R2. Accessibility library

- **Decision**: `vi-axe@^1.2.0` (matcher registered via `vi-axe/extend-expect` setup file; types
  via `/// <reference types="vi-axe/extend-expect" />`).
- **Rationale**: Actively maintained (1.2.0, npm modified 2026-10-01); modern rewrite of jest-axe
  for Vitest; `configureAxe` for rule/impact control. Spike: compliant `<img alt>` passed;
  missing `alt` failed naming `image-alt`; matcher typechecked through `tools-test-unit/globals`.
- **Alternatives considered**: `vitest-axe` 0.1.0 (inactive since 2025-01; reported cases of the
  matcher not being registered at runtime); `axe-core` + custom matcher (more code to own).

## R3. DOM environment

- **Decision**: `jsdom@^30`; factory option `environment: 'dom'` maps to `jsdom`; per-file opt-in
  via `// @vitest-environment jsdom`.
- **Rationale**: Both jsdom 30.1.2 and happy-dom 21.0.1 passed the spike a11y tests; vi-axe
  documents jsdom and axe-core treats it as the reference DOM. Per-file directive resolved jsdom
  without a consumer dependency.
- **Alternatives considered**: happy-dom (faster; less aligned with axe tooling).
- **Note**: vi-axe disables color-contrast rules by default because they are unreliable in jsdom.

## R4. Mocking with globals

- **Decision**: No special handling.
- **Rationale**: Spike: `vi.mock('./dep.ts', …)` declared after the import, with `vi` as a global,
  was hoisted; mocked value observed. Ran via a bin forwarder.

## R5. Bin and exports

- **Decision**: `bin/vitest.js` resolves `vitest/package.json` from the tool and imports
  `vitest.mjs` (same shape as `tools-lint/bin/eslint.js`). Exports: `.` (types `.out-tsc`, default
  `src/index.ts`), `./config` (types `.out-tsc/config.d.ts`, default `src/config.ts`),
  `./globals` (types only), `./tsconfig.unit.json` (preset file).
- **Rationale**: Spike confirmed the forwarder runs Vitest 5.0.4 from a consumer's
  `node_modules/.bin/vitest`.

## R6. DOM guard for accessibility checks (FR-008)

- **Decision**: `tools-test-unit` exports `axe` and `configureAxe` wrappers that throw
  `Accessibility checks require the DOM environment: use createUnitTestConfig({ environment: 'dom' }) or add // @vitest-environment jsdom to the test file.`
  when `document` is undefined, then delegate to vi-axe.
- **Rationale**: Spike: unwrapped `axe` in Node failed with `ReferenceError: document is not defined`.
- **Pitfall (found in T022, 2026-10-14)**: Vitest detects the `@vitest-environment` directive by
  scanning a test file's source text, including string literals and comments. A Node test that
  contained the DOM-required message as a literal (which itself mentions
  `// @vitest-environment jsdom`) silently ran in jsdom. Test files therefore import
  `DOM_REQUIRED` from `./a11y.ts` instead of repeating it, and Node-only a11y tests declare
  `// @vitest-environment node` on their first line.

## R7. Self-reference inside tools-test-unit

- **Decision**: The tool's own `tsconfig.unit.json` extends `./presets/tsconfig.unit.json` and its
  `vitest.config.ts` imports `./src/config.ts` (relative).
- **Rationale**: Workspace convention (user decision 2026-10-14): a project imports its own
  modules via relative paths, never via its own package name.

## R8. Nx cache inputs (SC-006)

- **Decision**: Propose (approval required) adding `"tool-unit"` to `typecheck-unit` inputs and
  `"{workspaceRoot}/tools/test/unit/presets/*.json"` to the `tool-unit` named input in `nx.json`.
- **Rationale**: Without it, a preset change would not invalidate cached `typecheck-unit` results.
- **Alternatives considered**: Leave as-is and rely on `--skip-nx-cache` after tool changes.

## R9. Lint with globals

- **Decision**: No ESLint change expected.
- **Rationale**: `typescript-eslint` recommended disables `no-undef` for `.ts`/`.tsx`. To be
  confirmed by the first lint run on a globals-only test file; if it fails, stop and propose a fix
  in `tools-lint`.

## Sources

- https://github.com/dhshah/vi-axe
- https://github.com/chaance/vitest-axe
- https://snyk.io/advisor/npm-package/vitest-axe
- https://github.com/Fragment256/githatch/pull/63
- npm registry metadata via `pnpm view` (vi-axe, vitest-axe, axe-core, jsdom, happy-dom)
