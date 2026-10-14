# Feature Specification: Tooling Project Generator

**Feature Branch**: `001-tooling-project-generator`

**Created**: 2026-10-14

**Status**: Draft

**Input**: User description: "Finish the creation of the tools/workspace/generators project to provide
custom Nx generators for the creation of tooling, libs, apps and package projects. Each project type
has its own feature folder (e.g. tools/workspace/generators/src/create-tooling-project), corresponding
entry in tools/workspace/generators/generators.json, and their own schema, and template files because
each project type has different package.json and tsconfig.json requirements. The templates for these
generators (especially package.json and tsconfig*.json) are not yet completed, so we need to ensure
they are completed and correct before we start.
- apps/* are built (via pending tools-build project) and do not emit *.d.ts files, only typescript
  validation via 'typecheck' and e2e tests through Playwright.
- libs/* are typechecked and compiled to *.d.ts files under '{projectRoot}/.out-tsc. they use Vitest
  for unit tests and Vitest/Storybook/Playwright for functional integration tests
- tools are typechecked and compiled to *.d.ts files under '{projectRoot}/.out-tsc. they use Vitest
  for unit tests, but no functional / e2e tests."

**Scope decision (clarification Q3)**: This feature is limited to (1) completing the
`create-tooling-project` generator and (2) using it to scaffold the missing tooling projects.
Finishing each tooling project, and the app / lib / package generators, are separate later specs.

## User Scenarios & Testing *(mandatory)*

The users of this feature are workspace developers (human or AI agent) adding new projects to the
monorepo. Because this is developer tooling, project layout, target names, and config file names
are the observable behavior and are specified as such.

### User Story 1 - Generate a conforming tooling project (Priority: P1)

A developer runs the tooling-project generator with a name such as `test/unit` and receives a new
project under `tools/` that already conforms to workspace conventions: correct package name, the
expected set of targets, type declarations emitted to `{projectRoot}/.out-tsc`, a tool type tag,
and starter source that follows the project's code conventions. No hand edits are needed before
the project lints and typechecks.

**Why this priority**: Every later step (scaffolding tools, later generators) depends on this
generator producing correct output. It is the MVP.

**Independent Test**: Generate a throwaway tooling project, run its lint and typecheck targets, and
inspect its target list; then remove it.

**Acceptance Scenarios**:

1. **Given** no project exists at `tools/test/unit`, **When** the generator runs with name
   `test/unit`, **Then** `tools/test/unit` is created with package name `tools-test-unit`.
2. **Given** a newly generated tooling project, **When** the developer lists its targets, **Then**
   exactly `lint`, `typecheck`, `typecheck-unit`, and `unit` are present, and no `functional`,
   `e2e`, or `build` targets exist.
3. **Given** a newly generated tooling project, **When** its typecheck target runs, **Then** it
   succeeds and type declarations are written under `{projectRoot}/.out-tsc`.
4. **Given** a newly generated tooling project, **When** another project imports it, **Then** type
   information resolves from the emitted declarations and runtime code from source.
5. **Given** a newly generated tooling project, **When** its lint target runs, **Then** it passes
   with zero warnings.

---

### User Story 2 - Scaffold the missing tooling projects (Priority: P2)

Using the completed generator, the developer scaffolds the tooling projects the workspace already
references but which do not yet exist: `tools/build`, `tools/test/unit`, `tools/test/functional`,
and `tools/test/e2e`. Each is a conforming skeleton ready to be finished under its own spec.

**Why this priority**: These skeletons unblock the per-tool specs and, eventually, the app / lib /
package generators. They depend on User Story 1.

**Independent Test**: After scaffolding, list workspace projects and confirm all four exist with
the tooling target set, and that lint and typecheck pass for each.

**Acceptance Scenarios**:

1. **Given** the completed generator, **When** each of the four tooling projects is generated,
   **Then** each appears in the workspace project list with package names `tools-build`,
   `tools-test-unit`, `tools-test-functional`, and `tools-test-e2e`.
2. **Given** the scaffolded projects, **When** lint and typecheck run for all affected projects,
   **Then** all pass without manual edits to generated files.
3. **Given** `tools/test/unit` is being generated, **When** its dependencies are written, **Then**
   it does not list itself as a dependency.

---

### User Story 3 - Fail safely on bad input (Priority: P3)

When the developer supplies a name that is invalid, or that targets a path that already holds a
project, the generator stops, explains why, and leaves the workspace unchanged.

**Why this priority**: Protects existing projects from being overwritten; lower priority because
the happy path delivers the value.

**Independent Test**: Run the generator against an existing project path and with invalid names;
confirm an error message and no changed files.

**Acceptance Scenarios**:

1. **Given** `tools/lint` already exists, **When** the generator runs with name `lint`, **Then** it
   reports that the path exists and no files are created or modified.
2. **Given** a name with consecutive separators, a trailing separator, or a leading digit, **When**
   the generator runs, **Then** it rejects the name before writing anything.

---

### Edge Cases

- Nested names (`test/unit`) map to nested paths (`tools/test/unit`) and hyphen-joined package names
  (`tools-test-unit`); the name is not otherwise rewritten.
- A generated path must fall within an existing workspace package glob (`tools/*`, `tools/test/*`,
  `tools/workspace/*`); a path outside those globs is rejected rather than silently creating an
  unregistered project.
- A dependency tooling project referenced by the generated project may not be finished yet (e.g.
  `tools-test-unit` exists only as a skeleton); generation still succeeds and the dependent target
  becomes usable once that tool is finished.
- The developer can opt out of the post-generation dependency install.
- A dry run reports the files that would be written without writing them.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The generator MUST create the project at `tools/<name>` where `<name>` may contain `/`
  for nesting, and MUST name the package `tools-<name with / replaced by ->`.
- **FR-002**: The generator MUST produce exactly the targets `lint`, `typecheck`, `typecheck-unit`,
  and `unit`, using the names defined in the workspace target defaults.
- **FR-003**: The generated typecheck configuration MUST extend the workspace's shared
  declaration-emitting base and emit declarations only to `{projectRoot}/.out-tsc`.
- **FR-004**: The generated unit-test typecheck configuration MUST be named `tsconfig.unit.json`
  and extend the workspace's shared no-emit test base.
- **FR-005**: The generated package manifest MUST expose its entry point with types resolved from
  `.out-tsc` and runtime resolved from source, matching existing tooling projects.
- **FR-006**: The generated package manifest MUST carry the `type:tool` tag.
- **FR-007**: Generated starter source MUST use named exports only (no default export).
- **FR-008**: Generated lint and unit-test configs MUST call the corresponding tooling project's
  interface, never the underlying library directly.
- **FR-009**: The generated project MUST depend on `tools-lint` and `tools-test-unit` (excluding
  itself) and MUST NOT reference non-existent or unplanned tooling projects.
- **FR-010**: The generator MUST refuse to run when the target path already contains a project and
  MUST leave the workspace unchanged in that case.
- **FR-011**: The generator MUST validate the name and reject consecutive separators, trailing
  separators, and names not starting with a letter.
- **FR-012**: The generator MUST reject paths not covered by a workspace package glob.
- **FR-013**: The generator's option descriptions MUST accurately describe its behavior.
- **FR-014**: The generator MUST support skipping the dependency install step.
- **FR-015**: The generator MUST be registered in the generators manifest with its own folder,
  schema, and template files.
- **FR-016**: The four tooling projects `tools/build`, `tools/test/unit`, `tools/test/functional`,
  and `tools/test/e2e` MUST be created by running the generator, not by hand.
- **FR-017**: The generator MUST have unit tests covering FR-001 through FR-014.

### Key Entities

- **Generator options**: name (path under `tools/`), optional description, skip-install flag.
- **Tooling project**: a workspace project under `tools/` with a manifest, typecheck and unit-test
  configs, lint and unit-test configs, and starter source.
- **Generators manifest**: the registry mapping generator names to their implementation and schema.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the four scaffolded tooling projects pass lint and typecheck on first run with
  zero manual edits to generated files.
- **SC-002**: Each scaffolded tooling project exposes exactly the 4 expected targets: none missing,
  none extra.
- **SC-003**: Generating a tooling project takes under 1 minute excluding dependency install.
- **SC-004**: Re-running the generator against an existing project path changes 0 files.
- **SC-005**: Once `tools/test/unit` is finished (separate spec), the `unit` target of every
  scaffolded tooling project passes without changes to generated files.

## Assumptions

- `tools-tsconfig` is dropped from the generator's dependency list; shared TypeScript configuration
  is provided by the root `tsconfig.base*.json` files.
- Existing projects (`libs/ollama`, `tools/lint`, `tools/workspace/generators`) are not migrated as
  part of this feature.
- Finishing the implementation of each scaffolded tooling project is out of scope; each gets its own
  spec.
- The `unit` target of scaffolded projects is only expected to pass after `tools/test/unit` is
  finished (SC-005).
- `tools-lint` exists and is usable today.

### Deferred decisions (for the later app / lib / package generators spec)

- **Libs**: emit declarations to `.out-tsc`; unit tests plus functional tests
  (Vitest / Storybook / Playwright); tag `type:lib`.
- **Packages (Q1)**: same as libs, plus a real build to `dist/` and publishable `exports`.
- **Apps (Q2)**: no declaration emit (typecheck only); built via `tools-build`; e2e via Playwright.
  A required app kind places the project: `web-ui` → `apps/web/ui/*`, `web-bff` → `apps/web/bff/*`,
  `platform` → `apps/platform/*`.
- `apps/web/bff/*` requires a new `pnpm-workspace.yaml` glob, which needs approval when that spec is
  written.
- Suggested: runtime tags (`runtime:browser` / `runtime:node`) to enforce client/server boundaries.
