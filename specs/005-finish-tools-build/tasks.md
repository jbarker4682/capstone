---

description: "Task list for finishing tools-build (web micro-frontends + Node apps)"
---

# Tasks: Finish tools-build

**Input**: Design documents from `/specs/005-finish-tools-build/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Requested (FR-013, SC-006).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US4)
- `BLD` = `tools/build`; `FIX` = `BLD/fixtures`; `TST` = `FIX/tests/e2e`

## Rules for every task

- AGENTS.md §0.2: any failing `pnpm nx` / `pnpm install` → STOP and report. Deliberate-failure
  checks (T024, T026) and specs that assert failures are not stops.
- Constitution IV: relative self-imports inside `BLD` (fixtures → `../../src/…`, `../../bin/…`);
  named exports only (`build.config.ts` exports `config`).
- Constitution II (1.5.0): nothing from `BLD/src` may end up in build output; `defineBuildConfig`
  is used only in `build.config.ts`.
- Exact messages: copy from `contracts/build-cli.md` verbatim.
- **Decision (user, 2026-10-17, option A)**: SC-004 (cache hit) is verified by configuration only
  (`nx show`); the real cache-hit run happens with the first app project and is reported as
  "Not done" in T030.
- Approved (plan R10, R11): catalog entries, `tools-test-isolated` `vite` → `catalog:`,
  `tools-build` dependencies, `nx.json` changes.

---

## Phase 1: Setup

- [X] T001 `pnpm-workspace.yaml` catalog: add `vite: 8.3.4`, `zod: 4.6.5`, `'@modelcontextprotocol/sdk': 1.32.1`; `tools/test/isolated/package.json`: `"vite": "8.3.4"` → `"vite": "catalog:"`.
- [X] T002 `BLD/package.json`: `"bin": { "build": "./bin/build.js" }`; exports `.` → `./src/index.ts` (types `./.out-tsc/index.d.ts`); `dependencies`: `vite: catalog:`; `devDependencies` add `react`, `react-dom`, `zod`, `@modelcontextprotocol/sdk` (all `catalog:`), `"sample-lib": "link:./fixtures/sample-lib"`, `"tools-test-e2e": "workspace:*"`; scripts `"typecheck-e2e": "tsc -p tsconfig.e2e.json --pretty false"`, `"e2e": "playwright test --config fixtures/playwright.config.ts"`. Create `FIX/sample-lib/{package.json,src/index.ts}` first (name `sample-lib`, `exports: { ".": "./src/index.ts" }`, `dependencies: { "zod": "catalog:" }`; `greet()` validating with zod). Run `pnpm install`; verify `ls node_modules/.pnpm | grep -cE '^vite@'` → 1 and `grep -cE '^rolldown@'` → 1.
- [X] T003 `nx.json`: `targetDefaults.build.outputs` → `["{workspaceRoot}/dist/{projectRoot}"]`; named input `tool-build` → `["{workspaceRoot}/tools/build/package.json", "{workspaceRoot}/tools/build/bin/**", "{workspaceRoot}/tools/build/src/**"]`.
- [X] T004 Verify `pnpm nx show projects` lists no fixture projects and `pnpm nx show project tools-build --json` has `e2e`, `typecheck-e2e`, no `build`.

---

## Phase 2: Foundational

- [X] T005 [P] `BLD/src/paths.ts`: `findWorkspaceRoot(from)` (directory containing `nx.json`), `outputDir(cwd)` = `<root>/dist/<relative(root, cwd)>`; `BLD/src/paths.unit.ts`.
- [X] T006 [P] `BLD/src/config.ts` + `BLD/src/index.ts`: `BuildConfig` (`entry?`, `chunks?`, `assetInlineLimit?`), `defineBuildConfig` (identity), `resolveConfig(type, cwd)` loading optional `build.config.ts` (named `config`) and applying defaults: entry `src/main.tsx` (web) / `src/main.ts` (node), `assetInlineLimit` `8192`. Validation (data-model, verbatim): entry "file MUST exist"; chunk names "`[a-z0-9-]+`, unique"; "Unknown fields or `chunks`/`assetInlineLimit` on a `node` build → config error naming the field". `BLD/src/config.unit.ts`.
- [X] T007 [P] `BLD/src/plugins/deps.ts`: `classifyImport()` per data-model table (skip importers inside `node_modules`; owner = nearest `package.json`; built-in → node external / web error; undeclared → error; `workspace:`/`link:` → bundle; else web bundle / node external + record exact installed version); Vite plugin wrapper (`enforce: 'pre'`, `resolveId`). `BLD/src/plugins/deps.unit.ts`.
- [X] T008 [P] `BLD/src/plugins/no-css.ts` (extensions `css|scss|sass|less|styl|stylus|pcss|postcss`, incl. query suffixes) and `BLD/src/plugins/assets.ts` (size guard in `load` for non-JS/TS/JSON files; `generateBundle` rejects any non-`.js` output); messages verbatim from contracts. Unit tests for message builders.
- [X] T009 `BLD/src/cli.ts` + `BLD/bin/build.js` (`import '../src/cli.ts'`): parse `build <web|node>` (else `usage: build <web|node>`, exit 1); delete output dir (`rmSync`, `recursive`, `force`); dispatch to `web.ts`/`node.ts`; print errors as one message and exit 1.
- [X] T010 `FIX/playwright.config.ts` (`createE2EConfig` imported from `tools-test-e2e/config`, `webServer` = `node shell/serve.ts`, port 4330; `globalSetup` `./global-setup.ts` runs `node ../bin/build.js <type>` in `FIX/web`, `FIX/service`, `FIX/platform`); `BLD/tsconfig.e2e.json` (extends `../../tsconfig.base.spec.json` + `tools-test-e2e/tsconfig.e2e.json`, `lib` incl. `dom`, `jsx: react-jsx`, include `fixtures/**/*.{ts,tsx}`). Run lint, typecheck, typecheck-unit, unit for `tools-build`.

---

## Phase 3: User Story 1 - Web micro-frontend, JavaScript only (Priority: P1) 🎯 MVP

**Independent test**: build `FIX/web`; output only `.js`; shell mounts, lazy chunk loads on use, unmount leaves nothing.

- [X] T011 [US1] `BLD/src/web.ts`: Vite options — `configFile: false`, `publicDir: false`, `define process.env.NODE_ENV "production"`, `lib { entry, formats: ['es'], fileName: () => 'main.js' }`, `rolldownOptions { preserveEntrySignatures: 'allow-extension', output { minify: true, chunkFileNames: 'chunks/[name]-[hash].js', codeSplitting: { includeDependenciesRecursively: false, groups } } }`, plugins no-css, deps(web), assets(limit). Unit test for option building (groups → tests by folder).
- [X] T012 [P] [US1] `FIX/web/{package.json,build.config.ts,src/main.tsx,src/styles.ts,src/catalog/Card.tsx}`: deps `react`, `react-dom`, `sample-lib: workspace:*`; `chunks: { catalog: ['src/catalog'] }`; `mount`/`unmount` per `contracts/micro-frontend.md`; style helper adds `<style data-mfe>` on render, ref-counted per container, removed on last unmount; token var `--ds-color-primary`.
- [X] T013 [P] [US1] `FIX/shell/{index.html,serve.ts}`: shell at `/capstone` with containers `#a`, `#b`; serves `dist/tools/build/fixtures/web/` at `/mfe/web/` and `/mfe/web2/`; 404 otherwise.
- [X] T014 [US1] `TST/web.spec.ts`: output folder files all end in `.js` and include `chunks/catalog-*.js`; mount with props renders `Hello, <name>` from `sample-lib`; catalog chunk not requested before click, requested after; unmount → container empty, 0 `style[data-mfe]`; remount + lazy restores styles; two instances (`/mfe/web/`, `/mfe/web2/`) — unmount A keeps B styled; `unmount` on never-mounted container does not throw.
- [X] T015 [US1] Run `pnpm nx run tools-build:e2e`; confirm port 4330 freed.

