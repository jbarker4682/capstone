---

description: "Task list for isolated test tooling (unit + functional)"
---

# Tasks: Isolated test tooling (unit + functional)

**Input**: Design documents from `/specs/003-finish-tools-test-functional/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested (spec FR-014, SC-001 unit parity, fixture run).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US4)
- `ISO` = `tools/test/isolated`; `GEN` = `tools/workspace/generators`; `CTP` = `GEN/src/create-tooling-project`;
  `FIX` = `ISO/fixtures/sample`

## Rules for every task

- AGENTS.md §0.2: any failing `pnpm nx` / `pnpm install` → STOP and report. Deliberate-failure checks
  (T023, T026) are not stops.
- Constitution IV: relative imports inside the tool (including the fixture); never `tools-test-isolated` from within itself.
- No `rm -rf`. Leftover ignored dirs are reported for the user to delete (T030).
- Approved deps only (plan Technical Context). T027 and T028 need separate explicit approval.
- Versions: research R1.

---

## Phase 1: Setup

- [X] T001 Baseline: run `pnpm nx run-many -t unit -p tools-test-unit,tools-workspace-generators --skip-nx-cache` and record per-project test counts in this file's Notes (expected 9 and 18).
- [X] T002 Edit `pnpm-workspace.yaml`: add to `catalog:` `react: 19.3.1`, `react-dom: 19.3.1`, `'@types/react': 19.3.0`, `'@types/react-dom': 19.3.0`, `vitest: 5.0.4`, `'@vitest/browser-playwright': 5.0.4`, `axe-core: 4.14.0`; add to `overrides:` `react`, `react-dom`, `'@types/react'`, `'@types/react-dom'` → `'catalog:'`; add top-level `publicHoistPattern: [vitest, '@vitest/*']`. Keep existing entries.
- [X] T003 Run `git mv tools/test/unit tools/test/isolated` and `git rm -r tools/test/functional`.
- [X] T004 Edit `ISO/package.json`: `name` → `tools-test-isolated`; `dependencies` → `@vitejs/plugin-react: 6.1.2`, `@vitest/browser-playwright: catalog:`, `axe-core: catalog:`, `jsdom: ^30`, `playwright: 1.64.1`, `react: catalog:`, `react-dom: catalog:`, `vite: 8.3.4`, `vitest: catalog:`, `vitest-browser-react: 2.3.0` (remove `vi-axe`); `devDependencies` add `@types/react: catalog:`, `@types/react-dom: catalog:`; `exports` → `.` {types `./.out-tsc/index.d.ts`, default `./src/index.ts`}, `./react` {types `./.out-tsc/react.d.ts`, default `./src/react.ts`}, `./unit` {types `./.out-tsc/unit/config.d.ts`, default `./src/unit/config.ts`}, `./functional` {types `./.out-tsc/functional/config.d.ts`, default `./src/functional/config.ts`}, `./globals/unit` {types `./types/unit.d.ts`}, `./globals/functional` {types `./types/functional.d.ts`}, `./tsconfig.unit.json` → `./presets/tsconfig.unit.json`, `./tsconfig.functional.json` → `./presets/tsconfig.functional.json`.
- [X] T005 In `tools/build/package.json`, `tools/test/e2e/package.json`, `GEN/package.json` replace devDependency `tools-test-unit` with `tools-test-isolated: workspace:*`. Run `pnpm install`.

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T006 `git mv` in `ISO/src`: `config.ts` → `unit/config.ts`; `config.unit.ts` → `unit/config.unit.ts`; `dom-optin.unit.ts` → `unit/dom-optin.unit.ts`; `a11y.ts` → `shared/a11y.ts`; `a11y.unit.ts` → `shared/a11y.unit.ts`; `a11y-node.unit.ts` → `shared/a11y-node.unit.ts`. Fix relative imports (`src/index.ts` → `./shared/a11y.ts`; `ISO/vitest.config.ts` → `./src/unit/config.ts`).
- [X] T007 `git mv ISO/types/globals.d.ts ISO/types/shared.d.ts` with content: `/// <reference types="vitest/globals" />` plus `declare module 'vitest' { interface Matchers<T = unknown> { toHaveNoViolations(): T } }` and `export {};`. Create `ISO/types/unit.d.ts` (`/// <reference path="./shared.d.ts" />`) and `ISO/types/functional.d.ts` (`/// <reference path="./shared.d.ts" />` and `/// <reference types="@vitest/browser-playwright" />`).
- [X] T008 [P] `ISO/presets/tsconfig.unit.json` types → `["node", "tools-test-isolated/globals/unit"]`; create `ISO/presets/tsconfig.functional.json` with types `["tools-test-isolated/globals/functional"]`.
- [X] T009 `ISO/tsconfig.unit.json`: replace `types/globals.d.ts` in `include` with `types/unit.d.ts`.
- [X] T010 [P] In `tools/build`, `tools/test/e2e`, `GEN`: `vitest.config.ts` import → `tools-test-isolated/unit`; `tsconfig.unit.json` second `extends` entry → `tools-test-isolated/tsconfig.unit.json`.
- [X] T011 Generator: `CTP/generator.ts` `TOOL_DEPS` → `['tools-lint', 'tools-test-isolated']`; `CTP/files/vitest.config.ts.template` import → `tools-test-isolated/unit`; `CTP/files/tsconfig.unit.json.template` preset → `tools-test-isolated/tsconfig.unit.json`; `CTP/generator.unit.ts`: dependency expectations use `tools-test-isolated`, vitest-config expectation uses `'tools-test-isolated/unit'`, extends expectations use the new preset, and the "does not depend on itself" test generates `test/isolated` and expects `tools/test/isolated/package.json` to have only `tools-lint`.
- [X] T012 Edit `nx.json` `namedInputs`: replace `tool-unit` and `tool-functional` with `tool-isolated-shared` = [`{workspaceRoot}/tools/test/isolated/package.json`, `…/bin/**`, `…/presets/**`, `…/types/shared.d.ts`, `…/src/shared/**`, `…/src/index.ts`], `tool-unit` = [`tool-isolated-shared`, `…/types/unit.d.ts`, `…/src/unit/**`], `tool-functional` = [`tool-isolated-shared`, `…/types/functional.d.ts`, `…/src/functional/**`, `…/src/react.ts`]. `targetDefaults.typecheck-functional.inputs` add `tool-functional`; `targetDefaults.functional.inputs` add `{projectRoot}/vitest.functional.config.ts`.

