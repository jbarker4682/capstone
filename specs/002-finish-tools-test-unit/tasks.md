---

description: "Task list for finishing tools-test-unit"
---

# Tasks: Finish tools-test-unit

**Input**: Design documents from `/specs/002-finish-tools-test-unit/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested by spec FR-013 (tool tests) and US1 (spec 001 generator tests become runnable).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US4)
- `TU` = `tools/test/unit`; `GEN` = `tools/workspace/generators`; `CTP` = `GEN/src/create-tooling-project`

## Rules for every task

- AGENTS.md §0.2: any failing `pnpm nx` / `pnpm install` → STOP and report; no retries or workarounds.
- Constitution IV (v1.1.0): a project imports its own modules via relative paths, never its own package name.
- No `any`, `@ts-ignore`, `eslint-disable`. Named exports except `vitest.config.ts` default exports.
- Approved dependencies only: `vitest@^5`, `vi-axe@^1.2.0`, `jsdom@^30` in `TU/package.json`.

## Ordering note

`nx.json` makes `unit` depend on `typecheck-unit`. Test files using globals cannot typecheck until
the global typing exists, so typing is Foundational (Phase 2), ahead of US1. SC-002 ("one change per
generator test file") is measured at the end of US1; US4 later updates the generator's `extends`
assertions because the template itself changes.

---

## Phase 1: Setup

- [X] T001 Edit `TU/package.json`: add `"bin": { "vitest": "./bin/vitest.js" }`; set `exports` to `{ ".": { "types": "./.out-tsc/index.d.ts", "default": "./src/index.ts" }, "./config": { "types": "./.out-tsc/config.d.ts", "default": "./src/config.ts" }, "./globals": { "types": "./types/globals.d.ts" }, "./tsconfig.unit.json": "./presets/tsconfig.unit.json" }`; add `"dependencies": { "jsdom": "^30", "vi-axe": "^1.2.0", "vitest": "^5" }`. Keep scripts, tag, devDependencies. Run `pnpm install`.
- [X] T002 [P] Create `TU/bin/vitest.js` mirroring `tools/lint/bin/eslint.js`: resolve `vitest/package.json` with `createRequire(import.meta.url)`, import `join(dirname(...), 'vitest.mjs')` via `pathToFileURL`. Header comment: `// tools/test/unit/bin/vitest.js: forwards to the real Vitest CLI resolved from tools-test-unit's own deps`.

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T003 Create `TU/src/config.ts` exporting `interface UnitTestConfigOptions { environment?: 'node' | 'dom'; overrides?: ViteUserConfig }` (type from `vitest/config`; if Vitest 5 does not export `ViteUserConfig`, use the config type returned by `defineConfig` and note it) and `function createUnitTestConfig(options: UnitTestConfigOptions = {}): ViteUserConfig` returning `defineConfig({ test: { globals: true, include: ['src/**/*.unit.{ts,tsx}', 'tests/unit/**/*.{ts,tsx}'], environment: 'node', watch: false } })`. Options are wired in T015.
- [X] T004 [P] Replace `TU/vitest.config.ts` with `import { createUnitTestConfig } from './src/config.ts'; export default createUnitTestConfig();`.
- [X] T005 [P] Create `TU/types/globals.d.ts` containing `/// <reference types="vitest/globals" />` and a trailing `export {};`.
- [X] T006 [P] Create `TU/presets/tsconfig.unit.json`: `{ "compilerOptions": { "types": ["node", "tools-test-unit/globals"] } }`.
- [X] T007 Edit `TU/tsconfig.unit.json`: keep `"extends": "../../../tsconfig.base.spec.json"` (no preset — self-reference rule); add `"types/globals.d.ts"` to `include`.
- [X] T008 [P] In `tools/build/tsconfig.unit.json`, `tools/test/functional/tsconfig.unit.json`, `tools/test/e2e/tsconfig.unit.json`, `GEN/tsconfig.unit.json`, change `extends` to an array: `["<existing base path>", "tools-test-unit/tsconfig.unit.json"]` (base paths: `../../` for `tools/build`, `../../../` for the other three). Change nothing else.
- [X] T009 Run `pnpm nx run-many -t lint,typecheck,typecheck-unit -p tools-test-unit,tools-build,tools-test-functional,tools-test-e2e` and `pnpm nx run-many -t lint,typecheck -p tools-workspace-generators`. (`tools-workspace-generators:typecheck-unit` is verified in T011, after T010 removes its `vitest` import.)

