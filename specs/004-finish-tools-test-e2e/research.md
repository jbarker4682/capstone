# Research: Finish tools-test-e2e

Spike (2026-10-15, scratchpad, outside the repo): pnpm 12.10.1, isolated linker, TypeScript 7.0.2,
Chromium 1248 (installed in spec 003). Workspace: `tools-test-common`, `tools-test-e2e`, consumer
`apps/demo` declaring only `tools-test-e2e`. 4 runs.

## R1. Versions (npm registry, 2026-10-15)

| Package | Version | Notes |
|---|---|---|
| @playwright/test | 1.64.1 | matches `playwright` 1.64.1 and Chromium 1248 |
| playwright | 1.64.1 | |
| @axe-core/playwright | 4.14.0 | depends on `axe-core ~4.14.0`; peer `playwright-core >= 1.0.0` |
| axe-core | 4.14.0 | catalog (spec 003) |

## R2. Playwright Test under pnpm (no consumer deps)

- **Decision**: Tool-owned `playwright` bin forwarding to `@playwright/test/cli.js`; tests import
  `test` / `expect` from `tools-test-e2e`; config from `tools-test-e2e/config`. No hoisting.
- **Spike**: consumer `node_modules` contained only `tools-test-e2e` (+ bins `playwright`,
  `serve-static`); one instance each of `@playwright/test`, `playwright`, `playwright-core`,
  `axe-core`; 3/3 tests passed.
- **Rationale**: Playwright Test runs in Node and resolves modules from the importing file, so
  imports through the tool resolve from the tool. Unlike Vitest browser mode (spec 003 R2), nothing
  is bundled from the consumer root.

## R3. App server lifecycle

- **Decision**: `webServer` with `url` readiness, `reuseExistingServer: false`, 30 s timeout. Tool
  bin `serve-static <dir> <port>` (Node `http`, no deps) serves static apps and the fixture.
- **Spike**: port free after passing and failing runs (SC-005). Startup failure reported as
  `Process from config.webServer was not able to start` (US1 scenario 3). Must be run via the
  package script so `node_modules/.bin` is on `PATH` (direct bin invocation failed: `serve-static:
  not found`).

## R4. Accessibility adapter and shared code

- **Decision**: `checkA11y(page, options?)` → `new AxeBuilder({ page }).analyze()` (axe-core
  `AxeResults`, the same type the matcher consumes); `expect = baseExpect.extend({ toHaveNoViolations })`
  using the shared matcher. Shared matcher, formatter, and browser check move to a new
  `tools-test-common` (`./a11y`, `./browser`), consumed by both tools.
- **Spike**: compliant page passed; `bad.html` failed naming `image-alt`; message format identical
  to `tools-test-isolated`.
- **Rationale**: The "adapter" is the shared matcher: both levels already produce `AxeResults`.
  A separate package avoids e2e consumers hashing all of `tools-test-isolated` (spec 003 R9).
- **Override**: `overrides: { axe-core: 'catalog:' }` enforces one engine version even if
  `@axe-core/playwright` later widens its range (today `~4.14.0` already matches).
- **Alternatives considered**: e2e importing from `tools-test-isolated` (cache blast radius);
  copying the matcher (drift).

## R5. Browser check

- **Decision**: `tools-test-common/browser` exports `assertBrowserInstalled(browser = 'chromium')`
  using Playwright's `executablePath()`; message
  `<Browser> for tests is not installed. Run: pnpm nx run tools-test-common:install-browsers`.
  `install-browsers` moves from `tools-test-isolated` to `tools-test-common`
  (`playwright install chromium`). `createE2EConfig` checks every configured browser.
- **Change to spec 003 behavior**: the functional missing-browser message names the new command.

## R6. Typing

- **Decision**: No globals (Playwright Test uses explicit imports). Preset
  `tools-test-e2e/tsconfig.e2e.json` = `{ compilerOptions: { types: ["node"] } }`; consumers extend
  `[<offset>tsconfig.base.spec.json, "tools-test-e2e/tsconfig.e2e.json"]`.