---

## Phase 4: User Story 2 - Node web service (Priority: P2)

**Independent test**: build `FIX/service`, deploy a copy, REST + MCP answer.

- [ ] T016 [US2] `BLD/src/node.ts` (SSR build: `build.ssr = entry`, `ssr.noExternal: true`, `target: 'node22'`, separate source maps, no minify, `entryFileNames: 'main.js'`) + `BLD/src/manifest.ts` (`{ name, version, private: true, type: "module", main: "main.js", dependencies }`, sorted, exact versions; version conflict → `'<pkg>' resolves to <v1> for <owner1> and <v2> for <owner2>; align the versions`). `BLD/src/manifest.unit.ts`.
- [ ] T017 [P] [US2] `FIX/service/{package.json,src/main.ts}`: `node:http`; `GET /api/greeting?name=<n>` → `200 {"message":"Hello, <n>"}`; `POST /mcp` stateless Streamable HTTP with tool `greet`; `PORT` env.
- [ ] T018 [US2] `TST/service.spec.ts`: manifest has exactly `@modelcontextprotocol/sdk`, `zod` with exact versions, no `workspace:`; copy output to `<testInfo.outputDir>/deploy`, `pnpm install --prod --offline --ignore-workspace`, spawn `node main.js` with a free `PORT`; REST check via `request`; MCP SDK client lists `greet` and calls it; process killed in `finally`.
- [ ] T019 [US2] Run `pnpm nx run tools-build:e2e`.

