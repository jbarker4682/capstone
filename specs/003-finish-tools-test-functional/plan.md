# Implementation Plan: Isolated test tooling (unit + functional)

**Branch**: `003-finish-tools-test-functional` | **Date**: 2026-10-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-finish-tools-test-functional/spec.md`

## Summary

Consolidate unit and functional testing into one runner-based tool, `tools-test-isolated`
(`tools/test/isolated`), moved from `tools/test/unit` with history preserved; remove the
`tools/test/functional` skeleton. The tool exposes `./unit` and `./functional` config factories,
per-level typing presets, one `vitest` binary, and one accessibility layer built directly on
axe-core (replacing vi-axe, which cannot load in a browser). Functional tests run in headless
Chromium via Vitest browser mode + Playwright, with React support. Workspace version policy
(catalog, overrides, hoisting `vitest` / `@vitest/*`) and split Nx inputs keep one copy of each
package and precise caching. See [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, ESM, Node ≥ 22.18

**Primary Dependencies** (`tools-test-isolated`, all approved 2026-10-14): `vitest`, `jsdom`,
`axe-core`, `@vitest/browser-playwright`, `playwright`, `vite`, `@vitejs/plugin-react`,
`vitest-browser-react`, `react`, `react-dom`, `@types/react`, `@types/react-dom`. **Removed**:
`vi-axe` (decision R4 — review item).

**Storage**: N/A

**Testing**: Tool unit tests (Node + jsdom) and fixture functional tests (headless Chromium), both
through the tool's own bin and configs

**Target Platform**: Dev machines / CI; Chromium (Playwright v1248) installed per machine

**Project Type**: Workspace tooling package

**Performance Goals**: Fixture functional run < 60 s; cache hits on unchanged inputs

**Constraints**: pnpm isolated linker; only `vitest`, `@vitest/*` hoisted; root manifest unchanged

**Scale/Scope**: 1 tool (moved + extended), 1 project removed, 3 external consumers
(`tools-build`, `tools-test-e2e`, `tools-workspace-generators`), generator, `nx.json`,
`pnpm-workspace.yaml`, AGENTS.md, constitution

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design | Notes |
|---|---|---|---|
| I. Monorepo Discipline | PASS | PASS | Fixture inside the tool, outside workspace globs, relative imports |
| II. Tooling Through Tool Projects | PASS (v1.2.0 exception) | PASS after amendment to v1.3.0 | Tool list text changes to `tools/test/{isolated,e2e}` (FR-013) |
| III. Test-Backed Changes | PASS | PASS | Unit parity check (SC-001) + fixture run |
| IV. Strict, Minimal TypeScript | PASS | PASS | Relative self-imports; tool-required default exports only in config files |
| V. Accessible UI | PASS | PASS | One a11y layer for both levels |
| Tech & dependency constraints | PASS | PASS | All dep/workspace/nx changes approved; project move/delete approved (D2) |

## Project Structure

### Documentation (this feature)

```text
specs/003-finish-tools-test-functional/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── unit-config.md
│   ├── functional-config.md
│   └── a11y.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
tools/test/isolated/                     # git mv from tools/test/unit
├── package.json                         # name tools-test-isolated; bin vitest; exports (contracts)
├── bin/vitest.js                        # unchanged forwarder
├── presets/
│   ├── tsconfig.unit.json               # types: node, tools-test-isolated/globals/unit
│   └── tsconfig.functional.json         # types: tools-test-isolated/globals/functional
├── types/
│   ├── shared.d.ts                      # vitest/globals + toHaveNoViolations augmentation
│   ├── unit.d.ts                        # references shared
│   └── functional.d.ts                  # references shared + browser-mode types
├── src/
│   ├── shared/a11y.ts                   # axe, configureAxe, toHaveNoViolations, DOM_REQUIRED
│   ├── shared/setup.ts                  # expect.extend({ toHaveNoViolations })
│   ├── unit/config.ts                   # createUnitTestConfig (from spec 002)
│   ├── functional/config.ts             # createFunctionalTestConfig + browser check
│   ├── react.ts                         # render (browser only)
│   ├── index.ts                         # axe, configureAxe
│   └── **/*.unit.ts                     # moved + new tool tests
├── fixtures/sample/                     # React components + tests/functional/*.test.tsx
├── tsconfig.json / tsconfig.unit.json / tsconfig.functional.json
├── vitest.config.ts                     # unit (relative import)
└── vitest.functional.config.ts          # functional, root fixtures/sample (relative import)

tools/test/functional/                   # deleted
pnpm-workspace.yaml                      # catalog, overrides (React family), publicHoistPattern
nx.json                                  # tool-isolated-shared / tool-unit / tool-functional inputs
tools/{build,test/e2e,workspace/generators}/  # devDep, vitest.config.ts import, tsconfig.unit.json preset
tools/workspace/generators/…             # TOOL_DEPS, templates, tests
AGENTS.md, .specify/memory/constitution.md   # tools/test/{isolated,e2e}; v1.3.0
```

**Structure Decision**: One tool organized by runner; levels are subfolders with shared code in
`src/shared`; e2e remains a separate tool.

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| Workspace hoisting of `vitest`, `@vitest/*` | Browser bundles resolve the runner from the consumer root | All non-hoisting variants failed in the spike |
| Tool has its own `functional` targets | Fixture is the end-to-end proof | No UI lib exists yet |
| Replace vi-axe with own axe-core layer | vi-axe cannot load in a browser; one implementation for both levels | Keeping both doubles the a11y code and engine versions |
