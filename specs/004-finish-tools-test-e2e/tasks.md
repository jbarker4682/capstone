---

description: "Task list for finishing tools-test-e2e (+ tools-test-common, report convention)"
---

# Tasks: Finish tools-test-e2e

**Input**: Design documents from `/specs/004-finish-tools-test-e2e/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested (FR-008, FR-009, SC-006, SC-007).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US4)
- `COM` = `tools/test/common`; `E2E` = `tools/test/e2e`; `ISO` = `tools/test/isolated`; `FIX` = `E2E/fixtures/app`

## Rules for every task

- AGENTS.md §0.2: any failing `pnpm nx` / `pnpm install` → STOP and report. Deliberate-failure
  checks (T020, T021, T029) are not stops.
- Constitution IV: relative self-imports (fixture → `../../src/…`, `../../bin/…`).
- **Decision (user, 2026-10-15, option A)**: `tools-test-common` is the foundational test tool; it
  MUST NOT depend on `tools-test-isolated` (would create a project-graph cycle). Its own unit tests
  use Node's built-in runner (`node --test`, `node:test`, `node:assert`) — no added dependencies.
- Approved: deps below, catalog/override, `nx.json` changes, AGENTS.md + constitution 1.4.0.
- Versions: research R1.

---

## Phase 1: Setup

- [X] T001 Edit `pnpm-workspace.yaml`: add to `catalog:` `playwright: 1.64.1`, `'@playwright/test': 1.64.1`, `'@axe-core/playwright': 4.14.0`; add to `overrides:` `axe-core: 'catalog:'` (comment: single rule engine, spec 004 FR-006).
- [X] T002 Run `pnpm nx g tools-workspace-generators:create-tooling-project test/common --skipInstall --no-interactive`. Then adjust `COM`: delete `COM/vitest.config.ts` and `COM/src/index.ts`; in `COM/package.json` remove devDependency `tools-test-isolated`, set `"unit": "node --test \"src/**/*.unit.ts\""`, add `"install-browsers": "playwright install chromium"`, replace `exports` with `./a11y`, `./browser`, `./reports` (each `{ types: ./.out-tsc/<name>.d.ts, default: ./src/<name>.ts }`); `COM/tsconfig.unit.json` `extends` → `"../../../tsconfig.base.spec.json"` only (no preset).
- [X] T003 Dependencies: `COM/package.json` `dependencies` `{ "axe-core": "catalog:", "playwright": "catalog:" }`; `E2E/package.json` `dependencies` `{ "@axe-core/playwright": "catalog:", "@playwright/test": "catalog:", "axe-core": "catalog:", "tools-test-common": "workspace:*" }`; `ISO/package.json`: add `"tools-test-common": "workspace:*"`, `playwright` → `catalog:`, remove script `install-browsers`.
- [X] T004 Run `pnpm install`.

---

## Phase 2: Foundational — tools-test-common + isolated adoption (Blocking)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 [P] Create `COM/src/a11y.ts`: move `toHaveNoViolations` from `ISO/src/shared/a11y.ts` and extract `formatViolations(violations: AxeResults['violations']): string` (lines `  <id> (<impact ?? 'n/a'>): <help> — <n> node(s)`); type-only import from `axe-core`. Create `COM/src/a11y.unit.ts` (`node:test` + `node:assert/strict`): pass with 0 violations; fail message contains `found 2:` and both rule ids for a 2-violation fixture object.
- [X] T006 [P] Create `COM/src/browser.ts`: `type BrowserName = 'chromium' | 'firefox' | 'webkit'`; `BROWSER_MISSING(browser)` → `<Chromium|Firefox|WebKit> for tests is not installed. Run: pnpm nx run tools-test-common:install-browsers` (append ` -- <browser>` when not chromium); `assertBrowserInstalled(browser = 'chromium', executablePath = <playwright[browser].executablePath()>)` throws when `!existsSync(executablePath)`. Create `COM/src/browser.unit.ts`: missing path throws `BROWSER_MISSING('chromium')`; firefox message contains `-- firefox`.
- [X] T007 [P] Create `COM/src/reports.ts`: `findWorkspaceRoot(from = process.cwd())` walks up to the directory containing `nx.json` (throws if none); `type TestTarget = 'unit' | 'functional' | 'e2e'`; `reportDir(target, cwd = process.cwd())` = `join(root, 'dist', 'reports', relative(root, cwd), target)`; `isCI()` = `Boolean(process.env.CI)`. Create `COM/src/reports.unit.ts`: `reportDir('e2e', '<root>/apps/web/ui/foo')` ends with `dist/reports/apps/web/ui/foo/e2e`; `findWorkspaceRoot` from a nested dir returns the repo root; `isCI` toggles with `process.env.CI`.
- [X] T008 Run `pnpm nx run-many -t lint,typecheck,typecheck-unit,unit -p tools-test-common`.
- [X] T009 `ISO` adoption: `ISO/src/shared/a11y.ts` remove local `toHaveNoViolations`; `ISO/src/shared/setup.ts` imports `toHaveNoViolations` from `tools-test-common/a11y`; `ISO/src/functional/config.ts` remove local `BROWSER_MISSING` / `assertBrowserInstalled`, call `assertBrowserInstalled('chromium')` from `tools-test-common/browser`; `ISO/src/functional/config.unit.ts` missing-browser case → `assertBrowserInstalled('chromium', '/nonexistent/chromium')` throws `BROWSER_MISSING('chromium')` (both from `tools-test-common/browser`).
- [X] T010 Edit `nx.json` `namedInputs`: add `tool-common` = [`{workspaceRoot}/tools/test/common/package.json`, `{workspaceRoot}/tools/test/common/src/**`]; `tool-isolated-shared` add `tool-common`; replace `tool-e2e` with [`tool-common`, `{workspaceRoot}/tools/test/e2e/package.json`, `…/bin/**`, `…/presets/**`, `…/src/**`]. `targetDefaults`: `typecheck-e2e.inputs` add `tool-e2e`; `e2e.cache` → `false`; `e2e.inputs` add `{projectRoot}/playwright.config.ts`.
- [X] T011 Run `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional`; isolated counts must equal 13 unit / 3 functional.

**Checkpoint**: Shared code extracted; spec 003 behavior intact (new install command name).

---

## Phase 3: User Story 1 - Run e2e tests against a running app (Priority: P1) 🎯 MVP

**Goal**: `e2e` starts the app, runs tests in headless Chromium, stops the app.

**Independent Test**: `pnpm nx run tools-test-e2e:e2e` passes; port 4310 free afterwards.

- [X] T012 [P] [US1] Create `E2E/bin/playwright.js` (forwards to `@playwright/test`'s `cli.js`, same shape as `tools/lint/bin/eslint.js`) and `E2E/bin/serve-static.js` (`serve-static <dir> <port>`, Node `http`, `127.0.0.1`, `/` → `index.html`, `.html` → `text/html`, 404 otherwise); add `"bin": { "playwright": "./bin/playwright.js", "serve-static": "./bin/serve-static.js" }` to `E2E/package.json`; `chmod +x`.
- [X] T013 [US1] Create `E2E/src/config.ts`: `E2EConfigOptions` and `createE2EConfig` per `data-model.md` — calls `assertBrowserInstalled` for each browser (default `['chromium']`); `testDir: 'tests/e2e'`, `testMatch: '**/*.spec.{ts,tsx}'`, `retries: isCI() ? 1 : 0`, `use: { baseURL, trace: 'retain-on-failure' }`, `projects` from `devices` (`Desktop Chrome` / `Desktop Firefox` / `Desktop Safari`), `webServer: { command, url: baseURL, reuseExistingServer: false, timeout: 30_000 }`, `outputDir: reportDir('e2e')`, `reporter`: `[['list']]` locally, CI adds `['junit', { outputFile: join(reportDir('e2e'), 'junit.xml') }]` and `['html', { outputFolder: join(reportDir('e2e'), 'html'), open: 'never' }]`; shallow-merge `overrides`.
- [X] T014 [US1] Create `E2E/src/index.ts`: `export { test } from '@playwright/test'`; `export const expect = baseExpect.extend({ toHaveNoViolations })` (from `tools-test-common/a11y`). Replace generated placeholder. Update `E2E/package.json` `exports`: `.` (`./.out-tsc/index.d.ts` / `./src/index.ts`), `./config` (`./.out-tsc/config.d.ts` / `./src/config.ts`), `./tsconfig.e2e.json` → `./presets/tsconfig.e2e.json`.
- [X] T015 [P] [US1] Create `E2E/src/config.unit.ts` (Vitest globals via `tools-test-isolated`): defaults (`testDir`, `testMatch`, one `chromium` project, `webServer.url`, `outputDir` ends with `dist/reports/tools/test/e2e/e2e`, local reporter `list`); with `vi.stubEnv('CI', '1')`: `retries` 1 and reporters include `junit` and `html`; `browsers: ['firefox']` without Firefox installed throws `BROWSER_MISSING('firefox')` (skip this case if Firefox is installed).
- [X] T016 [US1] Create fixture: `FIX/public/index.html` (lang, title, `<main><h1>Hello</h1><button type="button">Click me</button></main>` + inline script changing the label to `Clicked`); `FIX/playwright.config.ts`: `import { createE2EConfig } from '../../src/config.ts'; export default createE2EConfig({ webServer: { command: 'node ../../bin/serve-static.js public 4310', port: 4310 } });`; `FIX/tests/e2e/app.spec.ts` (import from `../../../../src/index.ts`): click → `Clicked` visible.
- [X] T017 [US1] `E2E/package.json` scripts add `"e2e": "playwright test --config fixtures/app/playwright.config.ts"`.
- [X] T018 [US1] Run `pnpm nx run tools-test-e2e:e2e`; then `ss -ltn | grep -c ':4310 '` → 0.
- [X] T019 [US1] Run `pnpm nx run-many -t lint,typecheck,typecheck-unit,unit -p tools-test-e2e`.
- [X] T020 [US1] Failure check: add `FIX/tests/e2e/failing.spec.ts` (expect missing text, `timeout: 500`), run T018, confirm exit 1 naming the test and port free; delete the file.
- [X] T021 [US1] Startup-failure check: temporarily change the fixture `webServer.command` to `node ../../bin/does-not-exist.js`, run `pnpm nx run tools-test-e2e:e2e`, confirm the `config.webServer was not able to start` message; revert.