**Checkpoint**: Runner, base config, and global typing in place.

---

## Phase 3: User Story 1 - Run unit tests (Priority: P1) 🎯 MVP

**Goal**: Every consumer's `unit` target runs; spec 001 generator tests pass.

**Independent Test**: `pnpm nx run tools-workspace-generators:unit` passes.

- [X] T010 [US1] In `CTP/generator.unit.ts` delete the line `import { beforeEach, describe, expect, it, vi } from 'vitest';` and nothing else.
- [X] T011 [US1] Run `pnpm nx run tools-workspace-generators:unit` (runs `typecheck-unit` first). All spec 001 tests pass, including the `vi.mock('node:child_process', …)` case.
- [X] T012 [US1] Run `pnpm nx run-many -t unit -p tools-test-unit,tools-build,tools-test-functional,tools-test-e2e`; each passes with no test files.
- [X] T013 [US1] Failure check: create `TU/src/failing.unit.ts` with `it('deliberately fails', () => { expect(1).toBe(2); });`, run `pnpm nx run tools-test-unit:unit --skip-nx-cache`, confirm non-zero exit and output naming `deliberately fails`, then delete `TU/src/failing.unit.ts`. This expected failure is not a §0.2 stop.

**Checkpoint**: Spec 001 SC-005 satisfied.

---

## Phase 4: User Story 2 - Shared config with selectable environment (Priority: P2)

**Goal**: `createUnitTestConfig` supports `environment` and `overrides` ([contracts/config-factory.md](./contracts/config-factory.md)).

**Independent Test**: `pnpm nx run tools-test-unit:unit` with the tests below.

- [X] T014 [US2] Create `TU/src/config.unit.ts` (Node env) importing `./config.ts`: defaults (`globals: true`, the two include globs, `environment: 'node'`, `watch: false`); `{ environment: 'dom' }` → `test.environment === 'jsdom'`; `{ overrides: { test: { testTimeout: 1234 } } }` → `testTimeout === 1234` and defaults preserved; `typeof document === 'undefined'`. Create `TU/src/dom-optin.unit.ts` with first line `// @vitest-environment jsdom` asserting `typeof document !== 'undefined'`.
- [X] T015 [US2] In `TU/src/config.ts`, map `environment: 'dom'` → `'jsdom'` (only `'node' | 'dom'` accepted) and apply `overrides` with `mergeConfig(defaults, overrides)` from `vitest/config`.
- [X] T016 [US2] Run `pnpm nx run tools-test-unit:unit`.

---

## Phase 5: User Story 3 - Accessibility checks in unit tests (Priority: P3)

**Goal**: Global `toHaveNoViolations` matcher and DOM-guarded `axe` / `configureAxe` ([contracts/test-globals.md](./contracts/test-globals.md)).

**Independent Test**: `pnpm nx run tools-test-unit:unit` with the a11y tests below.