---

## Phase 5: User Story 3 - Node platform process (Priority: P3)

**Independent test**: build `FIX/platform`, deploy a copy, exit codes.

- [ ] T020 [P] [US3] `FIX/platform/{package.json,src/main.ts}`: `ModelClient` interface + stub (`STUB_FAIL` env → throws `stub model unavailable`); prints `stubbed: Hello, platform`; `process.exitCode = 1` on error.
- [ ] T021 [US3] `TST/platform.spec.ts`: deploy as T018; exit 0 + stdout; with `STUB_FAIL=1` exit 1 + stderr message.
- [ ] T022 [US3] Run `pnpm nx run tools-build:e2e`.

---

## Phase 6: User Story 4 - Failures, clean output (Priority: P4)

- [ ] T023 [US4] `TST/failures.spec.ts`: copy a sample (with its `package.json`) to `FIX/.tmp/<case>/` — inside `BLD` so packages resolve from the tool's `node_modules` — and remove `FIX/.tmp/` in `afterAll`; inject each fault, run the bin, assert exit 1, message (contract), and no output folder: `.css` import, 20 KB asset, unresolved `./missing.ts`, undeclared `zod` (web) and `react` (node), `node:fs` in web, `build` with no type.
- [ ] T024 [US4] Clean rebuild + strip-only (deliberate checks): build `FIX/web`, add a temporary extra lazy file, build, remove it, build — no stale chunk; add `const x: number = 'strip-only'` to a temp copy → bin exits 0; output contains no `*.spec.*`/`*.unit.*` names. Revert.
- [ ] T025 [US4] Small asset (500 B) imported in a temp copy → inlined (`data:` in `main.js`), no extra file.
- [ ] T026 [US4] Config-only SC-004 check: `pnpm nx show project tools-build --json` unaffected; document `build` target defaults (`cache: true`, `dependsOn: ["typecheck"]`, `outputs` `dist/{projectRoot}`) via `jq` on `nx.json`.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T027 [P] `BLD/README.md`: usage (`build <web|node>`, `build.config.ts`), micro-frontend contract (copy of `contracts/micro-frontend.md` rules), Node deploy steps (`contracts/node-app.md`).
- [ ] T028 Update `specs/005-finish-tools-build/quickstart.md` and research (R12+) with anything changed during implementation.
- [ ] T029 Run `pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e`; quickstart §5–§6.
- [ ] T030 Final report per AGENTS.md §9 (SC-004 cache hit "Not done" per decision A).

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → US1 → US2 → US3 → US4 → Polish. US2/US3 depend only on Phase 2 + T016 (US3 reuses `node.ts`); US4 uses all samples.
- Same-file sequencing: `BLD/package.json` (T002); `nx.json` (T003); `FIX/playwright.config.ts` (T010).

### Parallel Opportunities

- T005–T008 (separate files).
- T012 with T013; T017 with T016; T020 with T016.

## Implementation Strategy

MVP = Phases 1–3 (web micro-frontend). Stop for review after each phase.