**Checkpoint**: MVP — e2e runs against the fixture app.

---

## Phase 4: User Story 2 - Accessibility checks on real pages (Priority: P2)

- [X] T022 [US2] Add `checkA11y(page, options?: { include?: string; exclude?: string; disableRules?: string[] })` to `E2E/src/index.ts` (`AxeBuilder` from `@axe-core/playwright`, apply options, `.analyze()`).
- [X] T023 [US2] Fixture pages `FIX/public/bad.html` (`<main><img src="x.png"></main>`) and `FIX/public/unlabelled.html` (`<main><button type="button"></button></main>`); `FIX/tests/e2e/a11y.spec.ts`: `/` passes `toHaveNoViolations()`; `/bad.html` throws `/image-alt/`; `/unlabelled.html` throws `/button-name/` and the message starts with `expected no accessibility violations, found` (parity with `ISO`).
- [X] T024 [US2] Run `pnpm nx run tools-test-e2e:e2e`; verify one `axe-core` instance (`ls node_modules/.pnpm | grep -cE '^axe-core@'` → 1).

---

## Phase 5: User Story 3 - Diagnose failures + CI reports (Priority: P3)

- [X] T025 [US3] `ISO/src/unit/config.ts`: when `isCI()`, add `reporters: ['default', 'junit']` and `outputFile: { junit: join(reportDir('unit'), 'junit.xml') }`; `ISO/src/functional/config.ts`: always `browser.screenshotDirectory: join(reportDir('functional'), 'screenshots')`, and the same CI reporters with `functional`. Extend `ISO/src/unit/config.unit.ts` and `ISO/src/functional/config.unit.ts` with `vi.stubEnv('CI', '1')` cases.
- [X] T026 [US3] Run `CI=1 pnpm nx run-many -t unit,functional,e2e -p tools-test-isolated,tools-test-e2e --skip-nx-cache`; confirm `dist/reports/tools/test/isolated/unit/junit.xml`, `…/isolated/functional/junit.xml`, `dist/reports/tools/test/e2e/e2e/junit.xml`, `…/e2e/e2e/html/index.html`; confirm `find . -name test-results -o -name playwright-report | grep -v node_modules` is empty.
- [X] T027 [US3] Trace check: with a temporary failing spec (as T020), confirm `dist/reports/tools/test/e2e/e2e/**/trace.zip` exists; delete the spec.

