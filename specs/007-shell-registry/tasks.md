---

description: "Task list for the host and registry (Module Federation, versioned publish, TanStack Router host)"
---

# Tasks: Host and registry

**Input**: Design documents from `/specs/007-shell-registry/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested (FR-020).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US5)
- `FC` = `libs/federation/core`; `BLD` = `tools/build`; `DEP` = `tools/deploy`; `HOST` = `apps/web/ui/host/app` (project `host-app`);
  `HOSTE2E` = `apps/web/ui/host/e2e` (project `host-e2e`); `DSS` = `apps/web/ui/design-system-sample/app` (project `design-system-sample-app`); `DS` = `libs/design-system`
- Layout change in Phase 4 (research R11, "App layout"): each app is `<name>/app`, with its e2e tests in `<name>/e2e`. Done tasks (T001–T020) keep the paths and project names of the old flat layout (`apps/web/ui/host`, `host`, `design-system-sample`, e2e under `HOST/tests/e2e/`).

## Rules for every task

- AGENTS.md §0.2: any failing `pnpm nx` / `pnpm install` → STOP and report. Specs asserting failures are not stops.
- AGENTS.md §5: `pnpm nx reset` before verifying new or modified behavior.
- Messages verbatim from `contracts/registry.md` and `contracts/deploy-cli.md`.
- Named exports only (framework-required defaults in `playwright.config.ts` / `global-setup.ts` excepted); relative imports inside a project; other projects by package name.
- Every workaround: inline comment + research R11 entry (memory rule). No retries, waits, or timeouts added to tests to make them pass; investigate root causes.
- Test file patterns stay as today (unit `src/**/*.unit.ts(x)`, e2e `tests/e2e/*.spec.ts`; in an `<name>/e2e` project, `tests/*.spec.ts`); type assertions go in unit files (`expectTypeOf` / `@ts-expect-error` in `test()` blocks).
- Approved at implementation start (plan R10): catalog entries, new projects and dependencies, `nx.json`, constitution 1.6.0, `AGENTS.md` §1. Also needed (added here): `@module-federation/runtime` as a devDependency of `BLD` and `DS` (their e2e test shells load through the runtime).
- Stop for review after each phase; suggest commits only at milestones (MVP = end of Phase 3; spec complete).

---

## Phase 1: Setup

- [X] T001 `pnpm-workspace.yaml`: packages + `"libs/*/*"` (for `libs/federation/core`); catalog: add `'@module-federation/vite': 1.23.5`, `'@module-federation/runtime': 2.9.2`, `'@tanstack/react-router': 1.170.45`.
- [X] T002 [P] Scaffold `FC` (name `federation-core`, `type:lib`, exports `.`, scripts lint/typecheck/typecheck-unit/unit, dep `zod: catalog:`, devDeps `tools-lint`, `tools-test-isolated`; tsconfig, tsconfig.unit, vitest config `environment: 'node'`, eslint `env: 'browser'`).
- [X] T003 [P] Scaffold `DEP` (name `tools-deploy`, `type:tool`, bins `publish` → `bin/publish.js`, `release` → `bin/release.js`, `serve-cdn` → `bin/serve-cdn.js`, scripts lint/typecheck/typecheck-unit/unit, dep `federation-core: workspace:*`, devDeps `tools-lint`, `tools-test-isolated`; tsconfigs, vitest, eslint `env: 'node'`).
- [X] T004 [P] Scaffold `HOST` (name `host`, `type:app`, scripts lint, typecheck, typecheck-unit, unit, `build: "build web"`, `publish: "publish --host"`, `release: "release --registry registry/local.json"`, typecheck-e2e, `e2e: "playwright test"`; deps `react`, `react-dom`, `@tanstack/react-router`, `@module-federation/runtime` (catalog), `federation-core`, `design-system` (workspace); devDeps `@types/react`, `@types/react-dom`, `tools-build`, `tools-deploy`, `tools-lint`, `tools-test-isolated`, `tools-test-e2e`; `build.config.ts` `federation: false`; tsconfigs incl. `tsconfig.e2e.json` (`tests/e2e/**`, fixtures), eslint `env: 'browser'`, `jsxA11y: 'strict'`).
- [X] T005 [P] Scaffold `DSS` (name `design-system-sample`, version `0.0.1`, `type:app`, scripts lint, typecheck, `build: "build web"`, `publish: "publish"`; `peerDependencies` + devDependencies `react`, `react-dom` (catalog), deps `design-system: workspace:*`, devDeps `@types/react*`, `tools-build`, `tools-deploy`, `tools-lint`; `build.config.ts` `chunks: { form: ['src/lazy'] }`).
- [X] T006 `BLD/package.json`: dep `@module-federation/vite: catalog:`, devDep `@module-federation/runtime: catalog:`; `DS/package.json` devDep `@module-federation/runtime: catalog:`. Run `pnpm install`; verify `grep -cE '^  vite@8.3.4\(' pnpm-lock.yaml` → 1. If release age blocks a package, STOP (§0.2) and propose options.
- [X] T007 `nx.json`: named input `"tool-deploy": ["{workspaceRoot}/tools/deploy/package.json", "{workspaceRoot}/tools/deploy/bin/**", "{workspaceRoot}/tools/deploy/src/**"]`; `targetDefaults.publish = { "cache": false, "dependsOn": ["build"] }`. `AGENTS.md` §1: list `tools/deploy`.
- [X] T008 Verify `pnpm nx show projects` includes `federation-core`, `tools-deploy`, `host`, `design-system-sample` and no fixture projects; `pnpm nx show project host --json` has `build`, `publish` (dependsOn build), `e2e`.

