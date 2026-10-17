# Implementation Plan: Finish tools-test-e2e

**Branch**: `004-finish-tools-test-e2e` | **Date**: 2026-10-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-finish-tools-test-e2e/spec.md`

## Summary

Turn the `tools/test/e2e` skeleton into the workspace's end-to-end tool on Playwright Test 1.64.1:
a `playwright` bin, `test` / extended `expect` exports, a `createE2EConfig` factory (Chromium by
default, opt-in browsers, app server lifecycle via `webServer`, trace on failure, one CI retry), a
`serve-static` bin for static apps, and `checkA11y(page)` on `@axe-core/playwright` with `axe-core`
forced to the catalog version. Shared accessibility and browser-check code moves into a new
`tools/test/common` project used by both `tools-test-isolated` and `tools-test-e2e`. Test outputs for e2e and the isolated tool's unit/functional
levels go to `dist/reports/{projectRoot}/{target}/` with JUnit (and HTML for e2e) on CI. A fixture
app inside the tool proves the run. Spike: all scenarios passed with no consumer test-stack deps and no
hoisting. See [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, ESM, Node ≥ 22.18

**Primary Dependencies**: `tools-test-e2e`: `@playwright/test`, `@axe-core/playwright`,
`axe-core`, `tools-test-common`. `tools-test-common` (new): `axe-core`, `playwright`.
`tools-test-isolated`: adds `tools-test-common`. **Approval required** (review items in research).

**Storage**: N/A

**Testing**: Tool unit tests via `tools-test-isolated`; fixture e2e run via the tool's own bin

**Target Platform**: Headless Chromium 1248 (already installed); Firefox/WebKit opt-in

**Project Type**: Workspace tooling packages (e2e tool + new common tool)

**Performance Goals**: Fixture run < 30 s

**Constraints**: pnpm isolated linker; no hoisting needed (Playwright Test runs in Node and resolves
from the tool); root manifest unchanged; generator unchanged

**Scale/Scope**: 1 tool finished, 1 tool created via generator, `tools-test-isolated` updated
(shared imports, CI reporters, report dirs), workspace catalog/overrides, `nx.json`, AGENTS.md,
constitution

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design | Notes |
|---|---|---|---|
| I. Monorepo Discipline | PASS | PASS | Fixture inside the tool, outside globs; `tools-test-common` created by generator |
| II. Tooling Through Tool Projects | PASS | PASS after v1.4.0 amendment | Consumers declare only `tools-test-e2e`; tool list gains `tools/test/common` |
| III. Test-Backed Changes | PASS | PASS | Tool unit tests + fixture e2e |
| IV. Strict, Minimal TypeScript | PASS | PASS | Relative self-imports; `playwright.config.ts` default export (tool-required) |
| V. Accessible UI | PASS | PASS | Page-level axe checks, shared verdict format |
| Tech & dependency constraints | PASS | PASS | Deps, catalog, override, `nx.json` listed for approval; no `.gitignore` change (`dist/` ignored) |

## Project Structure

### Documentation (this feature)

```text
specs/004-finish-tools-test-e2e/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── e2e-config.md
│   └── a11y.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
tools/test/common/                      # NEW via create-tooling-project (name: test/common)
├── package.json                        # exports ./a11y, ./browser; deps axe-core, playwright (catalog)
└── src/
    ├── a11y.ts                         # toHaveNoViolations, formatViolations
    ├── browser.ts                      # assertBrowserInstalled(browser), BROWSER_MISSING(browser)
    ├── reports.ts                      # findWorkspaceRoot, reportDir(target), isCI
    └── *.unit.ts

tools/test/isolated/                    # uses tools-test-common for matcher + browser check + reportDir;
                                        # CI junit reporters (unit, functional); functional screenshots dir;
                                        # install-browsers script moves to tools-test-common

tools/test/e2e/
├── package.json                        # bins playwright, serve-static; exports ., ./config, ./tsconfig.e2e.json
├── bin/playwright.js                   # forwards to @playwright/test cli.js
├── bin/serve-static.js                 # tiny static server: serve-static <dir> <port>
├── presets/tsconfig.e2e.json           # types: ["node"] (no test globals)
├── src/index.ts                        # test, expect (with toHaveNoViolations), checkA11y
├── src/config.ts                       # createE2EConfig
├── src/*.unit.ts
├── fixtures/app/
│   ├── public/{index.html,bad.html}
│   ├── tests/e2e/{app,a11y}.spec.ts
│   └── playwright.config.ts            # relative import of ../../src/config.ts
└── tsconfig.e2e.json

pnpm-workspace.yaml                     # catalog: playwright, @playwright/test, @axe-core/playwright;
                                        # overrides: axe-core → catalog:
nx.json                                 # tool-common input; tool-e2e input; e2e cache false; e2e inputs
AGENTS.md, constitution                 # tools/test/{common,isolated,e2e}; output convention; v1.4.0
```

**Structure Decision**: Shared, framework-agnostic test helpers live in `tools-test-common`; the
two runner tools stay separate by execution model.

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| New `tools-test-common` project | Two tools share the matcher, formatter, and browser check | Importing from `tools-test-isolated` would make every app's `e2e` cache hash all of isolated's source via `^production` (spec 003 R9) |
| `e2e` not cached | Results depend on a live app server and browser state | A cached pass against a server that changed outside Nx inputs is misleading |
