# Implementation Plan: Tooling Project Generator

**Branch**: `001-tooling-project-generator` | **Date**: 2026-10-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-tooling-project-generator/spec.md`

## Summary

Complete the `create-tooling-project` Nx generator in `tools/workspace/generators` so it emits tool
projects that match the workspace's `nx.json` target defaults (`lint`, `typecheck`,
`typecheck-unit`, `unit`), emit declarations to `{projectRoot}/.out-tsc`, carry the `type:tool` tag,
and follow constitution conventions. All generated files — including `package.json` — come from
template files; the generator only computes template values (package name, dependency list,
`offsetFromRoot`) and validates input. The completed generator is then used to scaffold
`tools/build`, `tools/test/unit`, `tools/test/functional`, and `tools/test/e2e`. See
[research.md](./research.md) for decisions.

## Technical Context

**Language/Version**: TypeScript (workspace catalog `7.x`), ESM, Node ≥ 22.18 (native type stripping,
`import.meta.dirname`)

**Primary Dependencies**: `@nx/devkit` 23.2.1 (`generateFiles`, `offsetFromRoot`, `joinPathFragments`,
`Tree`); `tools-lint` (existing); `tools-test-unit` (scaffolded by this feature, finished later)

**Storage**: N/A (writes files to the Nx virtual tree)

**Testing**: Generator unit tests (`*.unit.ts`) against an in-memory tree from `@nx/devkit/testing`,
executed via `tools-test-unit` once that tool is finished; meanwhile verified by typecheck and
[quickstart.md](./quickstart.md)

**Target Platform**: Developer machines / CI running `pnpm nx`

**Project Type**: Nx local generator plugin (developer tooling)

**Performance Goals**: Generation < 1 minute excluding install (SC-003)

**Constraints**: No new dependencies; no Nx plugins; no root deps; no changes to `nx.json`,
`pnpm-workspace.yaml`, or root tsconfigs

**Scale/Scope**: 1 generator; 4 scaffolded tool projects; ~8 template files

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design | Notes |
|---|---|---|---|
| I. Monorepo Discipline | PASS | PASS | Generated paths limited to existing `tools/*` workspace globs (FR-012); no deep imports; no plugins |
| II. Tooling Through Tool Projects | PASS | PASS | Generated configs call `tools-lint` / `tools-test-unit` interfaces; generator adds no direct eslint/vitest deps |
| III. Test-Backed Changes | PASS w/ deviation | PASS w/ deviation | Tests written now, executable only after `tools-test-unit` is finished — see Complexity Tracking |
| IV. Strict, Minimal TypeScript | PASS w/ possible deviation | PASS w/ possible deviation | Named-export factory pending spike; config files keep tool-required default exports — see Complexity Tracking |
| V. Accessible UI & Bounded AI | N/A | N/A | No UI or AI surface |
| Tech & dependency constraints | PASS | PASS | No dependency additions beyond `workspace:*` links in generated manifests |
| Workflow & quality gates | PASS | PASS | `pnpm nx affected -t lint typecheck` gates each step; `unit` gated by SC-005 |

## Project Structure

### Documentation (this feature)

```text
specs/001-tooling-project-generator/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── generator-options.md
│   └── generated-project.md
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

```text
tools/workspace/generators/
├── package.json                 # + lint / typecheck / typecheck-unit / unit scripts, type:tool tag
├── generators.json              # factory → generator.ts#createToolingProjectGenerator
├── eslint.config.ts             # new
├── vitest.config.ts             # new
├── tsconfig.json
├── tsconfig.unit.json           # new
└── src/
    └── create-tooling-project/
        ├── generator.ts                 # named export; validation + template values
        ├── generator.unit.ts            # new
        ├── schema.json                  # corrected descriptions
        ├── schema.d.ts                  # new: options type
        └── files/
            ├── package.json.template    # new (replaces writeJson)
            ├── tsconfig.json.template   # filled
            ├── tsconfig.unit.json.template  # renamed from tsconfig.spec.json.template
            ├── eslint.config.ts.template
            ├── vitest.config.ts.template
            └── src/index.ts.template    # moved under src/, named export

tools/build/             # scaffolded by the generator
tools/test/unit/         # scaffolded by the generator
tools/test/functional/   # scaffolded by the generator
tools/test/e2e/          # scaffolded by the generator
```

**Structure Decision**: One feature folder per generator under
`tools/workspace/generators/src/`, as the spec requires. The generators project is itself a tool
project and adopts the same layout it generates.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Generator unit tests not executable until `tools-test-unit` is finished (Principle III) | `tools-test-unit` is scaffolded here but finished in its own spec (user decision Q3 / Option A) | Pulling a minimal `tools-test-unit` in widens scope; adding vitest directly violates Principle II |
| *Conditional*: default-export generator factory (Principle IV) | Only if the `#exportName` factory spike fails on Nx 23.2.1 | No documented alternative for selecting a non-default export |
| Default exports in `eslint.config.ts` / `vitest.config.ts` (Principle IV) | ESLint and Vitest load config via default export | No named-export config loading supported by those tools |
