---

description: "Task list for the design system library (React Aria + Terrazzo tokens)"
---

# Tasks: Design system library

**Input**: Design documents from `/specs/006-design-system/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested (FR-008, FR-015, SC-001, SC-006).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US4)
- `DS` = `libs/design-system`; `DT` = `tools/design-tokens`; `BLD` = `tools/build`

## Rules for every task

- AGENTS.md §0.2: any failing `pnpm nx` / `pnpm install` → STOP and report. Specs that assert
  failures are not stops.
- Constitution IV: named exports only (framework-required default exports in `playwright.config.ts`
  and `global-setup.ts` excepted, as in spec 005); relative imports inside a project.
- Constitution II: Terrazzo is imported only in `DT`; `DS` calls the `design-tokens` bin.
- Messages: copy from `contracts/design-tokens-cli.md` verbatim.
- No `className`/`style` props on components; every visual value via `vars[...]` (FR-004).
- Approved at implementation start (plan R10): catalog entries, new projects and their
  dependencies, `nx.json`, `.gitignore`, `BLD` peer-dependency change, `AGENTS.md` §1.
- Stop for review after each phase.

---

## Phase 1: Setup

- [X] T001 `pnpm-workspace.yaml` catalog: add `react-aria-components: 1.22.1`, `react-aria: 3.53.1`, `'@terrazzo/parser': 2.9.0`, `'@terrazzo/plugin-css': 2.9.0`, `'@terrazzo/cli': 2.9.0`.
- [X] T002 [P] Scaffold `DT` (mirror `BLD`'s files): `package.json` (name `tools-design-tokens`, `bin: { "design-tokens": "./bin/design-tokens.js" }`, scripts lint/typecheck/typecheck-unit/unit, `nx.tags ["type:tool"]`, dependencies `@terrazzo/parser`, `@terrazzo/plugin-css`, `@terrazzo/cli` (all `catalog:`), devDependencies `tools-lint`, `tools-test-isolated`), `tsconfig.json`, `tsconfig.unit.json`, `vitest.config.ts` (`createUnitTestConfig()`), `eslint.config.ts` (`env: 'node'`).
- [X] T003 [P] Scaffold `DS`: `package.json` (name `design-system`, `exports { ".": { types ./.out-tsc/index.d.ts, default ./src/index.ts } }`, scripts `design-tokens`, lint, typecheck, typecheck-unit, unit, typecheck-functional, functional, typecheck-e2e, `"e2e": "playwright test --config fixtures/playwright.config.ts"`, `nx: { tags: ["type:lib"], targets: { typecheck: { dependsOn: ["^typecheck", "design-tokens"] } } }`, `peerDependencies` `react`/`react-dom` `catalog:`, `dependencies` `react-aria-components`, `react-aria` `catalog:`, devDependencies `react`, `react-dom`, `@types/react`, `@types/react-dom` (`catalog:`), `tools-design-tokens`, `tools-lint`, `tools-test-isolated`, `tools-test-e2e`, `tools-build` (`workspace:*`)); `tsconfig.json` (src, excludes unit files), `tsconfig.unit.json`, `tsconfig.functional.json` (include `tests/functional/**`, `tests/types/**`), `tsconfig.e2e.json` (include `fixtures/**/*.{ts,tsx}`, exclude `fixtures/.tmp/**`, `lib` dom), `vitest.config.ts` (`createUnitTestConfig({ environment: 'dom' })`), `vitest.functional.config.ts` (`createFunctionalTestConfig()`), `eslint.config.ts` (`env: 'browser'`, `jsxA11y: 'strict'`, `ignores: ['src/generated/**']`).
- [X] T004 `.gitignore`: add `**/src/generated/`. Run `pnpm install`; verify one `vite@`, one `react@`, one `react-aria@3.53.1` in `node_modules/.pnpm`. If the install is blocked by release age, STOP (§0.2) and propose `minimumReleaseAgeExclude` entries.
- [X] T005 `nx.json`: named input `"tool-design-tokens": ["{workspaceRoot}/tools/design-tokens/package.json", "{workspaceRoot}/tools/design-tokens/bin/**", "{workspaceRoot}/tools/design-tokens/src/**"]`; `targetDefaults["design-tokens"] = { cache: true, inputs: ["workspace", "tool-design-tokens", "{projectRoot}/tokens/**", "packageJson"], outputs: ["{projectRoot}/src/generated"] }`. `AGENTS.md` §1: list `tools/design-tokens` with the other tools.
- [X] T006 Verify `pnpm nx show projects` includes `design-system`, `tools-design-tokens`, no fixture projects; `pnpm nx show project design-system --json` shows `typecheck.dependsOn` with `design-tokens`.

---

## Phase 2: Foundational

- [X] T007 [P] `BLD/src/plugins/deps.ts`: a package in the owner's `peerDependencies` counts as declared (same rules as `dependencies`); keep the undeclared message unchanged. Add cases to `BLD/src/plugins/deps.unit.ts` (peer → web bundle; peer → node external with installed version).
- [X] T008 [P] `DT/src/check.ts`: `checkThemes(resolver)` — modifier `theme` with contexts exactly `light` and `dark`, else `design-tokens: the resolver needs a 'theme' modifier with contexts 'light' and 'dark'`; `resolver.apply({ theme })` for each (rethrow Terrazzo's message); compare token id sets → `design-tokens: missing from a theme: <id> (<theme>), …`. `DT/src/module.ts`: `renderModule(css, ids)` → `// Generated by design-tokens. Do not edit.` + `export const tokensCss = <JSON string>;` + `export const vars = { '<id>': 'var(--ds-<id dashes>)', … } as const;` + `export type TokenId = keyof typeof vars;` (ids sorted). `DT/src/generate.ts`: `generate(cwd)` per research R3/R5 (permutation selectors from `contracts/design-tokens-cli.md`, `variableName` `--ds-<id dashes>`), returns `{ count, module }`. Unit tests with fixtures `DT/fixtures/{valid,missing-theme,broken-alias,no-theme}/tokens/*`.
- [X] T009 `DT/src/cli.ts` + `DT/bin/design-tokens.js` (`import '../src/cli.ts'`): run in cwd; missing `tokens/tokens.resolver.json` → `design-tokens: <path> not found`; on success replace `src/generated/` with `tokens.ts` and print `design-tokens: <n> tokens, themes light, dark`; on failure print one message, exit 1, leave `src/generated/` untouched. Run lint, typecheck, typecheck-unit, unit for `tools-design-tokens` and `tools-build`.
- [X] T010 `DS/tokens/{tokens.resolver.json,base.tokens.json,light.tokens.json,dark.tokens.json}` per data-model (modifier `theme`, contexts `light` default + `dark`; semantic `theme.accent`, `theme.accent-text`, `theme.surface`, `theme.surface-raised`, `theme.text`, `theme.text-muted`, `theme.border`, `theme.focus`, `theme.danger`, `theme.disabled`; primitives for space, radius, font family/size/weight, shadow, duration, `focus.width`). Values: text ≥ 4.5:1 and UI/focus ≥ 3:1 against surfaces in both themes. Run `pnpm nx run design-system:design-tokens`; run it again → cache hit.
- [X] T011 [P] `DS/src/styles.ts`: instance id (8 chars, `crypto.randomUUID()`), `scope`, `scopeAttr`, `scoped(css)` (`[data-ds]` → `[data-ds="<id>"]`), `useStyles(id, css)` registry per research R6 (`<style data-ds-style="<instance>:<id>">`, ref-counted in `useInsertionEffect`, removed at 0); no DOM access at import. `DS/src/styles.unit.tsx` (jsdom): insert once for two users, remove at last cleanup, scope rewrite, import touches no DOM.
- [X] T012 `DS/src/Root.tsx` (`DesignSystemRoot({ theme?, children })` per data-model "Root element": scope attrs, `data-ds-theme` only when set, `UNSAFE_PortalProvider` from `react-aria` targeting the inner `<div data-ds-portal>`, uses `useStyles('tokens', tokensCss)`) + `DS/src/index.ts` (named exports: `DesignSystemRoot`, `Theme`, `vars`, `TokenId`). Run lint, typecheck, typecheck-unit, unit for `design-system`.