---

## Phase 2: Foundational

- [X] T009 [P] `FC/src/{contract,registry,resolve,overrides,index}.ts`: `MicroFrontendModule`, `MountProps` (data-model, verbatim); `parseRegistry(unknown)` (zod; rules from data-model: "ids `[a-z0-9-]+` and unique; `path` matches `^/capstone(/[a-z0-9-]+)+$` and no path is a prefix of another (segment-wise); `location` is a valid URL ending in `/`; `name` non-empty; unknown fields rejected"; messages from `contracts/registry.md`); `resolve(registry, pathname)` (home / entry + basePath + path / notFound; trailing slash ignored, case-sensitive); `parseOverrides(search, stored)` + `applyOverrides(registry, overrides)`. Unit tests per rule and message, plus type assertions (`expectTypeOf`, `@ts-expect-error` for a module without `unmount`).
- [X] T010 [P] `BLD/src/config.ts`: `federation?: boolean` (web only; `node` → config error naming the field), default `true`. `BLD/src/federation.ts`: `federationOptions(cwd, packageJson, entry)` → `{ name: <package name, non-[a-zA-Z0-9_] → _>, filename: 'remoteEntry.js', exposes: { './mount': entry }, shared: { <peer>: { singleton: true, requiredVersion: <peer range> } }, manifest: true, dts: false }`; `BLD/src/web.ts` adds `federation(...)` when enabled. `mf-stats.json` and `.vite/manifest.json` cannot be turned off (option B chosen: allowed in build output, not published). Unit tests (name sanitizing, peers → shared, disabled for `federation: false`).
- [X] T011 `BLD/src/plugins/output.ts` + `BLD/src/cli.ts`: after the web bundle is written, list the output folder; allowed `*.js`, `mf-manifest.json`, `mf-stats.json`, `.vite/manifest.json` (option B, 2026-10-19); else fail `<file>: web output may contain only JavaScript and federation metadata (mf-manifest.json, mf-stats.json, .vite/manifest.json)` and remove the output folder. Replace the bundle-hook `.js` check. Unit test for the checker.
- [X] T012 `BLD/fixtures/web` peers `react`/`react-dom`; `BLD/fixtures/shell/index.html` + loader load the sample through `@module-federation/runtime` (`createInstance` providing react, react/jsx-runtime, react-dom, react-dom/client; `registerRemotes`; `loadRemote('<name>/mount')`). Update `BLD/fixtures/tests/e2e/web.spec.ts` output assertion (JavaScript + the allowed metadata) and assert `remoteEntry.js` and `mf-manifest.json` exist (proves federation is wired in). Run lint, typecheck, typecheck-unit, unit, typecheck-e2e, e2e for `tools-build` (after `pnpm nx reset`).
- [X] T013 `DS/fixtures/sample-app/package.json` peers `react`/`react-dom`; `DS/fixtures/shell` loads through the runtime as in T012; update the output assertion in `DS/fixtures/tests/e2e/lifecycle.spec.ts`. Run `design-system` e2e.
- [X] T014 [P] `DEP/src/{paths,publish,release,serve}.ts`, `DEP/bin/{publish,release,serve-cdn}.js`: behavior and messages per `contracts/deploy-cli.md` (app id = federation name `_`→`-`; copy only `*.js` + `mf-manifest.json`; immutability; `--host` writes `<cdn>/capstone/index.html` from `page/index.html` replacing `%HOST_ENTRY%` and `%REGISTRY_URL%`; `release --registry <file>` validates with `parseRegistry`, checks local locations are published, copies to `registry.json`; `--cdn`, `--version`; `serve-cdn` headers). Unit tests with temp folders (copy, refuse overwrite, missing build, registry validation, page rendering) and an HTTP test of `serve-cdn` headers on a free port.