---

## Phase 6: User Story 4 - Typecheck e2e tests (Priority: P4)

- [X] T028 [US4] Create `E2E/presets/tsconfig.e2e.json` (`{ "compilerOptions": { "types": ["node"] } }`) and `E2E/tsconfig.e2e.json` (extends `../../../tsconfig.base.spec.json`, `tsBuildInfoFile` `.out-tsc/tsconfig.e2e.tsbuildinfo`, include `fixtures/**/*.ts`); script `"typecheck-e2e": "tsc -p tsconfig.e2e.json --pretty false"`; run it.
- [X] T029 [US4] Negative check: add `FIX/tests/e2e/probe.spec.ts` with `describe('x', () => {});`, run `pnpm nx run tools-test-e2e:typecheck-e2e --skip-nx-cache`, confirm failure on `describe`; delete and rerun to pass.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T030 AGENTS.md §1: tool list → `tools/test/{common,isolated,e2e}`; add bullet "Outputs: build → `dist/{projectRoot}/`; test reports → `dist/reports/{projectRoot}/{unit|functional|e2e}/` — never inside a project's source or build output." Constitution: Principle II tool list + output convention; add "foundational `tools-test-common` tests itself with the Node runtime's built-in test runner" note; version 1.3.0 → 1.4.0; new Sync Impact Report. Add research R12 (node:test decision) to `specs/004-finish-tools-test-e2e/research.md`.
- [X] T031 Run `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e`; quickstart §5 (single versions; stack packages only in `tools/test/{common,isolated,e2e}/package.json`).
- [X] T032 Final report per AGENTS.md §9.

---

## Dependencies & Execution Order

- Setup → Foundational → US1 → US2 → US3 → US4 → Polish (US2–US4 depend on US1's fixture/config).
- Same-file sequencing: `E2E/src/index.ts` (T014 → T022); `E2E/package.json` (T003 → T012 → T014 → T017 → T028); `ISO/src/functional/config.ts` (T009 → T025); `ISO/src/unit/config.ts` (T025).

### Parallel Opportunities

- T005, T006, T007 (separate files in `COM`).
- T012 with T015.

---

## Parallel Example: Foundational

```bash
Task: "COM/src/a11y.ts + test"
Task: "COM/src/browser.ts + test"
Task: "COM/src/reports.ts + test"
```

---

## Implementation Strategy

### MVP First

T001–T021: common extracted, isolated intact, e2e runs against the fixture. **STOP and VALIDATE.**

### Incremental Delivery

US2 (a11y parity) → US3 (diagnostics + CI reports across levels) → US4 (typing) → Polish.

---

## Notes

- Commits are the user's (AGENTS.md).