---

## Phase 3: User Story 1 - Accessible components (Priority: P1) 🎯 MVP

**Independent test**: each component renders inside `DesignSystemRoot`, works by keyboard, has an accessible name, and has 0 axe violations in light and dark.

- [X] T013 [P] [US1] `DS/src/Button.tsx` (`variant?: 'primary' | 'secondary'`) + `DS/tests/functional/Button.test.tsx`.
- [X] T014 [P] [US1] `DS/src/TextField.tsx` (`label: string` required; `description`, `errorMessage`, `isInvalid`, …) + test (label/description/error linked; invalid state announced).
- [X] T015 [P] [US1] `DS/src/Checkbox.tsx` (label as `children`; indeterminate) + test (Space toggles).
- [X] T016 [P] [US1] `DS/src/Select.tsx` (`label: string`, `items: { id: string; label: string }[]`) + test (open with keyboard, popover inside the root's `[data-ds-portal]`, select with Enter, axe with popover open).
- [X] T017 [P] [US1] `DS/src/RadioGroup.tsx` (`label: string`, `options: { value: string; label: string }[]`, `orientation`) + test (arrow keys move selection).
- [X] T018 [P] [US1] `DS/src/Switch.tsx` (label as `children`) + test.
- [X] T019 [US1] Shared rules in every component's CSS: visible focus ring from `theme.focus`/`focus.width` on `[data-focus-visible]`; `@media (prefers-reduced-motion: reduce)` disables transitions; `@media (forced-colors: active)` uses system colors for borders/focus. `DS/src/a11y-css.unit.ts` asserts each component CSS contains both media rules. Export every component and props type from `DS/src/index.ts`.
- [X] T020 [US1] `DS/tests/types/labels.ts`: `@ts-expect-error` for `<TextField />`, `<Select items={[]} />`, `<RadioGroup options={[]} />` without `label`, and for a `className` prop on `Button` (asserts the errors exist; typechecked by `typecheck-functional`).
- [X] T021 [US1] Each component test also runs in `theme="dark"` (axe 0 violations). Run lint, typecheck, typecheck-unit, unit, typecheck-functional, functional for `design-system`.

---

## Phase 4: User Story 2 - Change the look by tokens only (Priority: P2)

**Independent test**: change a token value and regenerate → rendered value changes; unknown token → type error; generation errors name the token.

- [X] T022 [P] [US2] `DT/src/generate.unit.ts`: changed fixture value appears in `tokensCss`; hand-edited output is replaced on regeneration; alias emits `var(--ds-…)`.
- [X] T023 [P] [US2] `DS/tests/types/tokens.ts`: `@ts-expect-error` on `vars['theme.nope']`; `TokenId` includes `'theme.accent'`.
- [X] T024 [US2] `DS/tests/functional/Theme.test.tsx`: two roots side by side (`light`, `dark`) show different computed accent colors; changing `theme` prop updates colors without remounting (TextField keeps typed text); root without `theme` has no `data-ds-theme`.
- [X] T025 [US2] Run typecheck-functional, functional for `design-system`; unit for `tools-design-tokens`.

---

## Phase 5: User Story 3 - Styles live and die with the micro-frontend (Priority: P3)

**Independent test**: sample micro-frontend built with `build web`, mounted twice in a shell; themes, popovers, lazy chunk, unmount, remount.

- [X] T026 [P] [US3] `DS/fixtures/sample-app/{package.json,build.config.ts,src/main.tsx,src/lazy/Form.tsx}`: deps `react`, `react-dom` (`catalog:`); imports the library by relative path `../../../src/index.ts`; `chunks: { form: ['src/lazy'] }`; `mount(container, props)` reuses an existing root and re-renders (live theme switch, no remount), `unmount` calls `root.unmount()`; renders `DesignSystemRoot theme={props.theme}` with a Button and a "Show form" button that lazily loads a Form (TextField, Select, Checkbox, RadioGroup, Switch).
- [X] T027 [P] [US3] `DS/fixtures/shell/{index.html,serve.ts}`: like `BLD/fixtures/shell` (loader `window.capstone`, containers `#a`, `#b`, `/` → 302 `/capstone`), serving `dist/libs/design-system/fixtures/sample-app/` at `/mfe/a/` and `/mfe/b/`, port 4340.
- [X] T028 [US3] `DS/fixtures/{playwright.config.ts,global-setup.ts}`: `createE2EConfig` from `tools-test-e2e/config`, webServer `node shell/serve.ts` (4340); global setup removes `fixtures/.tmp` and runs the `build` bin (`DS/node_modules/.bin/build web`) in `fixtures/sample-app`.
- [X] T029 [US3] `DS/fixtures/tests/e2e/lifecycle.spec.ts`: output is JavaScript only with a `chunks/form-*.js`; A light + B dark show different accents; A's styles all tagged with A's instance and B's with B's; Select popover inside its container; form chunk requested only on "Show form" and its component styles added then; unmount A → `#a` empty, 0 of A's `style[data-ds-style]`, B still styled; remount A restores; with no theme and `colorScheme: 'dark'` emulated the container is dark; live theme switch keeps typed text; axe 0 violations with both mounted.
- [X] T030 [US3] Run `pnpm nx run design-system:e2e`; confirm port 4340 freed.

---

## Phase 6: User Story 4 - Library and build fit the workspace (Priority: P4)

- [X] T031 [P] [US4] `DS/src/source-rules.unit.ts`: no `.css` files under `DS/src` and `DS/fixtures`; no hex/`rgb(`/`hsl(` color literals or `px` values in `DS/src/**/*.tsx` (generated folder excluded).
- [X] T032 [US4] Verify (deliberate check): `pnpm nx run design-system:design-tokens` twice → second is a cache hit; `git check-ignore libs/design-system/src/generated/tokens.ts` succeeds; the sample app's build accepted React as a peer of the library (T030 passing) — record in research R11.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T033 Bundle splitting (approved 2026-10-18): add `"sideEffects": false` to `DS/package.json` so modules used only by a lazy chunk leave the entry bundle; extend `DS/fixtures/tests/e2e/lifecycle.spec.ts`: `main.js` contains no Select/Checkbox/RadioGroup/Switch component CSS (`ds-select-trigger`, `ds-checkbox`, `ds-radio`, `ds-switch`) and `chunks/form-*.js` does. Record the reason in research and `DS/README.md` (JSON has no comments). If Rolldown does not split, STOP and propose per-component subpath exports.
- [X] T034 [P] `DS/README.md`: install/declare (peer React), `DesignSystemRoot` + themes, components and props (from `contracts/design-system-api.md`), tokens (`vars`, editing `tokens/`, regenerating), style lifecycle and scoping, accessibility guarantees.
- [X] T035 [P] `DT/README.md`: usage, conventions, messages (from `contracts/design-tokens-cli.md`).
- [X] T036 Update `specs/006-design-system/quickstart.md` and research (R11+) with anything changed during implementation.
- [X] T037 Run `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e` (plus `run-many` of the default targets for all projects if `affected` misses shared changes); quickstart §1–§5 (§5 as a deliberate check, reverted).
- [X] T038 Final report per AGENTS.md §9.

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → US1 → US2 → US3 → US4 → Polish.
- T004 needs T001–T003; T010 needs T009; T012 needs T010–T011; components (T013–T018) need T012.
- US2 needs US1 components (TextField in T024). US3 needs US1 (all components) and T007 (peer deps).
- Same-file sequencing: `DS/src/index.ts` (T012, T019); `DS/package.json` (T003, T033).

### Parallel Opportunities

- T002 with T003; T007 with T008; T011 with T008–T010.
- T013–T018 (separate component files and tests).
- T022 with T023; T026 with T027.

## Implementation Strategy

MVP = Phases 1–3 (tokens pipeline + accessible components). Then US2 (theming checks), US3 (real
micro-frontend lifecycle), US4, Polish. Stop for review after each phase.
