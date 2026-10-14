# Feature Specification: Finish tools-test-unit

**Feature Branch**: `002-finish-tools-test-unit`

**Created**: 2026-10-14

**Status**: Draft

**Input**: User description: "finish the tools-test-unit project"

**Clarifications (resolved in conversation)**:
- Q1: Test files use the test runner's **globals** (no per-file imports of the test API).
- Q2: Node is the default test environment; a DOM environment is available on request.
- Added: unit tests MUST support automated accessibility checks using the current standard tooling
  for the test runner. Accessibility support for functional and e2e tests is deferred to the
  `tools-test-functional` / `tools-test-e2e` specs.

## User Scenarios & Testing *(mandatory)*

The users are workspace developers (human or AI agent) writing and running unit tests in any
project that depends on `tools-test-unit`. Because this is developer tooling, target names, file
locations, and the shared config entry point are the observable behavior and are specified as such.

Current consumers: `tools/build`, `tools/test/unit`, `tools/test/functional`, `tools/test/e2e`,
`tools/workspace/generators` (each has a `unit` target and a `vitest.config.ts` importing
`createUnitTestConfig` from `tools-test-unit/config`).

### User Story 1 - Run unit tests (Priority: P1)

A developer runs a project's `unit` target. The test runner provided by `tools-test-unit` discovers
the project's unit test files, runs them once (no watch), reports results, and exits non-zero when
any test fails. Projects without tests pass.

**Why this priority**: Every consumer's `unit` target is currently unrunnable; spec 001's SC-005
and its generator tests are blocked on this.

**Independent Test**: Run `unit` for `tools-workspace-generators`; its existing generator tests
execute and pass.

**Acceptance Scenarios**:

1. **Given** a consumer project with `src/**/*.unit.ts` files, **When** its `unit` target runs,
   **Then** those files execute and the target succeeds when all tests pass.
2. **Given** a consumer project with no unit test files, **When** its `unit` target runs, **Then**
   the target succeeds.
3. **Given** a failing test, **When** the `unit` target runs, **Then** the target fails and output
   names the failing test.
4. **Given** a test file that mocks a module, **When** it runs, **Then** the mock takes effect
   before the code under test loads.
5. **Given** the generator tests from spec 001, **When** `tools-workspace-generators:unit` runs,
   **Then** all pass with no change other than removing the test-API import (globals).

---

### User Story 2 - Shared config with selectable environment (Priority: P2)

A developer's `vitest.config.ts` calls the shared config factory with no arguments to get the
workspace defaults, or passes options to select the DOM environment or override settings.
Individual test files can also opt into the DOM environment.

**Why this priority**: Consistent defaults across projects; DOM support unblocks libs.

**Independent Test**: A test that touches DOM globals fails under the default and passes when the
DOM environment is selected (via factory option, and separately via per-file opt-in).

**Acceptance Scenarios**:

1. **Given** a config created with defaults, **When** tests run, **Then** they run in a Node
   environment and discover files at `src/**/*.unit.{ts,tsx}` and `tests/unit/**/*.{ts,tsx}`.
2. **Given** a config created with the DOM environment option, **When** a test uses DOM APIs,
   **Then** it runs successfully.
3. **Given** the default Node config, **When** a single test file declares the DOM environment,
   **Then** that file runs with DOM APIs and other files stay in Node.
4. **Given** a config with project-specific overrides, **When** tests run, **Then** the overrides
   apply on top of the defaults.

---

### User Story 3 - Accessibility checks in unit tests (Priority: P3)

In a DOM-environment test, a developer asserts that rendered markup has no accessibility
violations using a globally available matcher. Violations fail the test and list the violated rules.

**Why this priority**: Accessibility is a constitution principle (V); unit-level checks give the
earliest feedback. Depends on the DOM environment from US2.

**Independent Test**: Assert against markup with a known violation (e.g. an image without
alternative text) and against compliant markup.

**Acceptance Scenarios**:

1. **Given** compliant markup in a DOM-environment test, **When** the accessibility matcher runs,
   **Then** the assertion passes.
2. **Given** markup with a known violation, **When** the matcher runs, **Then** the test fails and
   the output names the violated rule.
3. **Given** a Node-environment test, **When** the accessibility check is used, **Then** it fails
   with a message stating the DOM environment is required.

---

### User Story 4 - Typecheck unit tests with globals (Priority: P4)

A developer runs a project's `typecheck-unit` target. Test files that use the test globals, the
accessibility matcher, and DOM types typecheck without importing the test API.