---

## Phase 3: User Story 1 - Open a micro-frontend by URL (Priority: P1) 🎯 MVP

**Independent test**: publish the sample + host to a temp CDN, open its path and a deep link, home, not found.

- [X] T015 [P] [US1] `DSS/src/{main.tsx,lazy/Form.tsx}`: from `DS/fixtures/sample-app` (import `design-system` by name; `mount`/`unmount` typed with `MicroFrontendModule`/`MountProps`; show `props.path`). Build and publish locally (`pnpm nx run design-system-sample:publish`).
- [X] T016 [US1] `HOST/src/loader.ts`: one cached module promise per entry id (dropped on failure), 10 s timeout (`<name> took longer than 10 seconds to load`), contract check (`mount`/`unmount` functions, else `<name> does not export mount and unmount`), federation instance providing react, react/jsx-runtime, react-dom, react-dom/client, @tanstack/react-router. `HOST/src/registry.ts`: `loadRegistry(url)` (fetch → `parseRegistry` → `applyOverrides`). Unit tests with fakes.
- [X] T017 [US1] `HOST/src/{main.tsx,router.tsx,slot.tsx,views/*.tsx}`: read registry URL from `<meta name="mfe-registry">`; TanStack Router routes `/capstone`, `/capstone/$app`, `/capstone/$app/$`, not found; pending = announced `role="status"` "Loading <name>…"; error component = `role="alert"` naming the entry + "Try again" (invalidates the cached module); `Slot` mounts into `<div data-mfe-container>`, effect keyed by entry id only, `navigate` via ref, `onError` → error view, unmount before leaving; site frame (design system: title, nav links to entries, `<main tabIndex={-1}>` focused on view change, `document.title` per view); site error view for registry failures.
- [X] T018 [US1] `HOST/page/index.html` (`%HOST_ENTRY%`, `%REGISTRY_URL%`, `lang`, title) and `HOST/registry/local.json` (entry `design-system-sample`, path `/capstone/design-system`, location `/design-system-sample/0.0.1/`).
- [X] T019 [US1] `HOST/playwright.config.ts` (createE2EConfig; webServer `serve-cdn --dir <workspace>/dist/reports/apps/web/ui/host/e2e-cdn --port 4350`), `HOST/tests/e2e/deploy.ts` as target `e2e-deploy` (Nx builds host and `DSS` first via `dependsOn`; it publishes them and test fixtures into that CDN and runs `release --registry HOST/tests/e2e/fixtures/registry.json`; `e2e` dependsOn `e2e-deploy`; readiness `readyPath: '/registry.json'`, new `tools-test-e2e` option), `HOST/tests/e2e/open.spec.ts`: deep link receives basePath + path; home lists entries; not found; loading announced; axe 0; titles; focus on `<main>`.
- [X] T020 [US1] Run `pnpm nx run host:e2e` (after `pnpm nx reset`); port 4350 freed.

---

## Phase 4: User Story 2 - Links and history (Priority: P2)

- [X] T021 [P] [US2] `HOSTE2E/fixtures/nav-sample/`: micro-frontend with inner links (own router-free `history.pushState` + `popstate` handling) and a button calling `props.navigate('/capstone/design-system')`; increments `window.__mounts`. Fixtures are plain folders built by the cached `host-e2e:e2e-fixtures` target (`scripts/build-fixtures.ts`) and published by `e2e-deploy`; registered in `HOSTE2E/fixtures/registry.json` at `/capstone/nav`.
- [X] T022 [US2] `HOSTE2E/tests/navigation.spec.ts`: A → B, back, forward (1 mount per switch; one container at a time; 0 of A's own `style[data-ds-style^="<instance>:"]`, the host frame's styles not counted); inner navigation and back within A without remount; `navigate` switch recorded in history; returning does not re-download (`mf-manifest.json` requested once per entry); hover/focus preload requests the manifest without mounting; overlapping navigations (FR-008): nav-sample opened with its manifest held, then the design-system sample, then the manifest released; reopening nav-sample is its first mount (`__mounts` = 1), so the superseded load never mounted.
- [X] T023 [US2] Run host e2e (`pnpm nx run host-e2e:e2e`).

---

## Phase 5: User Story 3 - Failures and loading (Priority: P3)

