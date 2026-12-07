# 0011. Build and test output locations

- Status: Accepted; partly superseded by [0027](../workspace-and-boundaries/0027-package-standards-and-license.md) (packages build into their own dist/)
- Date: 2026-10-15
- Source: [spec 004](../../../../specs/004-finish-tools-test-e2e/spec.md) FR-011 to FR-013;
  constitution Principle II

## Terms

- **E2e (end-to-end), Generated tokens:** see the [glossary](../../../glossary.md) (E2e (end-to-end) is under E2e
  (end-to-end) test; Generated tokens is under Design token).
- **`{projectRoot}`, CI (continuous integration), Constitution, Functional test, Playwright, Playwright Test, Spec
  (FR, SC, research R), Supersede, Target (Nx), Test level (unit, functional, e2e), Type declarations, `.out-tsc`:**
  see the [ADR index](../../README.md#terms).
- **`junit.xml`:** a test results file in the JUnit XML format, which CI services read to list passed and failed
  tests.
- **Test trace:** a recording of a browser test run, saved so a failure can be inspected afterwards.
- **Nx `outputs`:** the paths a target declares as its results; Nx, the monorepo build system, saves them to its cache
  and restores them from it.
- **`coverage/`, `test-results/`, `playwright-report/`:** the folders that test tools write coverage data and reports
  to by default, inside the project being tested.

## Context

Test traces, reports, and build output were landing in project folders, mixing generated files with
source and with what gets deployed.

## Decision

- Build output goes to `dist/{projectRoot}/`.
- Test reports go to `dist/reports/{projectRoot}/{unit|functional|e2e}/`, never inside a project's
  source or build output.
- On CI every level writes `junit.xml`, and e2e also writes an HTML report; local runs write only
  failure diagnostics.

## Consequences

- Build output and test reports share `dist/`; one ignore rule covers both. (Declarations in
  `.out-tsc/` and generated tokens in `src/generated/` have their own rules.)
- Nx `outputs` for each target point at these paths, so cache restores are complete.

## Alternatives considered

Not recorded at the time; the usual options and why they do not fit:

- Per-project `coverage/`, `test-results/`, `playwright-report/` folders: scattered and easy to commit
  by accident.