- [X] T017 [US3] Create `TU/src/a11y.unit.ts` (first line `// @vitest-environment jsdom`) importing `axe` from `./a11y.ts`: `<main><img src="x.png" alt="logo"></main>` passes `toHaveNoViolations`; `<main><img src="x.png"></main>` → `expect(() => expect(results).toHaveNoViolations()).toThrow(/image-alt/)`. Create `TU/src/a11y-node.unit.ts` (Node env): `await expect(axe('<img src="x.png">')).rejects.toThrow("Accessibility checks require the DOM environment: use createUnitTestConfig({ environment: 'dom' }) or add // @vitest-environment jsdom to the test file.")`.
- [X] T018 [P] [US3] Add `/// <reference types="vi-axe/extend-expect" />` to `TU/types/globals.d.ts`.
- [X] T019 [P] [US3] Create `TU/src/a11y.ts`: `const DOM_REQUIRED = "Accessibility checks require the DOM environment: use createUnitTestConfig({ environment: 'dom' }) or add // @vitest-environment jsdom to the test file."`; `assertDom()` throws `new Error(DOM_REQUIRED)` when `typeof document === 'undefined'`; export async `axe(...args: Parameters<typeof viAxe>)` that asserts then delegates to vi-axe's `axe`; export `configureAxe(...args)` returning a runner that asserts on each call then delegates to the vi-axe runner.
- [X] T020 [US3] Replace `TU/src/index.ts` (placeholder `packageName`) with `export { axe, configureAxe } from './a11y.ts';`.
- [X] T021 [US3] In `TU/src/config.ts` default config add `setupFiles: [fileURLToPath(import.meta.resolve('vi-axe/extend-expect'))]`; extend `config.unit.ts` default assertions to include that `setupFiles` entry.
- [X] T022 [US3] Run `pnpm nx run-many -t lint,typecheck,typecheck-unit,unit -p tools-test-unit`.

---

## Phase 6: User Story 4 - Typecheck unit tests with globals (Priority: P4)

**Goal**: New projects get the preset; no leakage into other test configs.

**Independent Test**: generator dry run shows the array `extends`; `typecheck-unit` passes everywhere.

- [X] T023 [US4] Edit `CTP/files/tsconfig.unit.json.template`: `"extends": ["<%= offset %>tsconfig.base.spec.json", "tools-test-unit/tsconfig.unit.json"]`. In `CTP/generator.unit.ts`, change the two `tsconfig.unit.json` assertions to `toEqual(['../../tsconfig.base.spec.json', 'tools-test-unit/tsconfig.unit.json'])` and `toEqual(['../../../tsconfig.base.spec.json', 'tools-test-unit/tsconfig.unit.json'])`. Run `pnpm nx run tools-workspace-generators:unit` and `pnpm nx g tools-workspace-generators:create-tooling-project probe --skipInstall --dry-run --no-interactive`; confirm `tsconfig.base.spec.json` is unchanged (`git diff --quiet tsconfig.base.spec.json`).

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T024 Edit `nx.json` (approved 2026-10-14): add `"tool-unit"` to `targetDefaults["typecheck-unit"].inputs`; add `"{workspaceRoot}/tools/test/unit/presets/*.json"` to `namedInputs["tool-unit"]` (`types/*.d.ts` is already matched by the existing `**/*.{ts,js}` pattern).
- [X] T025 Run `pnpm nx affected -t lint typecheck typecheck-unit unit`, then quickstart §4 grep: `vitest`, `vi-axe`, `jsdom` appear only in `TU/package.json` (FR-012).
- [X] T026 Run `pnpm nx run tools-test-unit:unit` twice; second run is a local cache hit (SC-006). Append to `specs/001-tooling-project-generator/tasks.md` Notes: "SC-005 satisfied by spec 002 (2026-10-14)."

---

## Dependencies & Execution Order

- Setup → Foundational → US1 → (US2, US3, US4 in any order; US3's T021 edits `config.ts` after US2's T015 if both run) → Polish.
- Same-file sequencing: `TU/src/config.ts` (T003 → T015 → T021); `TU/types/globals.d.ts` (T005 → T018); `CTP/generator.unit.ts` (T010 → T023).

### Parallel Opportunities

- T002 alongside T001's edit (before install).
- T004, T005, T006, T008.
- T018, T019.

---

## Parallel Example: Foundational

```bash
Task: "Point TU/vitest.config.ts at ./src/config.ts"
Task: "Create TU/types/globals.d.ts"
Task: "Create TU/presets/tsconfig.unit.json"
Task: "Array extends in 4 consumer tsconfig.unit.json files"
```

---

## Implementation Strategy

### MVP First

T001–T013: runner, typing, generator tests running and passing. **STOP and VALIDATE.**

### Incremental Delivery

US2 (config options) → US3 (a11y) → US4 (generator template) → Polish (cache inputs, full gate).

---

## Notes

- Commits are the user's (AGENTS.md).
- T013's deliberate failure and the temporary file are part of the approved plan.