- [X] T024 [P] [US3] Fixtures in `HOSTE2E/fixtures/`: `no-unmount` (exports only `mount`), `throws-on-mount` (and counts the host's cleanup `unmount`), `reports-error` (a "Report error" button calls `onError`), `throws-on-unmount`, registered in the test registry. No `missing` entry: `release` refuses a registry pointing at unpublished bundles, so an unreachable bundle is simulated in the test (`page.route` answers a real entry's manifest with 404).
- [X] T025 [US3] `HOSTE2E/tests/failures.spec.ts`: each case shows the alert naming the entry and reason, "Try again" works once the cause is fixed (Playwright `page.route` to block, then allow), navigation to a healthy entry works; a stalled manifest (`page.route` never fulfilled) shows the timeout message within 10 s (Playwright clock: `clock.install`, `clock.runFor(10_000)`); a throwing `unmount` does not block leaving (logged with `console.error`); unreachable / invalid registry and a page without the registry URL → site error, with no unhandled error.
- [X] T026 [US3] Run host e2e (`pnpm nx run host-e2e:e2e`).

---

## Phase 6: User Story 4 - Shared libraries (Priority: P4)

- [X] ~~T027~~ Removed: all apps use the catalog version of React, so no incompatible-version fixture (spec US4 scenario 2 and the FR-013 fallback are out of scope). Was: Fixture `HOSTE2E/fixtures/peer-mismatch/` with peer `react: "^19.4.0"` (host provides 19.3.1). If Module Federation does not fall back to the fixture's own copy for a range neither satisfies, STOP and report before changing the design.
- [X] T028 [US4] `HOSTE2E/tests/shared.spec.ts`: visiting `DSS` and `nav-sample` downloads React once (neither requests its own shared-library files listed in its `mf-manifest.json`); `DSS` in the host keeps its 006 behavior (theme follows the user preference, lazy `form` chunk on use, popover inside the container, 0 of its own styles after leaving).
- [X] T029 [US4] Run host e2e (`pnpm nx run host-e2e:e2e`). Clean full run in Phase 7 (30 passed); runs on this machine are intermittently interrupted by `net::ERR_NETWORK_CHANGED` aborts (#3, shelved).

---

## Phase 7: User Story 5 - Publish, register, override (Priority: P5)

- [X] T030 [P] [US5] `HOSTE2E/tests/release.spec.ts`: publish `DSS` build as `--version 0.0.1` and `0.0.2` into the test's own CDN (served on its own port, so the shared registry never changes), switch the registry's `location` between them with `release`, a new visit → the version folder the host loads from changes (a new browser context, since `registry.json` may be cached for 60 s); second publish of an existing version fails with the immutability message (spawn the bin).
- [X] T031 [US5] Override: `HOST/src/views/overrides-banner.tsx`, overrides kept in `sessionStorage` (`HOST/src/overrides.ts`) (visible banner "Override active: <id> → <location>", "Clear"); `HOSTE2E/tests/override.spec.ts`: `?mfe-override=design-system-sample=<0.0.2 location>` affects only that entry, banner shown, "Clear" restores.
- [X] T032 [US5] Run host e2e; `pnpm nx run-many -t lint typecheck typecheck-unit unit -p federation-core tools-deploy tools-build host-app host-e2e design-system-sample-app`.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T033 `.specify/memory/constitution.md` 1.5.0 → 1.6.0 (research R9) with Sync Impact Report.
- [X] T034 [P] Docs: `BLD/README.md` (federated web output, peers shared, `federation: false`, build vs publish), note in `specs/005-finish-tools-build/contracts/micro-frontend.md` pointing to `specs/007-shell-registry/contracts/micro-frontend.md`, `DEP/README.md`, `FC/README.md`, `HOST/README.md` (registry, overrides, local run with `serve-cdn`).
- [X] T035 Research R11 (implementation findings, workarounds) and quickstart updates.
- [X] T036 With `--skip-nx-cache` (AGENTS §5): `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e`; `run-many` of default targets for all projects if `affected` misses shared changes; quickstart §5.
- [X] T037 Final report per AGENTS.md §9.
- [X] T038 Root `README.md` (purpose, architecture flow, one section per technology and why, workflow, getting started) and `docs/{architecture,testing,ai-workflow,tooling}/` pages for depth.

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → US1 → US2 → US3 → US4 → US5 → Polish.
- T009 before T014 (registry validation) and T016; T010–T011 before T012–T013 and T015; T014 before T019.
- US2–US5 build on US1's host and e2e harness; they are independent of each other except shared fixtures.
- Same-file sequencing: `BLD/src/web.ts` and `BLD/src/cli.ts` (T010, T011); `HOSTE2E/fixtures/registry.json` (T019, T021, T024, T027, T030).

### Parallel Opportunities

- T002–T005; T009 with T010 and T014.
- T015 with T016; T021, T024, T027, T030 fixtures.

## Implementation Strategy

MVP = Phases 1–3 (federated builds, deploy tool, contract library, host opening micro-frontends by URL).
Then navigation, failures, sharing, release/override, polish. Stop for review after each phase.
