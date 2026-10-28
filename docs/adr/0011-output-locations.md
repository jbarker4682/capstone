# 0011. Build and test output locations

- Status: Accepted; partly superseded by [0027](0027-package-standards-and-license.md) (packages build into their own dist/)
- Date: 2026-10-15
- Source: [spec 004](../../specs/004-finish-tools-test-e2e/spec.md) FR-011 to FR-013;
  constitution Principle II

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