**Checkpoint**: Structure migrated; unit wiring points at the new package.

---

## Phase 3: User Story 1 - Unit testing keeps working (Priority: P1) 🎯 MVP

**Goal**: Identical unit behavior on the consolidated tool with the new a11y layer.

**Independent Test**: T016 counts equal T001.

- [X] T013 [US1] Rewrite `ISO/src/shared/a11y.ts` on `axe-core` (contract `contracts/a11y.md`): keep exported `DOM_REQUIRED` (same text); `assertDom()`; `AxeRunner = (target: Element | string, options?: axeCore.RunOptions) => Promise<axeCore.AxeResults>`; `axe` mounts strings into a detached `div` in `document.body` (removed after the run), runs `axeCore.run(el, { resultTypes: ['violations'], ...jsdomDefaults, ...options })` where `jsdomDefaults` disables `color-contrast` when `navigator.userAgent` includes `jsdom`; `configureAxe(defaults)` returns an `AxeRunner` merging defaults; export `toHaveNoViolations(results)` returning `{ pass, message }` with the contract's message format.
- [X] T014 [US1] Create `ISO/src/shared/setup.ts`: `import { expect } from 'vitest'; import { toHaveNoViolations } from './a11y.ts'; expect.extend({ toHaveNoViolations });`. `ISO/src/index.ts`: `export { axe, configureAxe } from './shared/a11y.ts';`.
- [X] T015 [US1] `ISO/src/unit/config.ts`: `setupFiles` → `[fileURLToPath(new URL('../shared/setup.ts', import.meta.url))]`; update the matching expectation in `ISO/src/unit/config.unit.ts`.
- [X] T016 [US1] Run `pnpm nx affected -t lint typecheck typecheck-unit unit`; confirm per-project counts equal T001 (tools-test-isolated 9, generators 18).

**Checkpoint**: Migration complete; spec 002 behavior preserved.

---

## Phase 4: User Story 2 - Functional tests in a real browser (Priority: P2)

**Goal**: `functional` runs `tests/functional/**` in headless Chromium.

**Independent Test**: `pnpm nx run tools-test-isolated:functional` passes; a deliberate failure fails.

- [X] T017 [P] [US2] Create `FIX/src/Button.tsx` (`export function Button({ label, onClick }: { label?: string; onClick?: () => void })` rendering `<button type="button">`) and `FIX/tests/functional/render.test.tsx` rendering `<Button label="Go" />` via `render` from `../../../../src/react.ts`, asserting `await expect.element(screen.getByRole('button', { name: 'Go' })).toBeVisible()` and `navigator.userAgent` matches `/Chrome/`.
- [X] T018 [P] [US2] Create `ISO/src/react.ts`: `export { render } from 'vitest-browser-react';`.
- [X] T019 [US2] Create `ISO/src/functional/config.ts`: export `BROWSER_MISSING = 'Chromium for functional tests is not installed. Run: pnpm nx run tools-test-isolated:install-browsers'`; `assertBrowserInstalled(executablePath = chromium.executablePath())` throws `new Error(BROWSER_MISSING)` when `!existsSync(executablePath)`; `FunctionalTestConfigOptions { overrides?: ViteUserConfig }`; `createFunctionalTestConfig(options = {})` calls `assertBrowserInstalled()` then returns defaults per `contracts/functional-config.md` (React plugin, globals, `tests/functional/**/*.{ts,tsx}`, watch false, `setupFiles` → `../shared/setup.ts`, browser enabled/headless/`playwright({})`/one `chromium` instance) merged with `overrides`. Create `ISO/src/functional/config.unit.ts`: `assertBrowserInstalled('/nonexistent')` throws `BROWSER_MISSING`; defaults (include, globals, watch, browser.enabled, headless); overrides merge.
- [X] T020 [US2] Create `ISO/vitest.functional.config.ts`: `import { fileURLToPath } from 'node:url'; import { createFunctionalTestConfig } from './src/functional/config.ts'; export default createFunctionalTestConfig({ overrides: { root: fileURLToPath(new URL('./fixtures/sample', import.meta.url)) } });`.
- [X] T021 [US2] Create `ISO/tsconfig.functional.json`: extends `../../../tsconfig.base.spec.json`; `compilerOptions.tsBuildInfoFile` `.out-tsc/tsconfig.functional.tsbuildinfo`; `include` `["fixtures/**/*.ts", "fixtures/**/*.tsx", "types/functional.d.ts"]`.
- [X] T022 [US2] `ISO/package.json` scripts add `"typecheck-functional": "tsc -p tsconfig.functional.json --pretty false"`, `"functional": "vitest run --config vitest.functional.config.ts"`, `"install-browsers": "playwright install chromium"`.
- [X] T023 [US2] Run `pnpm nx run-many -t typecheck-functional,functional -p tools-test-isolated`. Failure check: create `FIX/tests/functional/failing.test.tsx` with `test('deliberately fails', () => { expect(1).toBe(2); });`, run `pnpm nx run tools-test-isolated:functional --skip-nx-cache`, confirm non-zero exit naming the test, delete the file.

