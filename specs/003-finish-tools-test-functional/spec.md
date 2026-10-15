# Feature Specification: Isolated test tooling (unit + functional)

**Feature Branch**: `003-finish-tools-test-functional`

**Created**: 2026-10-14

**Status**: Draft (rescoped twice on 2026-10-14 during planning; directory name kept for history)

**Input**: User description: "finish the tools-test-functional project - this should include
integration with Storybook and either Vitest or Playwright."

**Decisions (resolved in conversation)**:
- Functional tests run in a real browser via the runner's browser mode, Playwright as the browser
  provider; UI under test is React; the tool is proven against an internal fixture.
- React-family packages have one workspace-wide version (pnpm catalog + overrides); no root deps.
- Stories-as-tests is deferred to a later spec (it will become another entry point of this tool).
- Browser-mode bundles resolve the runner from the consumer root, so `vitest` and `@vitest/*` are
  hoisted workspace-wide (Constitution v1.2.0 exception).
- **Consolidation (option B)**: Unit, functional, and (later) story tests share one runner and are
  provided by **one** tool, `tools-test-isolated` (`tools/test/isolated`) — "isolated" meaning no
  running application or services are required. E2E stays in `tools/test/e2e`. The existing
  `tools-test-unit` is moved (history preserved) and the `tools/test/functional` skeleton removed.
- Package scripts are capability-named (`unit`, `functional`); binaries keep their technology names.

## User Scenarios & Testing *(mandatory)*

Users are workspace developers (human or AI agent). Target names, file locations, and entry points
are observable behavior.

### User Story 1 - Unit testing keeps working after consolidation (Priority: P1)

Every project that runs unit tests today keeps doing so with identical behavior after the unit tool
becomes part of `tools-test-isolated`: same globals, environments, accessibility matcher, and
results. Newly generated projects depend on the consolidated tool.

**Why this priority**: The consolidation must not regress spec 002; everything else builds on it.

**Independent Test**: `unit` and `typecheck-unit` pass for every consumer and for the tool itself
with the same test counts as before the move; the generator emits the new dependency.

**Acceptance Scenarios**:

1. **Given** existing consumers, **When** `unit` runs after migration, **Then** all previously
   passing tests pass.
2. **Given** the generator, **When** a tool project is generated, **Then** it depends on
   `tools-test-isolated` and uses its unit preset.
3. **Given** the workspace, **When** projects are listed, **Then** neither `tools-test-unit` nor
   `tools-test-functional` exists.

---

### User Story 2 - Run functional tests in a real browser (Priority: P2)

A developer runs a project's `functional` target; tests in `tests/functional/**` run once in
headless Chromium with React support and fail the run on any failing test.

**Why this priority**: The `functional` target exists in `nx.json` but nothing can run it.

**Independent Test**: The fixture's functional tests render a component in the browser and pass; a
deliberately failing assertion fails the run.

**Acceptance Scenarios**:

1. **Given** the fixture, **When** its functional run executes, **Then** tests run in a headless
   browser and pass.
2. **Given** a failing functional test, **When** the run executes, **Then** it fails naming the test.
3. **Given** no functional tests, **When** the run executes, **Then** it passes.
4. **Given** Chromium is not installed, **When** the run starts, **Then** it fails with a message
   naming the workspace install command.

---

### User Story 3 - One accessibility check for unit and functional tests (Priority: P3)

A developer uses the same accessibility helper and the same global matcher in unit (simulated DOM)
and functional (real browser) tests; violations fail and name the rules.

**Why this priority**: Principle V; one implementation instead of two.

**Independent Test**: The same compliant/violating markup gives the same verdict in a unit DOM test
and in a functional browser test.

**Acceptance Scenarios**:

1. **Given** compliant markup, **When** checked in either test level, **Then** it passes.
2. **Given** a known violation, **When** checked in either level, **Then** it fails naming the rule.
3. **Given** a unit test in the Node environment, **When** the check runs, **Then** it fails with
   the DOM-required message (spec 002 behavior preserved).

