# Research: Isolated test tooling (unit + functional)

Spike (2026-10-14, scratchpad, outside the repo): pnpm 12.10.1, isolated linker, TypeScript 7.0.2,
Chromium via Playwright 1.64.1 (`chromium-1248`, `chromium_headless_shell-1248`, installed by the user).

## R1. Versions (npm registry, 2026-10-14)

| Package | Version |
|---|---|
| react, react-dom | 19.3.1 |
| @types/react, @types/react-dom | 19.3.0 |
| vitest, @vitest/browser-playwright | 5.0.4 |
| playwright | 1.64.1 |
| vite | 8.3.4 |
| @vitejs/plugin-react | 6.1.2 |
| vitest-browser-react | 2.3.0 |
| axe-core | 4.14.0 |
| jsdom | ^30 (as spec 002) |
| storybook, @storybook/* (deferred) | 10.6.2 |

## R2. Runner resolution under pnpm

- **Decision**: Hoist `vitest` and `@vitest/*` via `publicHoistPattern` (Constitution v1.2.0).
- **Spike results**:

  | Variant | Functional test | Stories as tests |
  |---|---|---|
  | Stack as tool `dependencies` only | ❌ unresolved `optimizeDeps.include`; tester iframe never ready | ❌ |
  | Tool Vite plugin resolving from the tool | ❌ pre-bundling bypasses plugins | ❌ |
  | Stack as tool `peerDependencies` | ❌ peers of `workspace:` links satisfied from the tool; nothing linked into consumers | ❌ |
  | Hoist `vitest`, `@vitest/*`, `storybook`, `@storybook/*` | ✅ | ❌ "Vitest failed to find the runner" |
  | **Hoist `vitest`, `@vitest/*` only** | ✅ | n/a (deferred) |

- **Rationale**: Browser mode resolves bare imports and pre-bundled deps from the project root;
  pnpm links only declared deps there; binaries do not make packages importable.
- **Disk**: one store copy; symlinks + hard links; catalog/overrides keep one `.pnpm/<pkg>@` dir.

## R3. Consolidation (user decision B, name "isolated")

- **Decision**: One tool for runner-based levels (unit, functional, later stories); e2e separate.
- **Rationale**: Unit/functional/stories share the runner; e2e uses a different runner and needs a
  running app. Consolidation removes duplicated config, setup, typing, a11y code, and the duplicate
  `vitest` bin. "isolated" = no running application or services required; pairs with "e2e".
- **Alternatives considered**: per-level tools (duplication + bin collision); single tool for all
  levels (mixes lifecycles); core + per-level tools (most packages; bin collision remains).
- **Migration**: `git mv tools/test/unit tools/test/isolated` (history preserved); delete
  `tools/test/functional` (generated placeholders only).

## R4. One accessibility layer (review item)

- **Decision**: Replace vi-axe with a tool-owned layer on axe-core used by both levels:
  `axe(target: Element | string, options?)`, `configureAxe(defaults)`, global `toHaveNoViolations`,
  DOM guard with spec 002's `DOM_REQUIRED` message. HTML strings are mounted into a detached
  container in `document`. In jsdom the `color-contrast` rule is disabled by default (vi-axe parity:
  unreliable without layout); in real browsers it stays enabled.
- **Spike**: axe-core matcher in Chromium: labelled button passes; unlabelled fails with
  `button-name` (3/3 tests).
- **Rationale**: vi-axe's `extend-expect` imports `node:util` and cannot load in a browser; one
  implementation guarantees identical verdicts and a single engine version (removes the axe-core
  override from the previous plan).
- **Compatibility**: spec 002 tests (`a11y.unit.ts`, `a11y-node.unit.ts`) must pass unchanged
  apart from import paths.

## R5. Version policy

- **Decision**: Catalog: React family, `vitest`, `@vitest/browser-playwright`, `axe-core`.
  Overrides: React family → `catalog:`. Hoist: `vitest`, `@vitest/*`.

## R6. Missing-browser check

- **Decision**: `createFunctionalTestConfig()` checks `existsSync(chromium.executablePath())`
  (from `playwright`) and throws
  `Chromium for functional tests is not installed. Run: pnpm nx run tools-test-isolated:install-browsers`.
  Tool script `install-browsers`: `playwright install chromium`.
- **Rationale**: Works regardless of which bin runs; Playwright's own hint (`npx …`) is wrong here.

## R7. Fixture

- **Decision**: `tools/test/isolated/fixtures/sample` (outside workspace globs), relative imports,
  React resolved from the tool's `node_modules`. Tool scripts: `functional`
  (`vitest run --config vitest.functional.config.ts`) and `typecheck-functional`.

## R8. Typing per level

- **Decision**: `types/shared.d.ts` (vitest globals + matcher augmentation), `types/unit.d.ts`,
  `types/functional.d.ts` (adds browser-mode types). Exports `./globals/unit`,
  `./globals/functional`; presets `./tsconfig.unit.json`, `./tsconfig.functional.json`.
- **Note (T026, 2026-10-15)**: Consumers using only the unit preset cannot see browser-mode APIs
  (`expect.element` → TS2339 in `tools-build`). The tool's own `typecheck-unit` does see them by
  design: its unit tests cover `src/functional/config.ts`, whose imports bring the browser-mode type
  augmentations into that program.

## R9. Nx inputs

- **Decision**: Named inputs `tool-isolated-shared` (`package.json`, `bin/**`, `presets/**`,
  `types/shared.d.ts`, `src/shared/**`, `src/index.ts`), `tool-unit` = shared +
  `types/unit.d.ts` + `src/unit/**`, `tool-functional` = shared + `types/functional.d.ts` +
  `src/functional/**` + `src/react.ts`. `typecheck-unit` / `typecheck-functional` include their tool
  input; `functional` adds `{projectRoot}/vitest.functional.config.ts`.
- **Finding (T029, 2026-10-15)**: After a unique change to `src/functional/config.ts`,
  `tools-workspace-generators:typecheck-unit` stayed cached (it hashes dependency `.d.ts` outputs),
  but `tools-workspace-generators:unit` re-ran: `targetDefaults.unit.inputs` includes `^production`,
  i.e. the whole dependency `src/**`, which outweighs the split `tool-unit` input.
- **Decision**: Accept (user, 2026-10-15). Removing `^production` from `unit` would let every
  project's unit cache ignore runtime-only dependency changes (stale passes); a project-level
  `production` override would drop functional sources from the tool's own `typecheck` inputs.
- **Follow-up (only if tool changes become frequent)**: split the tool's shared/unit and functional
  code into separate packages so `^production` scopes naturally.

## Sources

- https://storybook.js.org/docs/writing-tests/integrations/vitest-addon
- npm registry via `pnpm view`
- Spike logs (this conversation)