- **Spike**: consumer `tsc` over `tests/e2e/**` + `playwright.config.ts` passed.

## R7. E2E caching (review item)

- **Decision**: Set `targetDefaults.e2e.cache` to `false`.
- **Rationale**: e2e results depend on a running server, browser state, and anything the app talks
  to — not fully captured by Nx inputs.
- **Alternatives considered**: keep caching with `{projectRoot}/playwright.config.ts` input (faster
  local reruns, risk of stale passes).

## R8. Diagnostics and report locations (user decision: scope B)

- **Decision**: All test outputs go to `dist/reports/{projectRoot}/{target}/` via a shared
  `reportDir(target)` helper in `tools-test-common` (R10). e2e: `outputDir` = `reportDir('e2e')`,
  `trace: 'retain-on-failure'`, `retries: CI ? 1 : 0`; reporters `list` locally; on CI also
  `junit` → `reportDir('e2e')/junit.xml` and `html` → `reportDir('e2e')/html` (`open: 'never'`).
  Isolated unit/functional: on CI add Vitest `junit` reporter → `reportDir(target)/junit.xml`;
  functional `browser.screenshotDirectory` → `reportDir('functional')/screenshots`.
- **Rationale**: Build output (`dist/{projectRoot}`, later) stays deployable-only; Nx restores cached
  build outputs by replacing that folder, so test files must not live there; one `dist/reports/`
  root gives CI one artifact path and one JUnit glob (`dist/reports/**/junit.xml`); `dist/` is
  already git-ignored, so no `.gitignore` change.
- **Spike**: Playwright defaulted to `<config dir>/test-results/…/trace.zip`, confirming the default
  scatters outputs per project.
- **Alternatives considered**: per-project `test-results/` (scattered, cleanup per project);
  reports inside each project's build output (breaks deploy/publish and Nx output restore).
- **Deferred**: coverage (reserved `unit/coverage/`); moving build outputs to `dist/{projectRoot}`
  (tools-build spec).

## R9. Nx inputs

- **Decision**: New named input `tool-common` (`tools/test/common/{package.json,src/**}`);
  `tool-isolated-shared` and `tool-e2e` include `tool-common`; `tool-e2e` adds `presets/**`, `bin/**`;
  `typecheck-e2e` adds `tool-e2e`; `e2e` adds `{projectRoot}/playwright.config.ts`.

## R10. `reportDir(target)` helper

- **Decision**: `tools-test-common/reports` exports `findWorkspaceRoot(from = process.cwd())`
  (walks up to the directory containing `nx.json`) and
  `reportDir(target: 'unit' | 'functional' | 'e2e', cwd = process.cwd())` =
  `<workspaceRoot>/dist/reports/<relative(workspaceRoot, cwd)>/<target>`; `isCI()` =
  `Boolean(process.env.CI)`.
- **Rationale**: Nx runs package scripts with `cwd` = project root, so no per-project configuration
  is needed; the target is passed explicitly by each config factory (not inferred from env).
- **Fixture note**: the e2e tool's own fixture runs from `tools/test/e2e`, so its reports land in
  `dist/reports/tools/test/e2e/e2e/`.

## R11. Convention recording

- **Decision**: AGENTS.md §1 and Constitution Principle II gain the output convention
  (`dist/{projectRoot}` for build output, `dist/reports/{projectRoot}/{target}` for test output);
  the tool list becomes `tools/test/{common,isolated,e2e}`. Constitution 1.3.0 → 1.4.0.

## R12. Testing `tools-test-common` (user decision: option A)

- **Decision**: `tools-test-common` runs its unit tests with `node --test "src/**/*.unit.ts"`
  (Node's built-in runner and type stripping); it does not depend on `tools-test-isolated`.
- **Rationale**: `tools-test-isolated` depends on `tools-test-common`; a dev dependency back would
  create a project-graph cycle. Node's runner needs no dependency.
- **Alternatives considered**: Vitest via `tools-test-isolated` (cycle); no tests (violates
  Principle III).

## Sources

- npm registry via `pnpm view`
- Spike logs (this conversation)