**Why this priority**: Keeps test code under the same strict typing as source; depends on US1–US3
deciding the global surface.

**Independent Test**: `typecheck-unit` passes for all consumers; a test file calling an undefined
matcher fails typecheck.

**Acceptance Scenarios**:

1. **Given** a test file using `describe`, `it`, `expect`, `vi` without imports, **When**
   `typecheck-unit` runs, **Then** it passes.
2. **Given** a test file using the accessibility matcher, **When** `typecheck-unit` runs, **Then**
   it passes.
3. **Given** a functional or e2e test configuration, **When** it is typechecked, **Then** the unit
   test globals are NOT in scope.

---

### Edge Cases

- `tools-test-unit` is itself a consumer of its own runner and config (self-reference) and must be
  able to run and typecheck its own tests.
- A project mixes Node and DOM test files.
- A newly generated tool project (spec 001 generator) gets working `unit` and `typecheck-unit`
  targets with no manual edits.
- Unit test files must not be included in emitted type declarations (already excluded by spec 001).
- Nx caching: unchanged inputs produce cache hits for `unit` / `typecheck-unit`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `tools-test-unit` MUST provide the test-runner command used by consumers' `unit`
  scripts, so consumers do not depend on the underlying runner (constitution Principle II).
- **FR-002**: `tools-test-unit` MUST export a shared config factory at `tools-test-unit/config`
  named `createUnitTestConfig`, callable with no arguments.
- **FR-003**: Default config MUST discover `src/**/*.unit.{ts,tsx}` and `tests/unit/**/*.{ts,tsx}`
  (matching `nx.json` `unitTests`), run without watch, and use a Node environment.
- **FR-004**: The factory MUST accept an option selecting a DOM environment, and MUST accept
  overrides merged on top of defaults.
- **FR-005**: Individual test files MUST be able to opt into the DOM environment.
- **FR-006**: Test globals (`describe`, `it`, `test`, `expect`, `vi`, lifecycle hooks) MUST be
  available in unit test files without imports.
- **FR-007**: Module mocking MUST work with globals, including mocks declared after imports.
- **FR-008**: An accessibility matcher MUST be globally available in unit tests, report violated
  rules on failure, and fail with an explicit message outside a DOM environment.
- **FR-009**: Typing for test globals and the accessibility matcher MUST be defined in exactly one
  place and MUST NOT apply to functional or e2e test configurations. The mechanism is a planning
  decision (see Assumptions).
- **FR-010**: The spec 001 generator MUST emit unit-test configuration that satisfies FR-006 and
  FR-009 for newly generated projects; existing consumers MUST be updated to match.
- **FR-011**: `tools-workspace-generators` test files MUST drop their direct test-runner import.
- **FR-012**: No consumer project MAY declare the underlying test runner or accessibility library
  as a dependency.
- **FR-013**: `tools-test-unit` MUST have its own unit tests covering the config factory defaults,
  DOM option, overrides, and the accessibility matcher (pass and fail cases).

### Key Entities

- **Unit test config factory**: shared defaults plus options (environment, overrides).
- **Test global surface**: the set of globals and matchers available to unit test files, plus
  their typing.
- **Consumer project**: any project with a `unit` target depending on `tools-test-unit`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `unit` and `typecheck-unit` pass for 100% of current consumers (5 projects).
- **SC-002**: The spec 001 generator tests pass with exactly one change per test file (removing
  the test-API import).
- **SC-003**: A project generated after this feature passes `unit` and `typecheck-unit` with zero
  manual edits.
- **SC-004**: A known accessibility violation is detected in 100% of runs and reported by rule.
- **SC-005**: The global-typing setup lives in 1 location; changing it requires editing 1 file.
- **SC-006**: Re-running `unit` with unchanged inputs is served from cache.

## Assumptions

- **Typing mechanism deferred to `/speckit-plan` research (R1)**: candidates are (A) a tsconfig
  shipped by `tools-test-unit` that each `tsconfig.unit.json` extends alongside
  `tsconfig.base.spec.json`, or (B) a new root `tsconfig.base.unit.json`. Editing
  `tsconfig.base.spec.json` is rejected because functional and e2e configs also extend it. Research
  includes a scratchpad spike under pnpm's strict layout (the user's prior success with B was on
  Yarn Berry, likely relying on hoisting).
- The accessibility library is chosen in research among the current standard options for the test
  runner.
- Coverage reporting and thresholds are out of scope.
- Functional and e2e test tooling (including their accessibility checks) are out of scope.
- Dependency additions to `tools-test-unit` are expected; they require approval at plan time.
