# Feature Specification: Finish tools-test-e2e

**Feature Branch**: `004-finish-tools-test-e2e`

**Created**: 2026-10-15

**Status**: Draft

**Input**: User description: "finish the tools-test-e2e project"

**Clarifications (resolved in conversation)**:
- Output convention (scope B): test outputs for all levels go to `dist/reports/{projectRoot}/{target}/`;
  build output (later, tools-build) to `dist/{projectRoot}/`. Recorded in AGENTS.md and constitution.
- Q1 (A): The tool is proven against a fixture app inside the tool: a minimal page with one
  interactive element, served by a small server that the test run starts and stops itself.
- Q2 (A): Chromium only by default; other browsers can be enabled through configuration and are
  installed separately.
- Q3 (B): Accessibility checks use the browser-automation tool's official accessibility
  integration, with its rule engine forced to the workspace's single version, and an adapter so
  results pass, fail, and report exactly like `tools-test-isolated`.

## User Scenarios & Testing *(mandatory)*

Users are workspace developers (human or AI agent) writing end-to-end tests for applications.
Target names, file locations, and entry points are observable behavior.

Consumers today: none (no apps exist). Intended consumers: `apps/web/ui/*`, `apps/web/bff/*`,
`apps/platform/*` via the future app generator. This feature proves the tool with a fixture app.

### User Story 1 - Run end-to-end tests against a running app (Priority: P1)

A developer runs a project's `e2e` target. The tool starts the project's app, waits until it
responds, runs `tests/e2e/**` in a headless browser against it, stops the app, and exits non-zero
on any failure.

**Why this priority**: The `e2e` target is defined in `nx.json` but nothing can run it.

**Independent Test**: The fixture's e2e test loads the fixture page, interacts with it, and passes;
a deliberately failing assertion fails the run; the app process is gone after the run.

**Acceptance Scenarios**:

1. **Given** the fixture app and an e2e test, **When** the e2e run executes, **Then** the app is
   started, the test passes against it, and the app is stopped afterwards.
2. **Given** a failing e2e test, **When** the run executes, **Then** it fails naming the test and
   the app is still stopped.
3. **Given** the app fails to start, **When** the run executes, **Then** it fails with a message
   about the app, not a test timeout.
4. **Given** Chromium is not installed, **When** the run starts, **Then** it fails with a message
   naming the workspace install command.

---

### User Story 2 - Accessibility checks on real pages (Priority: P2)

In an e2e test, a developer checks the current page for accessibility violations and asserts there
are none, using the same matcher and message format as unit and functional tests.

**Why this priority**: Constitution Principle V at the application level.

**Independent Test**: A compliant fixture page passes; a fixture page with a known violation fails
naming the rule, with output formatted identically to `tools-test-isolated`.

**Acceptance Scenarios**:

1. **Given** a compliant page, **When** checked, **Then** the assertion passes.
2. **Given** a page with a known violation, **When** checked, **Then** the test fails naming the rule.
3. **Given** the same markup, **When** checked at unit, functional, and e2e levels, **Then** all
   three give the same verdict and the same message format, using the same rule-engine version.

---

### User Story 3 - Diagnose failures (Priority: P3)

When an e2e test fails, the developer gets a trace of the failed test to inspect; on CI, failed
tests are retried once before the run is marked failed.

**Why this priority**: Convenience; not needed for the gate itself.

**Independent Test**: A deliberately failing test produces a trace artifact in an ignored output
directory.

**Acceptance Scenarios**:

1. **Given** a failing test, **When** the run ends, **Then** a trace for that test exists in the
   project's ignored output directory.
2. **Given** a CI environment, **When** a test fails once and then passes, **Then** the run passes
   and reports the retry.

---

### User Story 4 - Typecheck e2e tests (Priority: P4)

`typecheck-e2e` passes for e2e tests that use the tool's test API and accessibility matcher,
without unit or functional globals.

**Why this priority**: Same strict-typing guarantee as specs 002–003.

**Independent Test**: `typecheck-e2e` passes for the fixture; a unit-only global fails it.

**Acceptance Scenarios**:

