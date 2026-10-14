# Implementation Plan: Finish tools-test-unit

**Branch**: `002-finish-tools-test-unit` | **Date**: 2026-10-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-finish-tools-test-unit/spec.md`

## Summary

Turn the `tools/test/unit` skeleton into the workspace's unit-test tool. It wraps Vitest 5 behind a
`vitest` bin forwarder (the `tools-lint` pattern), provides a `createUnitTestConfig` factory at
`tools-test-unit/config` (globals, Node by default, `dom` → jsdom, overrides), and makes
accessibility checks available through a DOM-guarded `axe` export plus a global
`toHaveNoViolations` matcher (vi-axe). Global typing is routed through `tools-test-unit/globals`
and shipped as a tsconfig preset that each project's `tsconfig.unit.json` extends next to
`tsconfig.base.spec.json` (research R1, Option A — confirmed by spike). The spec 001 generator
template and the 5 existing consumers are updated to match. See [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2 (catalog `7.x`), ESM, Node ≥ 22.18

**Primary Dependencies** (new, in `tools-test-unit` only): `vitest@^5`, `vi-axe@^1.2.0`,
`jsdom@^30` — approved 2026-10-14

**Storage**: N/A

**Testing**: Vitest 5 via the tool's own bin and config; `tools-test-unit` tests itself

**Target Platform**: Developer machines / CI via `pnpm nx`

**Project Type**: Workspace tooling package (bin + config factory + typings + runtime helper)

**Performance Goals**: Cache hits on unchanged inputs (SC-006); no other targets

**Constraints**: pnpm isolated linker — consumers cannot resolve `vitest`, `vi-axe`, or `jsdom`
directly (verified); no consumer may depend on them (FR-012)

**Scale/Scope**: 1 tool project; 5 consumers (`tools-build`, `tools-test-unit`,
`tools-test-functional`, `tools-test-e2e`, `tools-workspace-generators`); 1 generator template

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design | Notes |
|---|---|---|---|
| I. Monorepo Discipline | PASS | PASS | Consumers use package exports only; no deep imports |
| II. Tooling Through Tool Projects | PASS | PASS | Bin forwarder, config factory, typings preset, and `axe` all served by `tools-test-unit`; consumers never reference vitest / vi-axe / jsdom |
| III. Test-Backed Changes | PASS | PASS | FR-013 tool tests; spec 001 generator tests become runnable |
| IV. Strict, Minimal TypeScript | PASS | PASS | Named exports; `vitest.config.ts` default exports per spec 001 R7 |
| V. Accessible UI & Bounded AI | PASS | PASS | Adds unit-level a11y assertions |
| Tech & dependency constraints | PASS | PASS | 3 deps approved; optional `nx.json` input change listed separately (needs approval) |

## Project Structure

### Documentation (this feature)

```text
specs/002-finish-tools-test-unit/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── config-factory.md
│   └── test-globals.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
tools/test/unit/
├── package.json            # bin, exports (., ./config, ./globals, ./tsconfig.unit.json), deps
├── bin/vitest.js           # forwards to vitest's CLI (tools-lint pattern)
├── presets/tsconfig.unit.json   # { compilerOptions.types: ["node", "tools-test-unit/globals"] }
├── types/globals.d.ts      # references vitest/globals + vi-axe/extend-expect
├── src/
│   ├── index.ts            # axe, configureAxe (DOM-guarded)
│   ├── config.ts           # createUnitTestConfig
│   ├── a11y.ts             # guard + wrappers
│   ├── config.unit.ts      # FR-013
│   └── a11y.unit.ts        # FR-013
├── tsconfig.unit.json      # extends base.spec + ./presets/tsconfig.unit.json (relative: self)
└── vitest.config.ts        # imports ./src/config.ts (relative: self)

tools/workspace/generators/src/create-tooling-project/files/tsconfig.unit.json.template  # extends array
tools/{build,test/functional,test/e2e,workspace/generators}/tsconfig.unit.json            # extends array
tools/workspace/generators/src/create-tooling-project/generator.unit.ts                  # drop vitest import; assert new extends
```

**Structure Decision**: Single tool project; consumer changes limited to one `extends` line each
and one import removal.

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| Array `extends` in every `tsconfig.unit.json` | Keeps global typing owned by the tool (Option A) | Root `tsconfig.base.unit.json` (Option B) works too but places a workspace-package reference in root config; user chose A |
| Proposed `nx.json` change (approval required at task time) | `typecheck-unit` inputs don't include `tool-unit`, and `tool-unit` doesn't match `presets/*.json`; preset changes would not bust the cache (SC-006) | Leaving it risks stale cached `typecheck-unit` results |
