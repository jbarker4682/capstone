# Research: Tooling Project Generator

## R1. Generator factory export

- **Decision**: Register the factory as
  `./src/create-tooling-project/generator.ts#createToolingProjectGenerator` and export the function by
  name. The first implementation task is a spike: rename the export, update `generators.json`, run
  `pnpm nx g tools-workspace-generators:create-tooling-project spike --dry-run`. If the spike fails,
  revert to a default export and keep the Complexity Tracking entry.
- **Rationale**: Constitution Principle IV prefers named exports. Nx docs (queried via Nx MCP) list
  the `GeneratorsJson` properties but do not document the `factory` string format; every doc example
  uses a default export. The `#` form is recalled from Nx's loader, not verified, hence the spike.
- **Alternatives considered**: Default export (current) — works, conflicts with Principle IV;
  reading installed Nx source to confirm — blocked by AGENTS.md §7 without an explicit exception.
- **Spike result (T001, 2026-10-14)**: confirmed on Nx 23.2.1 — `pnpm nx g
  tools-workspace-generators:create-tooling-project spike --dry-run` loaded
  `generator.ts#createToolingProjectGenerator` and listed files (exit 0).

## R2. `package.json` from a template file

- **Decision**: Replace `writeJson` with `files/package.json.template`. The generator computes
  `packageName`, the dependency list (filtered to exclude the project itself), and an optional
  `description`, and passes them to the template.
- **Rationale**: User decision. Keeps every generated file visible in `files/`, so later app / lib /
  package generators can be compared side by side.
- **Alternatives considered**: `writeJson` in code — guarantees valid JSON but hides the manifest
  shape. Mitigation for the template approach: a unit test parses the generated manifest.

## R3. Relative paths for nested projects

- **Decision**: Pass `offsetFromRoot(projectRoot)` into templates and use it for tsconfig `extends`.
- **Rationale**: `tools/lint` needs `../../`; `tools/test/unit` needs `../../../`. Hard-coded paths
  break nested projects.
- **Alternatives considered**: Hard-coded `../../` — wrong for nested names.

## R4. tsconfig templates

- **Decision**:
  - `tsconfig.json` extends `<offset>tsconfig.base.typecheck.json`; `rootDir: src`,
    `outDir: .out-tsc`, `tsBuildInfoFile: .out-tsc/tsconfig.tsbuildinfo`; includes `src/**/*.ts(x)`,
    excludes `src/**/*.unit.ts(x)`.
  - `tsconfig.unit.json` extends `<offset>tsconfig.base.spec.json`;
    `tsBuildInfoFile: .out-tsc/tsconfig.unit.tsbuildinfo`; includes `src/**/*.ts(x)` and
    `tests/unit/**/*.ts(x)`.
- **Rationale**: Matches `nx.json` `typecheck` / `typecheck-unit` inputs and outputs and the
  existing `libs/ollama` / `tools/lint` configs. Excluding unit files from `tsconfig.json` keeps test
  code out of emitted declarations (matches the `production` named input).
- **Alternatives considered**: Single tsconfig with project references — more moving parts, and
  `nx.json` already models the split.

## R5. Workspace glob check (FR-012)

- **Decision**: Read `pnpm-workspace.yaml` from the tree, collect list items under `packages:`, and
  match the project root segment-by-segment, with `*` matching exactly one segment.
- **Rationale**: Satisfies FR-012 with no new dependency. Current globs use only single-segment `*`.
- **Alternatives considered**: A YAML parser or glob library — adds dependencies (Ask-first);
  skipping the check — risks unregistered projects.

## R6. Generators project conforms to its own output

- **Decision**: Give `tools/workspace/generators` the same four scripts, `type:tool` tag, typed
  exports, `eslint.config.ts`, `vitest.config.ts`, and `tsconfig.unit.json` that the generator
  produces.
- **Rationale**: Today it has no lint / typecheck / test targets, so its own code is unchecked.
- **Alternatives considered**: Leave as-is — generator code would go unlinted and untested.

## R7. Config files keep default exports

- **Decision**: `eslint.config.ts` and `vitest.config.ts` templates keep `export default`.
- **Rationale**: ESLint and Vitest discover config through the default export.
- **Alternatives considered**: None viable.

## R8. Dependency list

- **Decision**: Generated projects depend on `tools-lint` and `tools-test-unit` (`workspace:*`),
  excluding the project itself; `tools-tsconfig` is dropped.
- **Rationale**: Spec FR-009 and the `tools-tsconfig` assumption.
- **Alternatives considered**: Adding `@nx/devkit` or other libs by default — not every tool needs
  them.