1. **Given** the fixture's e2e tests, **When** `typecheck-e2e` runs, **Then** it passes.
2. **Given** an e2e test that uses a unit-test global, **When** typechecked, **Then** it fails.

---

### Edge Cases

- The app's port is already in use.
- The app takes longer than expected to start.
- A test leaves the app in a modified state; each test starts from a fresh page.
- The fixture must not become a workspace project or be published.
- Cached "pass" results for e2e against a live app may be misleading (planning decision).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `tools-test-e2e` MUST provide the runner command used by consumers' `e2e` scripts.
  Consumers MUST NOT declare the e2e runner, browser automation, or accessibility packages.
- **FR-002**: The tool MUST export the test API (`test`, `expect`) and a shared e2e config factory:
  `tests/e2e/**/*.{ts,tsx}`, headless Chromium by default, starting and stopping the project's app,
  trace kept on failure, one retry on CI.
- **FR-003**: Additional browsers MUST be opt-in through configuration.
- **FR-004**: Runs MUST fail fast with the workspace browser-install command when the browser is missing.
- **FR-005**: The tool MUST provide a page-level accessibility check and the `toHaveNoViolations`
  matcher with the same verdicts and message format as `tools-test-isolated` (shared logic, not a copy).
- **FR-006**: The accessibility integration's rule engine MUST be forced to the workspace's single
  catalog version via a workspace override.
- **FR-007**: Typing for e2e tests MUST be defined once (spec 002 R1 pattern) and MUST NOT include
  unit or functional globals.
- **FR-008**: A fixture app inside `tools-test-e2e` MUST include a compliant page, a page with a
  known violation, and e2e tests covering US1–US2.
- **FR-009**: The tool's own unit tests MUST cover its config factory and accessibility adapter.
- **FR-010**: The root `package.json` MUST NOT gain dependencies; the spec 001 generator is unchanged.
- **FR-011**: Test outputs (traces, screenshots, machine-readable and browsable reports) MUST be
  written to `dist/reports/{projectRoot}/{target}/` (`target` = `unit` | `functional` | `e2e`),
  never inside a project's build output or source folder. This applies to `tools-test-e2e` and
  `tools-test-isolated` (unit + functional).
- **FR-012**: On CI, every test level MUST additionally write a machine-readable test report
  (`junit.xml`) to its report directory; e2e MUST also write a browsable HTML report there. Local
  runs MUST NOT create report files beyond failure diagnostics.
- **FR-013**: The output convention MUST be recorded in AGENTS.md and the constitution.

### Key Entities

- **E2E config factory**: browser projects, app server lifecycle, discovery, trace/retry policy.
- **Accessibility adapter**: page check + shared matcher/formatter.
- **Fixture app**: static pages + tiny server + e2e tests.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The fixture's e2e run passes, with 100% of compliant cases passing against the
  running fixture app.
- **SC-002**: The known-violation page is detected in 100% of runs, naming the rule, with output
  identical in format to `tools-test-isolated`.
- **SC-003**: Exactly 1 installed version of the rule engine and of the browser-automation package.
- **SC-004**: 0 e2e runner, browser, or accessibility packages in any consumer manifest.
- **SC-005**: 0 fixture app processes remain after a run (pass or fail).
- **SC-006**: The tool's `lint`, `typecheck`, `typecheck-unit`, `unit`, `typecheck-e2e`, `e2e` pass.
- **SC-007**: With CI mode on, unit, functional, and e2e runs each produce exactly 1 `junit.xml`
  under `dist/reports/{projectRoot}/{target}/`; 0 test output files appear outside `dist/reports/`.

## Assumptions

- Consumer script: `"e2e": "playwright test"`, bin provided by the tool; tests import from
  `tools-test-e2e`.
- Chromium for the workspace's Playwright version is already installed (spec 003).
- Starting real apps is configured per consumer when apps exist.
- Visual regression, sharding, and multi-browser CI matrices are out of scope.
- Whether `e2e` results are cached is decided in planning (`nx.json` change needs approval).
- Shared matcher/formatter and browser check live in a new `tools/test/common` project
  (`tools-test-common`), used by `tools-test-isolated` and `tools-test-e2e` (planning decision,
  2026-10-15).
