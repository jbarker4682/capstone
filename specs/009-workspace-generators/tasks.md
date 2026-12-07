---

description: "Task list for workspace generators (apps, libs, packages), module boundaries, shared e2e tooling, package tooling"
---

# Tasks: Workspace generators for apps, libs, and packages

**Input**: Design documents from `/specs/009-workspace-generators/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested by FR-029 (generator unit tests; generate-and-run checks), FR-022a (rule-table tests),
FR-012 (platform starter tests), FR-010a / SC-009 (host-e2e parity). Each implementation task includes its unit
tests; validation tasks run the [quickstart.md](./quickstart.md) scenarios.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US6)
- `GEN` = `tools/workspace/generators`; `LINT` = `tools/lint`; `BUILD` = `tools/build`; `DEPLOY` = `tools/deploy`;
  `E2E` = `tools/test/e2e`; `COMMON` = `tools/test/common`; `HOSTE2E` = `apps/web/ui/host/e2e`;
  `R<n>` = `research.md` item; `OPTS` = `contracts/generator-options.md`; `PROJ` = `contracts/generated-projects.md`;
  `RULES` = `contracts/boundary-rules.md`; `E2ET` = `contracts/e2e-tooling.md`; `PKGT` = `contracts/package-tooling.md`;
  `DM` = `data-model.md`

## Rules for every task

- AGENTS.md §0.1: post the plan and wait for approval before any edit; §0.2: any failing `pnpm nx` /
  `pnpm install` / generator run → STOP and report.
- Projects call tool bins and interfaces only; no consumer imports eslint, vite, vitest, playwright, publint, API
  Extractor, or `@nx/*` directly (Principle II).
- Named exports, strict TypeScript, no `any` / `@ts-ignore` / `eslint-disable`; relative self-imports (Principle IV).
  Config files their tool loads as a default export (ESLint, Vitest, Playwright, build configs) keep that default
  export, as today (plan, Constitution Check IV).
- Tests assert our behavior (paths, names, tags, refusals, exit codes, file contents we write), not vendor
  internals or exact vendor message text (memory rule).
- Generators: any validation failure throws before a write, naming the problem; workspace unchanged (FR-002).
- Validation tasks generate throwaway projects in a scratch copy of the working tree, never in the repository
  (FR-029); the real working tree is unchanged by them.
- Stop for review after each phase; one issue and commit per phase on branch `009-workspace-generators`, one PR
  after the last phase (milestone workflow).

---

## Phase 1: Setup

**Purpose**: prove the risky integrations, amend the constitution before any Nx package is installed, then apply
the lint dependencies and workspace changes.

- [X] T001 Spikes in a scratch copy of the workspace (outside the repo, scratchpad), each a pass/fail report to the owner; any failure → STOP and propose that item's fallback (§0.2): (a) R3: add `@nx/eslint-plugin` 23.2.1 and `eslint-plugin-import-x` 4.17.1 to `tools-lint`, enable `@nx/enforce-module-boundaries` with two tagged projects and `import-x/no-cycle`; with ESLint 10.12 and pnpm 12 both load through `tools-lint`'s bin; the boundary rule reports a forbidden import naming both projects and a two-project cycle; `import-x/no-cycle` reports a two-file cycle of relative `.ts`/`.tsx` imports with import-x's built-in resolver; confirm the `eslint-config-prettier` and `eslint-import-resolver-node` peers are not needed; the linted projects declare only `tools-lint` (fail if a project must declare either plugin itself); a browser-tagged project's `vitest.config.ts` importing a `scope:tooling`/`runtime:node` tool passes with the config-file constraint set while the same import from `src/` fails; then, in a scratch copy of the real repository with R5's tags applied, run the boundary rule and `import-x/no-cycle` on every project, list every violation and the lint time per project, and bring any violation to the owner before T012, who chooses: retag, fix the import in this feature, or an owner-approved spec change (no deferral: FR-025 requires lint to pass); (b) R11: add `@microsoft/api-extractor` 7.59.4 with the override `"@microsoft/api-extractor>typescript": "npm:@typescript/typescript6@^6.0.2"`; on a two-file package with one external dependency, run the `build package` sequence: Vite library mode emits `index.js` with the dependency external, TypeScript 7 emits declarations to `.out-tsc`, API Extractor rolls them up into `dist/index.d.ts` and writes a correct `.api.md`; fail if the rollup is wrong (it must match the `.d.ts` TypeScript 7 emits for the same sources) or `pnpm why typescript` shows a TypeScript other than 7 and the one 6; add a second package that re-exports types from the first through `workspace:^` and roll it up; confirm `build package` refuses a package that imports a workspace library; also build a `runtime:node` package importing `node:path` (Node target, built-in external), pack it, and load it outside the workspace; (c) R12: add `@nx/js` 23.2.1 to `tools-deploy`, re-export its version actions from a one-line file, point `nx.json` `release.version.versionActions` at it, and `pnpm nx release --dry-run` on two packages (one depending on the other with `workspace:^`) prints a version for each, a changelog entry, and the dependent bump, changing no file, with `release.version.currentVersionResolver: "disk"` and `npm_config_registry` pointing at an unreachable local port (no registry call); the packed dependent's manifest has `^<version>` in place of `workspace:^`; `nx.json` has no `plugins` entry and no target uses an Nx executor after the install; the single command `pnpm nx release --dry-run` also runs each package's `nx-release-publish` as `publish-package --dry-run` and prints the packed file list; (d) R6: in a scratch copy, a template-shaped app (`mount`/`unmount`, React from `catalog:` as a peer, `design-system` and a page library from `workspace:*` as dependencies, no `build.config.ts`) built with `build web` emits a federation manifest, shares React as the host does, bundles the page (fail if it appears as a shared or external module), and, after `publish`, loads in the locally served host. Result 2026-10-25: (a)–(d) pass with the R3, R5, R7, R12 corrections; (e) the `tools-test-e2e` links make a project cycle Nx refuses (R7).
- [X] T002 `/speckit-constitution`: 1.7.0 → 2.0.0 (MAJOR: Principles I and II redefined; owner, 2026-10-24) per R13, committed before T004: Principle I code locations (`apps/web/ui/<name>/{app,e2e}`, `apps/platform/<name>/{app,e2e}`, `libs/{web,platform,shared}/<group>/<name>`, `libs/web/ui/pages/<name>`, `packages/<name>`, `tools/*`; the existing `libs/design-system`, `libs/federation/core`, `libs/ollama` stay allowed until #13 moves them), Nx rule (keep "targets are inferred from each project's `package.json` scripts"; "Nx plugins MUST NOT be used to infer targets or to stand between a target and its tool's own CLI (no `nx.json` `plugins` entries, no Nx executors). Nx packages MAY be used as libraries: `@nx/devkit` for generators, `@nx/eslint-plugin` rules through `tools-lint`, and `@nx/js` version actions for `nx release` through `tools-deploy`; no other Nx package. A listed package's own dependencies (such as `@nx/js` under `@nx/eslint-plugin`) come with it."), Principle II's "Nx plugins remain forbidden (Principle I)" reworded to point at that rule, every project tagged scope/type/runtime with lint enforcing the boundary rules and file-level cycles, packages self-contained, MIT, consumed from built output; Principle II output rule (apps `dist/{projectRoot}/`, packages `{projectRoot}/dist/`, reports unchanged, plus the e2e test CDN at `dist/reports/{projectRoot}/cdn`, next to Playwright's `e2e/` folder because Playwright empties that folder at start; already used by `host-e2e`); stack line "ESLint 9 (flat config)" → "ESLint 10 (flat config)" (the workspace is already on ESLint 10: `tools-lint` declares `eslint ^10`; no upgrade task); `Last Amended`, Sync Impact Report.
- [X] T002a `/speckit-constitution`: 2.0.0 → 2.1.0 (MINOR; owner, 2026-10-26): Nx packages may be used as libraries inside `tools/*`, never as plugins or executors between Nx and a tool's own CLI; ADR 0028; `AGENTS.md` §1 and §4 follow.
- [X] T003 `AGENTS.md`: §1 repo shape (families, groups, layers, web app → page `libs/web/pages/<name>` → features, `packages/<name>` with `@jrb-capstone` scope, package output in `{projectRoot}/dist/`, the build/deploy/test steps now in `tools-test-e2e` replacing the "move when a second e2e project needs them" note, tags and boundary rules, generator list, `tools/lint` on ESLint 10, and that layer rules apply between projects, not inside a page or the platform starter); §4 "Never" Nx line matches T002's wording.
- [X] T004 Lint dependencies (R15, approved with the plan): `pnpm-workspace.yaml` catalog adds `@nx/eslint-plugin: 23.2.1`, `eslint-plugin-import-x: 4.17.1`; `LINT/package.json` adds both; `allowBuilds` adds `unrs-resolver: false`; `packageExtensions` give `nx` and `@nx/js` `typescript: npm:@typescript/typescript6@^6.0.2`, each with a comment (R3); then `pnpm install` (no `minimumReleaseAgeExclude` additions expected; if needed, STOP and ask); then confirm `nx.json` has no `plugins` entry and `pnpm nx show projects` lists the same projects as before.
- [X] T005 `pnpm-workspace.yaml` `packages:`: replace `apps/platform/*` with `apps/platform/*/*`, add `libs/*/*/*` (which also covers `libs/web/pages/<name>`; keep `libs/*`, `libs/*/*` until #13), keep `packages/*` (FR-026); then `pnpm nx show projects` lists exactly T004's projects (`apps/platform` is empty today, so the glob swap drops nothing); any difference → STOP.
- [X] T006 `nx.json` (approved with the plan): `lint.inputs` add `^packageJson`; `e2e` add `"parallelism": false`; then `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache` passes unchanged.

**Checkpoint**: spikes pass, constitution 2.0.0, lint dependencies installed, workspace verification green.

---

## Phase 2: Foundational

**Purpose**: shared generator helpers and the tag scheme on existing projects; blocks every story.

- [X] T007 [P] `GEN/src/shared/names.ts` + `names.unit.ts`: `validateSegment(value, label)` with pattern `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (DM "Name segment": rejects uppercase, leading digit, `/`, consecutive or trailing `-`, empty), `titleCase(name)`, package-name builders per kind (R2 table, including `<name>-page`).
- [X] T008 [P] `GEN/src/shared/paths.ts` + `paths.unit.ts`: `assertNewProject(tree, root, packageName)`: root covered by a workspace glob (uses `workspace-globs.ts`), no `package.json` at root, package name not used by any workspace `package.json`; error messages name the path, glob list, or clashing project.
- [X] T009 [P] `LINT/src/boundaries/layers.ts` + `layers.unit.ts` exported as `tools-lint/boundaries`, a side-effect-free data module with no imports (a unit test checks importing it does not load `eslint`) (DM "Family": `web`: `feature`, `ui`, `data-access`, `util`; `platform`: `domain`, `application`, `adapters`, `api`, `util`; `runtime-agnostic`: `contracts`, `util`), the one source of family layers (FR-022a); `GEN/package.json` moves `tools-lint` to `dependencies`; `GEN/src/shared/tags.ts` + `tags.unit.ts`: tag sets per kind from R2 (`scope:*`, `type:*`, `runtime:*`; `scope:shared` when group is `shared`; pages `scope:<name>`, `type:page`, `runtime:browser`; tools `scope:tooling`, `type:tool`, `runtime:node`) and `assertLayer(family, layer)` reading the `tools-lint/boundaries` table, listing the allowed layers on failure. (Workspace globs are already read from `pnpm-workspace.yaml` by `workspace-globs.ts`.)
- [X] T010 [P] `GEN/src/shared/install.ts` + `install.unit.ts`: `installCallback(skipInstall)` returns the `pnpm install` callback used by every generator; tests: `skipInstall: true` returns no callback, the default returns one.
- [X] T011 `GEN/src/create-tooling-project/`: use the shared helpers; template tags become `["scope:tooling", "type:tool", "runtime:node"]`; existing tests pass with only the tag assertion updated (output otherwise byte-identical, FR-001).
- [X] T012 Retag every existing project per R5 (`nx.tags` in each `package.json`, replacing `type:lib` and the old tags): `host-app` `scope:host type:app runtime:browser`; `host-e2e` `scope:host type:e2e runtime:node`; `design-system-sample-app` `scope:design-system-sample type:app runtime:browser`; `design-system` `scope:shared type:ui runtime:browser`; `federation-core` `scope:shared type:contracts runtime:isomorphic` (imported by browser apps and by `tools-deploy`); `ollama-lib` `scope:shared type:adapters runtime:node` (owner, 2026-10-24); apply any tag change the owner approved after T001(a); each of the 10 `tools-*` `scope:tooling type:tool runtime:node`; then check from `pnpm nx show projects --json` / each `package.json` that every project has exactly one `scope:*`, one `type:*`, and one `runtime:*` tag; verification passes.

**Checkpoint**: shared helpers tested, every project carries three tags.

---

## Phase 3: User Story 1 - Generate a web UI app the host can load (Priority: P1) 🎯 MVP

**Goal**: `create-web-app` produces a thin federated micro-frontend and its page library, registered in the host's
local registry, with an optional e2e project that uses build, deploy, and serve steps moved from `host-e2e` into
`tools-test-e2e`.

**Independent Test**: quickstart §1 and §2.

- [X] T013 [P] [US1] `COMMON/src/reports.ts` + test (`node --test`): `cdnDir()` returns `dist/reports/{projectRoot}/cdn` for the current project, next to `reportDir()`; export it.
- [X] T014 [US1] `E2E/src/fixtures.ts` + `bin/e2e-fixtures.js` + `src/tests/fixtures.unit.ts`: builds every folder under `fixtures/` holding a `package.json` with `build web` (E2ET "Bin `e2e-fixtures`"); no folders → exit 0; a failed build exits non-zero naming the folder. Add the bin to `E2E/package.json`.
- [X] T015 [US1] `E2E/src/deploy.ts` + `bin/e2e-deploy.js` + `src/tests/deploy.unit.ts` (process runner injected, faked in tests): reads `e2e.deploy.json` (DM "e2e deploy config": `apps` `{ project, versions? }[]`, `fixtures` boolean default `false`, `host`, `registry`), empties `cdnDir()`, publishes apps (then extra versions), fixtures when enabled, the host with `--host`, releases the registry (E2ET steps 1–5); unknown project, missing build, or failed step → non-zero naming the step and project.
- [X] T016 [US1] `E2E/src/config.ts` + `config.unit.ts` (existing file, cases added in place; it moves under #12): `createE2EConfig({ cdn: { port? } })` (default 4350) adds `serve-cdn --dir <cdnDir> --port <port>` ready on `/registry.json`; `cdn` and `webServer` mutually exclusive in the type (E2ET).
- [X] T017 [US1] Migrate `HOSTE2E`: add `e2e.deploy.json` (`apps`: `design-system-sample-app` with `versions: ["0.0.2"]`; `fixtures: true`; `host: host-app`; `registry: fixtures/registry.json`); `package.json` scripts `e2e-fixtures` → `e2e-fixtures`, `e2e-deploy` → `e2e-deploy`; `playwright.config.ts` → `createE2EConfig({ cdn: {}, overrides: { testDir: 'tests' } })`; keep the existing `nx.targets` chain (`e2e` depends on `typecheck-e2e` and `e2e-deploy`; `e2e-deploy` depends on `e2e-fixtures` and the `host-app` and `design-system-sample-app` builds); the host is static, published to the test CDN with `--host` by `e2e-deploy` and served with the apps by `serve-cdn`, so no separate host process starts; delete `HOSTE2E/scripts/` (approved); record the test names on `main` first (`playwright test --list`).
- [X] T018 [US1] Ask, then run `pnpm nx run host-e2e:e2e --skip-nx-cache`: the same test names as recorded in T017, all pass (SC-009).
- [X] T019 [US1] `GEN/src/create-web-app/schema.json`, `schema.d.ts` (OPTS `create-web-app`: `name`, `title?`, `e2e?`, `skipInstall?`).
- [X] T020 [US1] `GEN/src/create-web-app/templates/app/` per PROJ "Web app" (thin wrapper): `package.json` (`<name>-app`, `version: 0.0.1` so `publish`'s `<id>/<version>/` path equals the registry `location`, private, `UNLICENSED`, tags `scope:<name>`, `type:app`, `runtime:browser`, scripts and dependencies as listed, including `<name>-page` and `design-system` as dependencies (bundled) and React as a peer (the only shared module, `tools-build`'s `federationOptions`); dependencies follow `design-system-sample-app`: `react` and `react-dom` as peers and dev dependencies, `@types/react` and `@types/react-dom`; test helpers come from the test tools, never Vitest or Playwright directly; `build` = `build web` with `tools-build`'s federation defaults, no `build.config.ts`, R6), `src/main.tsx` (`mount` / `unmount` typed by `MicroFrontendModule`, React root, `DesignSystemRoot`, renders `<Name>Page` with the base path), `src/tests/main.unit.tsx` (mount renders the page heading, unmount empties the container), `tsconfig.json`, `tsconfig.unit.json`, `eslint.config.ts` (browser, jsx-a11y strict), `vitest.config.ts` (`dom`).
- [X] T021 [US1] `GEN/src/create-web-app/templates/page/` per PROJ "Page": no build target (FR-007a); `libs/web/pages/<name>/package.json` (`<name>-page`, private, `UNLICENSED`, `sideEffects: false`, tags `scope:<name>`, `type:page`, `runtime:browser`, dependency `design-system` (`workspace:*`), exports types from `.out-tsc` and code from `src`, scripts `lint`, `typecheck`, `typecheck-unit`, `unit`, `typecheck-functional`, `functional`), `src/index.ts`, `src/<Name>Page.tsx` (`<Name>Page({ basePath })`: heading with the title and the base path, design system), `README.md` (folder convention `src/features/<feature>/`, no layer checks inside the page but file cycles fail, a feature needed by a second app moves with every library it depends on to `libs/web/shared/<name>`, `scope:shared`; FR-022b), `src/tests/<Name>Page.unit.tsx`, `tests/functional/<name>-page.test.tsx` (renders, axe no violations), configs as listed (`eslint.config.ts` browser with jsx-a11y strict).
- [X] T022 [US1] `GEN/src/create-web-app/templates/e2e/` per PROJ "Web app e2e": `package.json` (`<name>-e2e`, tags `scope:<name>`, `type:e2e`, `runtime:node`, devDependencies `tools-build`, `tools-deploy`, `tools-lint`, `tools-test-e2e` (`e2e-deploy` and `serve-cdn` call `build`, `publish`, `release` from this install, R7), `e2e` depends on `typecheck-e2e` and `e2e-deploy`, `e2e-deploy` depends on `<name>-app:build` and `host-app:build`; the host is published to the test CDN and served by `serve-cdn`, as in T017), `e2e.deploy.json`, `fixtures/registry.json` (one entry), `playwright.config.ts` (`createE2EConfig({ cdn: {} })`), `tests/e2e/app.spec.ts` (opens `/capstone` and sees the app listed, opens `/capstone/<name>`, sees heading, `checkA11y` no violations, navigates to `/capstone` and asserts the app's heading and mount content are gone, returns and sees the heading again), `tsconfig.json`, `eslint.config.ts`.
- [X] T023 [US1] `GEN/src/create-web-app/generator.ts`: before any write or registry edit, validates (T007, T008) `apps/web/ui/<name>/app` + `<name>-app`, `libs/web/pages/<name>` + `<name>-page`, and with `e2e` also `apps/web/ui/<name>/e2e` + `<name>-e2e`, and refuses a `/capstone/<name>` path equal to or overlapping an entry in `apps/web/ui/host/app/registry/local.json`, or an `id` already in it, writes app and page files, appends the registry entry (`id: <name>`, `name: <title>`, `path: /capstone/<name>`, `location: /<name>-app/0.0.1/`, DM "Registry entry"), adds e2e files when `e2e`, install through `installCallback`; register in `GEN/generators.json`.
- [X] T024 [US1] `GEN/src/create-web-app/tests/generator.unit.ts`: paths, names, tags (app and page), registry entry, overlap refusal (and `/capstone/chatbot` allowed beside `/capstone/chat`), duplicate `id` refusal, invalid name, existing app path, existing page path, existing e2e path or `<name>-e2e` name leaves the tree unchanged, dry run leaves the tree unchanged, `<name>-app` or `<name>-page` already used by a project at another path refused, e2e on/off, `skipInstall: true` registers no install.
- [X] T025 [US1] Validate quickstart §1 in a scratch copy of the working tree (repository without `node_modules`, `dist`, `.nx`, copied into the scratchpad, `pnpm install` there): generate `demo --e2e`, run app and page targets, ask then run `demo-e2e:e2e`, check the registry entry; follow host-app's README local run and record the single command after `publish` that opens `/capstone/demo` (SC-002); delete the copy.

**Checkpoint**: a generated web app and page build, open through the host, and unmount; host-e2e runs on the
shared tooling.

---

## Phase 4: User Story 2 - Generate a library in the right family, group, and layer (Priority: P2)

**Goal**: `create-library` creates `libs/<family>/<group>/<name>` with the family's runtime and the layer's tags.

**Independent Test**: quickstart §3.

- [X] T025a [US2] Rename `runtime:isomorphic` to `runtime:agnostic` (owner, 2026-10-26; ADR 0030): `LINT/src/boundaries` runtime rows, `GEN/src/shared/tags.ts` `Runtime` type and family runtime (+ tests), and `federation-core`'s tag.
- [X] T025b [US2] `LINT/src/configs/create-config.ts` + `types.ts`: without `env`, take the globals from the project's own `runtime:*` tag (the `package.json` in the directory ESLint runs from): `browser` → `globals.browser`, `node` → `globals.node`, `agnostic` → `globals['shared-node-browser']`, and in runtime source (`src/**` minus tests) forbid with `no-restricted-globals` every Node or browser global the runtime lacks (typescript-eslint turns `no-undef` off for TypeScript, so globals alone enforce nothing; owner, 2026-10-26); workaround: `tools-test-isolated`'s `src/shared/a11y.ts` runs only in a test's DOM and is exempt in its `eslint.config.ts`; a missing or unknown runtime tag fails naming the project; `env` stays as an override for existing configs (removed under #13). No unit test in `tools-lint` (owner, 2026-10-25): T030 proves it by linting a generated `agnostic` library that references `process` (fails) and `URL` (passes).
- [X] T026 [US2] `GEN/src/create-library/schema.json`, `schema.d.ts` (OPTS `create-library`: `family`, `group`, `name`, `layer`, `skipInstall?`).
- [X] T027 [US2] `GEN/src/create-library/templates/base/` (all families) per PROJ "Library": `package.json` (`<family>-<group>-<name>`, private, `UNLICENSED`, `sideEffects: false`, exports types from `.out-tsc` and code from `src`, scripts `lint`, `typecheck`, `typecheck-unit`, `unit`), `src/index.ts`, `src/tests/index.unit.ts`, `tsconfig.json`, `tsconfig.unit.json`, `eslint.config.ts` (no `env`; globals come from the runtime tag, T025b), `vitest.config.ts`.
- [X] T028 [US2] `GEN/src/create-library/templates/web/`: React starter for `feature` and `ui` only (`src/<Name>.tsx` using the design system, dependency `design-system` (`workspace:*`), `eslint.config.ts` with jsx-a11y strict), `tests/functional/<name>.test.tsx` (renders, axe no violations), `tsconfig.functional.json`, `vitest.functional.config.ts`, scripts `typecheck-functional`, `functional`; `data-access` and `util` get no component and no functional target (FR-016).
- [X] T029 [US2] `GEN/src/create-library/generator.ts` + `tests/generator.unit.ts`: validates segments, `assertLayer` (T009), new-project checks; tags per R2; install through `installCallback`; register in `GEN/generators.json`; refuses web group `pages` and groups that match a family or layer name (DM "Family"); tests cover each family, `scope:shared` for group `shared`, family `runtime-agnostic` with group `chat` → `scope:chat` and `runtime:agnostic`, family `web` with group `shared` → `scope:shared` and `runtime:browser`, the web `pages` group and family/layer-name group refusals, `--layer page` refused (pages are not in the family table), functional target and `design-system` dependency present for web `feature`/`ui` and absent for `data-access`/`util`, each refusal (bad layer lists allowed layers), a package name used by a project at another path refused, dry run leaves the tree unchanged, `skipInstall: true` registers no install.
- [X] T030 [US2] Validate quickstart §3 in a scratch copy of the working tree (as T025); delete the copy.

**Checkpoint**: libraries generate per family and pass their targets.

---

## Phase 5: User Story 3 - Imports that break the architecture fail lint (Priority: P3)

**Goal**: the rule table in `tools-lint` enforces runtime, layer, scope, package, tooling, and project cycle rules
everywhere, and `import-x/no-cycle` rejects file-level cycles.

**Independent Test**: quickstart §4.

- [X] T030a [US3] `LINT/package.json`: `typecheck-unit` and `unit` (`node --test`, as `tools-test-common`; Vitest through `tools-test-isolated` would make a project cycle, since it depends on `tools-lint`) with `tsconfig.unit.json`, and dependency `@nx/devkit` (catalog) for the project graph (owner, 2026-10-26).
- [X] T031 [US3] `LINT/src/boundaries/rules.ts` + `tests/rules.unit.ts`: the RULES tables as data, with a separate config/test file set that adds `type:tool` to every dimension's allowed list (RULES "Files") (type rows per RULES "type", including `type:page` and `type:package`; `type:tool` → `type:tool`, `type:contracts`, `type:util`, `type:package` only; layer names from T009's table; runtime constrained for `type:app`, `type:package`, `type:tool`, and library layers through `allSourceTags`, `type:e2e` unconstrained; scope rows fixed for `scope:shared` and `scope:tooling` and generated for every other `scope:*` tag found in the workspace); tests: every tag has a row, no row names an unknown tag, no cycle between different layers (same-layer edges aside), `type:feature` does not list `type:feature`, only `type:app` and `type:e2e` list `type:page`, only `type:e2e` lists `type:app`, adding a sample layer row leaves every previously allowed pair allowed (FR-022a).
- [X] T032 [US3] `LINT/src/boundaries/constraints.ts` + `tests/constraints.unit.ts`: converts the table to `@nx/enforce-module-boundaries` options for runtime source and for configs/tests/fixtures (`type:tool` in the allowed list of the type, scope, and runtime constraints), per RULES "Files"; reads every workspace project's `nx.tags` from Nx's cached project graph (`@nx/devkit` `readCachedProjectGraph`, the graph the rule itself reads; no cached graph → no scope constraints, as the rule skips too; owner, 2026-10-26) when the config loads and emits one scope constraint per `scope:*` tag (RULES "scope"); fails lint startup naming any project without exactly one `scope:*`, one `type:*`, and one `runtime:*` tag, or with a `type:*` or `runtime:*` value the rule table doesn't define; `import-x/no-cycle` with `import-x/extensions` `.ts`/`.tsx`/`.js`/`.jsx`, `createNodeResolver` for those extensions, and `ignoreExternal: true`; ignores `dist/`, `.out-tsc/`, and `node_modules` (R3); tests: a scope added to the workspace gets a constraint with no table edit, a project with two scope tags fails startup, and so does a project tagged `type:feture`.
- [X] T033 [US3] `LINT/src/configs/create-config.ts` (+ `types.ts`): register `@nx/eslint-plugin` (through a type guard that narrows `unknown` to ESLint's `Plugin`, with a comment, R3) and `eslint-plugin-import-x`; enable `@nx/enforce-module-boundaries` by default with the two file scopes from T032 (runtime source `src/**` minus tests; configs `*.config.ts`, tests `*.unit.ts(x)` and `tests/**`; `@nx/enforce-module-boundaries` off for `fixtures/**`, samples not projects, owner 2026-10-25) and `import-x/no-cycle` on every file; no consumer config changes needed.
- [X] T034 [US3] `LINT/src/boundaries/tests/constraints.unit.ts`: one case per quickstart §4 row the table decides (runtime, layer, scope, page, package, tooling in runtime source and in configs/tests), checked against the generated `depConstraints`; the real lint behaviour of every row, including project and file cycles, is checked in T036 on the real workspace, results recorded in the phase report (owner, 2026-10-26: no mini-workspace test harness).
- [X] T035 [US3] `pnpm nx run-many -t lint --skip-nx-cache`: every project passes (SC-005), including `tools-deploy` → `federation-core` and `host-e2e` → `host-app`; a violation or file cycle found → STOP and report.
- [X] T036 [US3] Validate quickstart §4 in a scratch copy of the working tree (as T025); delete the copy.

**Checkpoint**: boundary rules and file-level cycle checks enforced workspace-wide.

---

## Phase 6: User Story 4 - Generate a platform app (Priority: P4)

**Goal**: `create-platform-app` produces a Node service with no third-party runtime dependencies, validated config,
structured logging through `libs/platform/shared/logging`, a health check, and graceful shutdown.

**Independent Test**: quickstart §5.

**Depends on**: US2 (`create-library` generates the logging library).

- [X] T037 [US4] Generate `libs/platform/shared/logging` with `pnpm nx g tools-workspace-generators:create-library logging --family platform --group shared --layer util` (package `platform-shared-logging`, `scope:shared`, `type:util`, `runtime:node`), then run its lint, typecheck, typecheck-unit, and unit unedited (the generator's own output passes) before T038 changes it.
- [X] T038 [US4] Product code on top of the generated starter: `libs/platform/shared/logging/src/` + unit tests (R9, DM "Log line"): `createLogger({ name, level, stream? })` (stream defaults to stdout; tests capture it) → `{ debug, info, warn, error, child(fields) }` with `(message, fields?)`; `withRequestContext(id, fn)` via `AsyncLocalStorage`; one JSON object per line on stdout with `time` (ISO 8601), `level`, `name`, `message`, `requestId` (inside a context), caller fields; lines below the level dropped; no vendor in the interface or dependencies; README.
- [X] T039 [US4] `GEN/src/create-platform-app/schema.json`, `schema.d.ts` (OPTS: `name`, `e2e?`, `skipInstall?`).
- [X] T040 [US4] `GEN/src/create-platform-app/templates/app/` per PROJ "Platform app" and R8: `package.json` (`platform-<name>-app`, tags `scope:<name>`, `type:app`, `runtime:node`, scripts incl. `build` = `build node`, dependency `platform-shared-logging`, no third-party runtime dependencies); `src/config.ts` (DM "Platform app configuration": `PORT` integer 1–65535 default 3000, `SHUTDOWN_TIMEOUT_MS` integer ≥ 0 default 10000, `LOG_LEVEL` `debug|info|warn|error` default `info`; all invalid values reported together; exit 1 before listening; the reader supports required settings without defaults, and a unit test with a test schema covers a missing required setting, FR-012a); `src/server.ts` (`GET /health` → 200 `{"status":"ok"}`; request ID from `x-request-id` or a new UUID, echoed, wrapped in `withRequestContext`); `src/main.ts` (SIGTERM/SIGINT → stop accepting, finish in-flight, close idle, exit 0; timeout → exit 1; DM lifecycle); `build` = `build node` bundles `platform-shared-logging` into the output (ADR 0013), so the built `main.js` runs with `node` alone; unit tests for config, health, request ID (one handled request writes a JSON line whose `requestId` equals the echoed id, through a captured log stream), shutdown that finishes an in-flight request (exit 0), and shutdown past `SHUTDOWN_TIMEOUT_MS` (exit 1); configs.
- [X] T041 [US4] `GEN/src/create-platform-app/templates/e2e/` per PROJ "Platform app e2e": `platform-<name>-e2e`, `playwright.config.ts` = `createE2EConfig({ webServer: { command: 'node <dist>/main.js', port: 4360, readyPath: '/health' } })` with `PORT=4360` (not the CDN port 4350), `e2e` depends on `platform-<name>-app:build`, one test for `/health` and the `x-request-id` echo, one spawning the built `main.js` through `node:child_process` (not the `webServer`) with `PORT=x`: exit 1 and stderr names `PORT`.
- [X] T042 [US4] `GEN/src/create-platform-app/generator.ts` + `tests/generator.unit.ts`: validates the app path and name, and with `e2e` the e2e path and name, before any write; install through `installCallback`; register in `GEN/generators.json`; tests: paths, names, tags, e2e on/off, refusals, existing e2e path leaves the tree unchanged, `platform-<name>-app` used by a project at another path refused, dry run leaves the tree unchanged, `skipInstall: true` registers no install.
- [X] T043 [US4] Validate quickstart §5 in a scratch copy of the working tree (as T025; copy the built `main.js` into an empty folder outside the workspace and start it with `node` there, proving `platform-shared-logging` is bundled; ask before the e2e run); delete the copy.

**Checkpoint**: a generated platform service starts, reports health, logs structured lines, stops cleanly.

---

## Phase 7: User Story 5 - Generate a publishable package (Priority: P5)

**Goal**: `create-package` produces a self-contained MIT package that builds into its own `dist/`, passes package
checks, and releases as a dry run that never contacts a registry.

**Independent Test**: quickstart §6.

- [X] T044 [US5] Package dependencies (R15, approved with the plan): catalog adds `@nx/js: 23.2.1`, `publint: 0.3.25`, `@arethetypeswrong/cli: 0.18.5`, `@microsoft/api-extractor: 7.59.4`; overrides add `"@microsoft/api-extractor>typescript"` and `"@arethetypeswrong/core>typescript"` (both `"npm:@typescript/typescript6@6.0.2"`) and `"@typescript/typescript6>@typescript/old": "npm:typescript@6.0.3"` under one comment (one TypeScript JS API, pinned at both levels, R11); the Phase 1 `packageExtensions` and `tools-lint` alias move from `^6.0.2` to the same `npm:@typescript/typescript6@6.0.2` pin; `BUILD/package.json` adds `publint`, `@arethetypeswrong/cli`, `@microsoft/api-extractor`; `DEPLOY/package.json` adds `@nx/js`; `pnpm install`; then confirm `nx.json` has no `plugins` entry, no target uses an Nx executor, and `pnpm why typescript` shows only `typescript@7` and `@typescript/typescript6@6.0.2` → `typescript@6.0.3`.
- [X] T045 [US5] `nx.json` (approved with the plan): `typecheck`, `typecheck-unit`, `unit`, `typecheck-functional`, `functional`, `typecheck-e2e`, `build`, `e2e` `dependsOn` add `^build` (every target that can read a package; PKGT "Consumption"); `targetDefaults["package-check"]` (`cache: true`, `dependsOn: ["build"]`, inputs `{projectRoot}/dist/**`, `{projectRoot}/api/**`, `packageJson`, `tool-build`); `targetDefaults["nx-release-publish"]` `dependsOn: ["package-check"]` (nothing publishes unless built and checked; T052 confirms the release dry run runs it first); then `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache` passes unchanged.
- [X] T046 [US5] `BUILD/src/package.ts` + unit tests: `build package` (PKGT "`build package`"): empties `{projectRoot}/dist`, Vite library mode ESM `dist/index.js` targeting the package's runtime tag (`node`: Node, `node:` built-ins external; `browser`: browser; `agnostic`: Rolldown `platform: 'neutral'`) with declared dependencies and peers external, API Extractor rollup into `dist/index.d.ts`; fails naming the file or package for an undeclared import, a workspace library or app import, a `node:` import in a `browser` or `agnostic` package, a missing `LICENSE` or `README.md`; wire `package` into the `build` CLI type switch.
- [X] T047 [US5] `BUILD/src/check-package.ts` + `bin/check-package.js` + unit tests (runners faked): publint, type resolution (`node16`, `bundler`, `node10` with the single-`.`-export exception), manifest rules (`license` is `MIT`, `LICENSE` exists, not `private`; any failure names the field), API report vs `api/<name>.api.md` (a match leaves the file untouched; a local difference rewrites it with a notice; `CI=true` difference fails) (PKGT "`check-package`"); add the bin to `BUILD/package.json`.
- [X] T048 [US5] `DEPLOY/src/release/version-actions.cjs` (CommonJS re-export of `@nx/js`'s version actions, with a comment, R12), `DEPLOY/src/publish-package.ts` + `bin/publish-package.js` + unit tests (runner faked): with `--dry-run`, `pnpm pack` into a temporary folder, print the tarball's file list and manifest, delete the tarball; never runs `pnpm publish` or reads registry credentials (tests assert the commands run); without `--dry-run` refuses with "real publishing is not enabled (#18)"; add the bin.
- [X] T049 [US5] `nx.json` `release` (R12): `projects: ["packages/*"]`, `projectsRelationship: "independent"`, `version.specifierSource: "conventional-commits"`, `version.currentVersionResolver: "git-tag"`, `version.fallbackCurrentVersionResolver: "disk"`, `version.versionActions` → `tools/deploy/src/release/version-actions.cjs`, dependent updates on, `changelog.projectChangelogs: true`, `changelog.automaticFromRef: true`, `workspaceChangelog: false`, `git.commit: false`, `git.tag: false` until #18 (R12).
- [X] T050 [US5] `GEN/src/create-package/schema.json`, `schema.d.ts`, `templates/` per PROJ "Package" and DM "Package metadata": `package.json` (`@jrb-capstone/<name>`, `version: 0.0.0`, `description`, `license: "MIT"`, `repository`, `type: "module"`, `exports`/`types` into `./dist`, `sideEffects: false`, `engines.node` (node and agnostic runtimes; browser packages state the ES2022 target in the README), `files: ["dist"]`, `publishConfig.access: "public"`, no `private`, tags `scope:shared`, `type:package`, `runtime:<runtime>`, scripts incl. `build` = `build package`, `package-check` = `check-package`, `nx-release-publish` = `publish-package --dry-run`, `nx.targets.build.outputs: ["{projectRoot}/dist"]`), `LICENSE` (MIT, repository owner, current year), `README.md`, `src/index.ts`, `src/tests/index.unit.ts`, `api/<name>.api.md` (produced once by running the extractor on the starter, byte-identical to what `check-package` writes), configs.
- [X] T051 [US5] `GEN/src/create-package/generator.ts` + `tests/generator.unit.ts`; install through `installCallback`; register in `GEN/generators.json`; tests: metadata fields, MIT and not private, runtime option and tag, refusals, `@jrb-capstone/<name>` used by a project at another path refused, dry run leaves the tree unchanged, `skipInstall: true` registers no install.
- [X] T052 [US5] Validate quickstart §6 in a scratch copy of the working tree (as T025, plus a git history with one `feat` commit touching the package): build, checks (`git status` unchanged after `package-check`), pack (a dependent package's packed manifest has `^<version>`, not `workspace:^`), install outside the workspace, `nx release --dry-run --yes` with `npm_config_registry` pointing at an unreachable local port, as the one release command (prints the version, changelog entry, and packed file list; the next patch version for a `0.0.0` package with one `feat` commit (before 1.0 Nx turns a `feat` into a patch bump, R12); `git status` and `git tag` unchanged afterwards), a library importing the package resolves `dist` after `^build`; delete the copy.

**Checkpoint**: a generated package builds, passes checks, installs outside the repo, and dry-runs a release.

---

## Phase 8: User Story 6 - The reasoning is recorded (Priority: P6)

**Goal**: ADRs, statuses, and docs describe the layout, boundaries, and package standards.

**Independent Test**: quickstart §7.

- [X] T053 [P] [US6] `docs/adrs/records/workspace-and-boundaries/0025-project-layout.md`, `0026-module-boundaries.md`, `0027-package-standards-and-license.md` per R14 (template sections; 0025 records the app → page → features model and the platform starter; 0026 records why feature libraries never import each other, that layer rules apply between projects only (not inside a page or the platform starter), generated scope constraints, the file-level cycle check, and the existing projects' tags with the reason for each (`design-system` `type:ui`, `federation-core` `type:contracts runtime:agnostic`, `ollama-lib` `type:adapters`; SC-008); 0027 records the dry run that never contacts a registry and the versioned-internal-consumption future option from R10).
- [X] T054 [US6] Status lines: 0003 `Accepted; refined by 0028 (Nx packages as libraries inside tool projects)`, 0011 `Accepted; partly superseded by 0027 (packages build into their own dist/)`, 0013 `Accepted; partly superseded by 0027 (packages are built)`, 0020 `Accepted; extended by 0025 (pages, platform apps)`, 0024 `Accepted; partly superseded by 0027 (packages are MIT)`; `docs/adrs/README.md` index rows for 0025–0027 and updated statuses.
- [X] T055 [P] [US6] `GEN/README.md` (each generator, options, layout including pages, tags) and `docs/tooling/README.md` (generators, boundary rules, file cycles, shared e2e bins, package build/check/release) (FR-030).
- [X] T056 [P] [US6] Root `README.md`: repository layout and project table for the new families, pages, `packages/`, and `libs/platform/shared/logging`; tooling table rows for the new bins.

**Checkpoint**: decisions and docs current.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T056a Rename the library family `shared` to `runtime-agnostic` (owner, 2026-10-27; no value may appear in two naming dimensions): constitution 2.1.1 Principle I (PATCH, `/speckit-constitution`), `plan.md`, `LINT/src/boundaries/layers.ts` family table, `GEN/src/shared/tags.ts` family runtime, `GEN/src/create-library/schema.json` enum and prompt, the `create-library` and `tags` unit tests, `GEN/README.md`, ADR 0025, `AGENTS.md`, root `README.md`.
- [X] T056b Move pages to `libs/web/pages/<name>` (owner, 2026-10-27; critique R14-C10): constitution 2.1.2 Principle I (PATCH, `/speckit-constitution`), `create-web-app` page path and tests, `create-library` reserved groups (web `pages`, and any family or layer name, read from `tools-lint/boundaries`) and tests, `pnpm-workspace.yaml` drops `libs/web/ui/pages/*`, generators README and schema description, ADR 0025, `AGENTS.md`, root `README.md`.
- [X] T057 Comment on #13 (owner-approved `gh` action): the existing libraries' target paths from R5 (`ollama-lib` → `libs/platform/shared/ollama`, `scope:shared`) and `ollama-lib` mixing a client and a smoke script.
- [X] T058 Generate-and-run check (FR-029, SC-001) in a fresh scratch copy of the working tree, installed first (as T025): generate a web app with e2e (and its page, whose `functional` target runs too), one library per family, a platform app with e2e, and a package, each with `--skipInstall` and timed: any generation over 1 minute fails (SC-003), times go in the phase report; then install the new projects and run every target of each (ask before the e2e runs); delete the copy.
- [X] T059 Full verification: `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache`; `pnpm nx affected -t build package-check --skip-nx-cache` (T046 changes the build CLI every app uses); ask, then `pnpm nx affected -t typecheck-e2e e2e --skip-nx-cache`.

---

## Dependencies & Execution Order

- **Setup (Phase 1)** → **Foundational (Phase 2)** → stories. In Phase 1, T002 (constitution) is committed before
  T004 installs any Nx package.
- **US1 (P1)**: after Foundational. **US2 (P2)**: after Foundational. **US3 (P3)**: after Foundational (works on
  existing projects; generated projects from US1/US2 are covered automatically once they exist).
  **US4 (P4)**: after US2 (T037 uses `create-library`). **US5 (P5)**: after Foundational. **US6**: after the
  stories it documents (US3 for 0026, US5 for 0027).
- `GEN/generators.json` is edited by T023, T029, T042, T051: run those sequentially.
- Within a story: schema → templates → generator → generator tests → validation.

### Parallel opportunities

- Phase 2: T007, T008, T009, T010 (separate files).
- US1: T013 alongside T019–T022 (different projects); T014–T016 sequential (shared `E2E/package.json`).
- US6: T053, T055, T056.
- Stories US1, US2, US3, US5 can proceed in parallel after Phase 2 if staffed; one phase per commit regardless.

## Implementation Strategy

- **MVP**: Phases 1–5 (setup, foundation, web app with its page, library generator, boundary rules): what the chat
  app (#10) needs to start. Platform apps and packages follow.
- **Incremental**: one phase per commit in priority order; each phase ends with its checkpoint and the §5
  verification.