---

### User Story 4 - Typecheck each test level separately (Priority: P4)

`typecheck-unit` and `typecheck-functional` each see only their own level's globals and helpers.

**Why this priority**: Prevents browser-only APIs leaking into unit tests and vice versa.

**Independent Test**: Both typechecks pass; a browser-only API used in a unit test fails typecheck.

**Acceptance Scenarios**:

1. **Given** unit and functional tests, **When** both typechecks run, **Then** both pass.
2. **Given** a unit test using a browser-mode-only API, **When** `typecheck-unit` runs, **Then** it fails.

---

### Edge Cases

- A project uses both unit and functional tests: one dependency, one runner binary, no collision.
- Changing functional-only tool code must not invalidate cached unit results of other projects.
- The fixture must not become a workspace project or be published.
- Mixed simulated-DOM and real-browser runs must not load two runner instances.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `tools/test/unit` MUST be moved to `tools/test/isolated` (package `tools-test-isolated`)
  with history preserved; `tools/test/functional` MUST be removed.
- **FR-002**: The tool MUST expose separate unit and functional config entry points and separate
  unit and functional typing presets; shared concerns (globals base, accessibility) MUST be
  implemented once.
- **FR-003**: The tool MUST provide exactly one runner binary to consumers.
- **FR-004**: All spec 002 unit behavior (FR-001–FR-013 of spec 002) MUST be preserved, except that
  the accessibility implementation is unified (FR-007).
- **FR-005**: Functional config: headless real browser, `tests/functional/**/*.{ts,tsx}`, run once,
  React support, render helper.
- **FR-006**: Functional runs MUST fail fast with the workspace browser-install command when the
  browser is missing.
- **FR-007**: One accessibility helper and one `toHaveNoViolations` matcher MUST serve both levels,
  built on the workspace's single rule-engine version.
- **FR-008**: Consumers MUST NOT declare the runner, browser provider, browser automation, DOM
  simulation, or accessibility packages.
- **FR-009**: React family, runner, browser provider, and rule engine versions MUST be defined once
  (pnpm catalog); React family transitive copies forced via overrides.
- **FR-010**: Only `vitest` and `@vitest/*` are hoisted (Constitution v1.2.0).
- **FR-011**: Nx cache inputs MUST distinguish shared, unit-only, and functional-only tool code.
- **FR-012**: The spec 001 generator MUST depend on `tools-test-isolated` instead of
  `tools-test-unit`.
- **FR-013**: AGENTS.md and the constitution MUST list `tools/test/{isolated,e2e}`.
- **FR-014**: An internal fixture MUST prove US2–US3 in a real browser; the tool's unit tests MUST
  cover its config factories and matcher.

### Key Entities

- **Isolated test tool**: unit + functional entry points, shared accessibility layer, one runner bin.
- **Consumer project**: any project with `unit` and/or `functional` targets.
- **Fixture**: internal React components and functional tests.
- **Version policy**: catalog + overrides + hoist list.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of unit tests passing before the migration pass after it (same counts).
- **SC-002**: The fixture's functional run passes; the known-violation case is detected in 100% of
  runs naming the rule.
- **SC-003**: Exactly 1 runner binary, 1 accessibility implementation, and 1 installed version each
  of the runner, React, React DOM, and the rule engine.
- **SC-004**: 0 test-stack packages in any consumer manifest.
- **SC-005** *(partially met, accepted 2026-10-15)*: Editing functional-only tool code leaves other
  projects' cached `typecheck-unit` results valid. Their `unit` results are re-run, because
  `nx.json` `unit` inputs include `^production` (the whole dependency source); see research R9.
- **SC-006**: 0 references to `tools-test-unit` / `tools-test-functional` remain outside spec history.

## Assumptions

- Stories-as-tests and Storybook scripts are a later spec on this tool (new entry point).
- E2E tooling is unchanged here.
- Browser binaries are installed once per machine by the user.
- Coverage and visual regression are out of scope.
- The spec directory keeps its original name.
