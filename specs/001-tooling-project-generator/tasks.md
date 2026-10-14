---

description: "Task list for the tooling project generator"
---

# Tasks: Tooling Project Generator

**Input**: Design documents from `/specs/001-tooling-project-generator/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested by spec FR-017. Test files are written before implementation, but they cannot
typecheck or run until `tools-test-unit` is finished (plan.md Complexity Tracking; SC-005). Gates
for this feature are `lint` and `typecheck` only.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- `GEN` = `tools/workspace/generators`; `CTP` = `tools/workspace/generators/src/create-tooling-project`

## Rules for every task

- AGENTS.md §0.2 applies: if any `pnpm nx` / `pnpm install` command fails, STOP and report; do not retry or work around.
- Deleting or renaming files requires the rename/move to be listed in the task (approved here); anything else needs a new approval.
- No `any`, `@ts-ignore`, `eslint-disable`. Named exports only, except `eslint.config.ts` / `vitest.config.ts` (research R7).

---

## Phase 1: Setup

**Purpose**: Confirm how the generator factory is registered (research R1) before building on it.

- [X] T001 Spike the named-export factory: in `GEN/src/create-tooling-project/generator.ts` change `export default async function toolGenerator` to `export async function createToolingProjectGenerator`; in `GEN/generators.json` set `"factory": "./src/create-tooling-project/generator.ts#createToolingProjectGenerator"`; run `pnpm nx g tools-workspace-generators:create-tooling-project spike --dry-run`. If Nx loads the generator (dry-run lists files), append "Spike result: confirmed on Nx 23.2.1" to R1 in `specs/001-tooling-project-generator/research.md`. If it fails because the export cannot be resolved, revert both edits to the default export, append "Spike result: not supported; default export kept" to R1, and STOP to report. Any other failure: STOP per §0.2.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Make the generators project lint and typecheck itself (research R6, partial — test wiring is in the Polish phase).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T002 Edit `GEN/package.json`: add `"scripts": { "lint": "eslint .", "typecheck": "tsc -p tsconfig.json --pretty false" }`, `"nx": { "tags": ["type:tool"] }`, and `"devDependencies": { "tools-lint": "workspace:*" }`. Keep existing fields (`generators`, `exports`, `@nx/devkit` dependency).
- [X] T003 [P] Create `GEN/eslint.config.ts`: `import { createESLintConfig } from 'tools-lint'; export default createESLintConfig({ env: 'node' });`
- [X] T004 [P] Edit `GEN/tsconfig.json`: add `"exclude": ["src/**/*.unit.ts", "src/**/*.unit.tsx"]`; keep everything else.
- [X] T005 [P] Create `GEN/tsconfig.unit.json`: `{ "extends": "../../../tsconfig.base.spec.json", "compilerOptions": { "tsBuildInfoFile": ".out-tsc/tsconfig.unit.tsbuildinfo" }, "include": ["src/**/*.ts", "src/**/*.tsx", "tests/unit/**/*.ts", "tests/unit/**/*.tsx"] }`
- [X] T006 Run `pnpm install`, then `pnpm nx run-many -t lint,typecheck -p tools-workspace-generators`. Both must pass.

**Checkpoint**: Generators project is linted and typechecked.

---

## Phase 3: User Story 1 - Generate a conforming tooling project (Priority: P1) 🎯 MVP

**Goal**: The generator emits a tool project matching [contracts/generated-project.md](./contracts/generated-project.md).

**Independent Test**: Generate `tools/test/unit`, install, confirm targets are exactly `lint`, `typecheck`, `typecheck-unit`, `unit`, and that lint + typecheck pass (quickstart §2–3).

### Tests for User Story 1 ⚠️

- [X] T007 [US1] Create `CTP/generator.unit.ts` using `createTreeWithEmptyWorkspace` from `@nx/devkit/testing` and `describe/it/expect` from `vitest`. In `beforeEach`, write `pnpm-workspace.yaml` to the tree with `packages:` entries `"tools/*"`, `"tools/test/*"`, `"tools/workspace/*"`. Call `createToolingProjectGenerator(tree, { name, skipInstall: true })`. Cover:
  - FR-001: `name: 'lint2'` → `tools/lint2/package.json` with `name: 'tools-lint2'`; `name: 'test/unit'` → `tools/test/unit` with `name: 'tools-test-unit'`.
  - FR-002/FR-005/FR-006: parsed manifest (`JSON.parse`, proves valid JSON) has exactly scripts `lint`, `typecheck`, `typecheck-unit`, `unit` with the values in the contract; `exports['.']` equals `{ types: './.out-tsc/index.d.ts', default: './src/index.ts' }`; `nx.tags` equals `['type:tool']`; `version` is `'0.0.1'`; `description` present only when passed.
  - FR-003/FR-004: `tsconfig.json` `extends` is `'../../tsconfig.base.typecheck.json'` for `lint2` and `'../../../tsconfig.base.typecheck.json'` for `test/unit`; `tsconfig.unit.json` extends the matching `tsconfig.base.spec.json`.
  - FR-007: `src/index.ts` contains `export const` and not `export default`.
  - FR-008: `eslint.config.ts` imports from `'tools-lint'`; `vitest.config.ts` imports from `'tools-test-unit/config'`.
  - FR-009: `devDependencies` is `{ 'tools-lint': 'workspace:*', 'tools-test-unit': 'workspace:*' }` for `lint2`, and `{ 'tools-lint': 'workspace:*' }` for `test/unit`; no `tools-tsconfig`.
  - FR-014: with `skipInstall: true` the returned callback does not call `execSync` (mock `node:child_process` with `vi.mock`).

### Implementation for User Story 1

- [X] T008 [P] [US1] Create `CTP/schema.d.ts` exporting `export interface CreateToolingProjectSchema { name: string; description?: string; skipInstall?: boolean; }`.
- [X] T009 [P] [US1] Edit `CTP/schema.json` (FR-013): `name.description` → "Path under tools/ for the new project; '/' creates nesting (e.g. lint, test/unit). The package name is tools-<path with '/' replaced by '-'>." Keep the existing `pattern`, `$default`, `x-prompt`. Add `"description": "Optional description copied to package.json"` to `description` and `"description": "Skip pnpm install after generation"` to `skipInstall`. Fix indentation to 2 spaces.
- [X] T010 [P] [US1] Create `CTP/files/package.json.template` producing exactly the fields in [contracts/generated-project.md](./contracts/generated-project.md) `package.json` table, using EJS values `packageName`, `description` (emit the field only inside `<% if (description) { %>`), and `devDependencies` (an array of package names rendered as `"<name>": "workspace:*"` entries joined with commas). Output MUST be valid JSON for both the with-description and without-description cases.
- [X] T011 [P] [US1] Fill `CTP/files/tsconfig.json.template`: `extends` `"<%= offset %>tsconfig.base.typecheck.json"`, `compilerOptions` `rootDir: "src"`, `outDir: ".out-tsc"`, `tsBuildInfoFile: ".out-tsc/tsconfig.tsbuildinfo"`, `include` `["src/**/*.ts", "src/**/*.tsx"]`, `exclude` `["src/**/*.unit.ts", "src/**/*.unit.tsx"]`.
- [X] T012 [P] [US1] Rename `CTP/files/tsconfig.spec.json.template` → `CTP/files/tsconfig.unit.json.template` (`git mv`) and fill: `extends` `"<%= offset %>tsconfig.base.spec.json"`, `compilerOptions.tsBuildInfoFile` `".out-tsc/tsconfig.unit.tsbuildinfo"`, `include` `["src/**/*.ts", "src/**/*.tsx", "tests/unit/**/*.ts", "tests/unit/**/*.tsx"]`.
- [X] T013 [P] [US1] Move `CTP/files/index.ts.template` → `CTP/files/src/index.ts.template` (`git mv`) and replace its contents with `export const packageName = '<%= packageName %>';`.
- [X] T014 [P] [US1] In `CTP/files/eslint.config.ts.template` and `CTP/files/vitest.config.ts.template`, remove the leading `// files/...` path comments; leave imports and default exports unchanged.
- [X] T015 [US1] Rewrite `CTP/generator.ts` (depends on T008–T014): keep the named export from T001 (or default export if the spike failed); import `CreateToolingProjectSchema` from `./schema.d.ts` as a type; derive `projectRoot`, `packageName`, `offset = offsetFromRoot(projectRoot)`, `devDependencies = ['tools-lint', 'tools-test-unit'].filter((d) => d !== packageName)` per [data-model.md](./data-model.md); keep the existing "already exists" check before any write; call `generateFiles(tree, path.join(import.meta.dirname, 'files'), projectRoot, { packageName, offset, devDependencies, description: options.description ?? '', tmpl: '' })`; remove `writeJson`; keep the `skipInstall` callback. Use named imports (`import { join } from 'node:path'`).
- [X] T016 [US1] Edit `GEN/generators.json`: description "Scaffold a tooling project under tools/*"; factory as decided in T001.
- [X] T017 [US1] Run `pnpm nx run-many -t lint,typecheck -p tools-workspace-generators`, then quickstart §1–3 (dry run; generate `test/unit`; `pnpm install`; `pnpm nx show project tools-test-unit --json`; lint + typecheck). Confirm SC-002 for `tools-test-unit` and no self-dependency.

**Checkpoint**: `tools/test/unit` exists as a conforming skeleton; US1 delivered.

---

## Phase 4: User Story 2 - Scaffold the missing tooling projects (Priority: P2)

**Goal**: `tools/test/functional`, `tools/test/e2e`, `tools/build` created by the generator (FR-016).

**Independent Test**: quickstart §5 — all four tool projects listed with the 4 expected targets; lint + typecheck pass.

- [X] T018 [US2] Run `pnpm nx g tools-workspace-generators:create-tooling-project test/functional --skipInstall` (creates `tools/test/functional`).
- [X] T019 [US2] Run `pnpm nx g tools-workspace-generators:create-tooling-project test/e2e --skipInstall` (creates `tools/test/e2e`).
- [X] T020 [US2] Run `pnpm nx g tools-workspace-generators:create-tooling-project build --skipInstall` (creates `tools/build`).
- [X] T021 [US2] Run `pnpm install`; for each of `tools-build`, `tools-test-unit`, `tools-test-functional`, `tools-test-e2e` run `pnpm nx show project <name> --json` and confirm targets are exactly `lint`, `typecheck`, `typecheck-unit`, `unit` (SC-002).
- [X] T022 [US2] Run `pnpm nx affected -t lint typecheck`; all must pass with zero manual edits to generated files (SC-001).

**Checkpoint**: All four tool skeletons exist and pass lint + typecheck.

---

## Phase 5: User Story 3 - Fail safely on bad input (Priority: P3)

**Goal**: Invalid names, paths outside workspace globs, and existing paths are rejected with no files written (FR-010–FR-012).

**Independent Test**: quickstart §4 — each refusal reports an error and `git status` shows no changes.

### Tests for User Story 3 ⚠️

- [X] T023 [US3] Add to `CTP/generator.unit.ts`: (a) names `'1bad'`, `'a//b'`, `'a--b'`, `'a-/b'`, `'a/'`, `'a-'` each reject; (b) with `pnpm-workspace.yaml` packages `["tools/*"]` only, `name: 'test/x'` rejects with a message listing the allowed globs; (c) after writing `tools/lint/package.json`, `name: 'lint'` rejects with `tools/lint already exists`; for each case assert `tree.listChanges()` contains only the setup writes.

### Implementation for User Story 3

- [X] T024 [P] [US3] Create `GEN/src/shared/workspace-globs.ts` exporting `readWorkspaceGlobs(tree: Tree): string[]` (reads `pnpm-workspace.yaml`, collects `- "..."`/`- '...'`/`- ...` items under the top-level `packages:` key until the next top-level key) and `matchesWorkspaceGlob(projectRoot: string, globs: string[]): boolean` (segment-wise match; `*` matches exactly one segment; segment counts must be equal). No new dependencies (research R5).
- [X] T025 [US3] In `CTP/generator.ts`, before computing anything else, validate `options.name` against `/^[a-zA-Z](?!.*[-/]{2})(?!.*[-/]$)[a-zA-Z0-9/-]*$/` (same as `schema.json`) and throw `Invalid name "<name>"` on failure (FR-011).
- [X] T026 [US3] In `CTP/generator.ts`, after deriving `projectRoot`, throw `"<projectRoot> is not covered by pnpm-workspace.yaml packages: <globs>"` when `matchesWorkspaceGlob` is false (FR-012). Order: name check → glob check → exists check → writes (FR-010).
- [X] T027 [US3] Run `pnpm nx run-many -t lint,typecheck -p tools-workspace-generators`, then quickstart §4.

**Checkpoint**: All user stories functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T028 Complete research R6 for the generators project: add `"typecheck-unit": "tsc -p tsconfig.unit.json --pretty false"` and `"unit": "vitest run --passWithNoTests"` scripts and `"tools-test-unit": "workspace:*"` devDependency to `GEN/package.json`; create `GEN/vitest.config.ts` (`import { createUnitTestConfig } from 'tools-test-unit/config'; export default createUnitTestConfig();`); run `pnpm install`. Do not run `typecheck-unit` / `unit` (deferred, SC-005).
- [X] T029 [P] Update `specs/001-tooling-project-generator/contracts/generator-options.md` Registration table with the T001 spike outcome.
- [X] T030 Run `pnpm nx affected -t lint typecheck`; report per AGENTS.md §9, listing `typecheck-unit` / `unit` as not run (SC-005).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after T001.
- **US1 (Phase 3)**: after Phase 2.
- **US2 (Phase 4)**: after US1 (needs the finished generator and `tools-test-unit` from T017).
- **US3 (Phase 5)**: after US1; independent of US2.
- **Polish (Phase 6)**: after US1 (T028 needs `tools/test/unit`); T030 last.

### Within Each User Story

- Tests written first (T007, T023) — they are not executable yet (SC-005).
- Templates and schema (T008–T014) before `generator.ts` (T015).
- `workspace-globs.ts` (T024) before wiring (T026).

### Parallel Opportunities

- T003, T004, T005.
- T008–T014 (seven different files).
- T024 alongside T023.
- US2 and US3 can proceed in parallel after US1.

---

## Parallel Example: User Story 1

```bash
Task: "Create CTP/schema.d.ts"
Task: "Edit CTP/schema.json descriptions"
Task: "Create CTP/files/package.json.template"
Task: "Fill CTP/files/tsconfig.json.template"
Task: "Rename + fill CTP/files/tsconfig.unit.json.template"
Task: "Move CTP/files/index.ts.template to files/src/ with named export"
Task: "Tidy eslint/vitest config templates"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. T001 spike → Phase 2 → Phase 3.
2. **STOP and VALIDATE**: `tools/test/unit` passes lint + typecheck with the 4 expected targets.

### Incremental Delivery

1. US1 → generator works; `tools-test-unit` skeleton exists.
2. US2 → remaining three tool skeletons.
3. US3 → hardened input handling.
4. Polish → generators project test wiring; final gate.

---

## Notes

- `typecheck-unit` and `unit` are intentionally not gates for this feature; they become runnable once `tools-test-unit` is finished in its own spec.
- Commit points are the user's decision (AGENTS.md: no agent commits).
- SC-005 satisfied by spec 002 (2026-10-14).