---

## Phase 5: User Story 3 - One accessibility check for both levels (Priority: P3)

**Goal**: Same verdicts in jsdom unit tests and Chromium functional tests.

- [X] T024 [US3] Create `FIX/src/IconButton.tsx` (renders `<button type="button" />` with no accessible name) and `FIX/tests/functional/a11y.test.tsx` importing `axe` from `../../../../src/index.ts` and `render` from `../../../../src/react.ts`: `<Button label="Save" />` → `toHaveNoViolations()` passes; `<IconButton />` → `expect(() => expect(results).toHaveNoViolations()).toThrow(/button-name/)`.
- [X] T025 [US3] Add to `ISO/src/shared/a11y.unit.ts` (jsdom) a case: `<main><button type="button"></button></main>` → throws `/button-name/`. Run `pnpm nx run-many -t unit,functional -p tools-test-isolated`.

---

## Phase 6: User Story 4 - Typecheck each level separately (Priority: P4)

- [X] T026 [US4] Negative check in a consumer (revised 2026-10-15, approved): create `tools/build/src/browser-only-probe.unit.ts` containing `void expect.element(document.body);`; run `pnpm nx run tools-build:typecheck-unit --skip-nx-cache`; confirm it fails on `element` (TS2339); delete the file and rerun to confirm it passes. Run in the tool itself, the probe passes by design (research R8 note).

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T027 ⚠️ Requires separate approval. `AGENTS.md` §1: `tools/test/{unit,functional,e2e}` → `tools/test/{isolated,e2e}`.
- [X] T028 ⚠️ Requires separate approval. `.specify/memory/constitution.md` Principle II list → `tools/test/{isolated,e2e}`; version 1.2.0 → 1.3.0; new Sync Impact Report.
- [X] T029 Run `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional`; quickstart §1 (no `tools-test-unit` / `tools-test-functional` outside `specs/`), §4 (1 instance each of vitest, react, react-dom, axe-core; consumer manifest grep), §5 (cache precision).
- [X] T030 Final report per AGENTS.md §9, listing leftover ignored directories for the user to delete: `tools/test/unit/` (node_modules, .out-tsc) and `tools/test/functional/` (node_modules, .out-tsc).

---

## Dependencies & Execution Order

- Setup → Foundational → US1 → US2 → US3 (needs US2 fixture) → US4 → Polish.
- Same-file sequencing: `ISO/package.json` (T004 → T022); `ISO/src/unit/config.ts` (T006 → T015); `ISO/src/shared/a11y.ts` (T006 → T013); `ISO/src/shared/a11y.unit.ts` (T006 → T025).

### Parallel Opportunities

- T008 with T010.
- T017 with T018.

---

## Parallel Example: User Story 2

```bash
Task: "Create fixture Button + render test"
Task: "Create ISO/src/react.ts"
```

---

## Implementation Strategy

### MVP First

T001–T016: consolidation with unit parity. **STOP and VALIDATE** (counts match baseline).

### Incremental Delivery

US2 (functional runner) → US3 (shared a11y in browser) → US4 (typing separation) → Polish (docs, full gate).

---

## Notes

- Baseline counts (T001, 2026-10-14): tools-test-unit 9 passed; tools-workspace-generators 18 passed.
- T029 (2026-10-15): affected lint/typecheck/typecheck-unit/unit/typecheck-functional/functional
  pass (6 projects; unit isolated 13, generators 18; functional 3). §1: remaining old-name references
  are only under `specs/` (history). §4: 1 instance each of vitest, react, react-dom, axe-core;
  vitest/@vitest hoisted; only `tools/test/isolated/package.json` declares stack packages.
  §5: SC-005 partially met — consumer `typecheck-unit` cached, consumer `unit` re-runs (research R9).
- Commits are the user's (AGENTS.md).
