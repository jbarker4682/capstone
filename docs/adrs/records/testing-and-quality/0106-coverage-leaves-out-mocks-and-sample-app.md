# 0106. Coverage leaves out mock-data folders and the design-system showcase app

- Status: Accepted
- Date: 2026-12-15
- Source: Batch G (#19, pull request #42's SonarQube Cloud quality gate, owner, 2026-12-15); amends
  [ADR 0085](0085-coverage-counts-code-with-logic.md)

## Context

- Under [ADR 0084](../cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md), SonarQube Cloud's
  quality gate decides `verify` and requires at least 80% coverage on new code.

- [ADR 0085](0085-coverage-counts-code-with-logic.md) excluded entry points, launchers and tool configs from
  `sonar.coverage.exclusions` so LCOV coverage measures modules with production logic, while keeping every file in
  `sonar.sources` for bugs, vulnerabilities, security hotspots, code smells and duplication.

- Refactoring `design-system-sample-app` (`apps/web/ui/design-system-sample/app`) into role-based modules and a
  feature-scoped `mocks/` folder on pull request #42 dropped SonarQube Cloud new-code coverage to 53.1% even though
  the refactored library (`web-shared-telemetry`) had full unit coverage and the full `host-e2e` suite passed.

- `design-system-sample-app` is a showcase micro-frontend with no `unit` or `functional` targets (`lint`,
  `typecheck`, `build` and `publish` only): its components are already tested in `libs/design-system` and its
  rendered journeys are exercised end to end by `host-e2e`, which does not emit LCOV reports.

- Under the repository's folder layout convention, mock data lives in `mocks/` folders scoped to the feature that
  uses it (`tests/mocks/*` for test-only mocks, already excluded by `**/tests/**`, and `mocks/*` for showcase or
  non-test mock data).

## Decision

1. **Extend `sonar.coverage.exclusions` in root `sonar-project.properties` with two patterns:**

   | Pattern | What it matches |
   |---|---|
   | `**/mocks/**` | feature-scoped mock-data folders outside `tests/` |
   | `apps/web/ui/design-system-sample/app/**` | the design-system showcase micro-frontend, covered end to end by `host-e2e` |

2. **Keep both patterns in `sonar.sources`:** neither is added to `sonar.exclusions`, so SonarQube Cloud and
   SonarQube for IDE continue to scan them for bugs, vulnerabilities, security hotspots, code smells and duplication.

3. **Keep coverage exclusions in root `sonar-project.properties`:** this repository is analyzed as one SonarQube
   Cloud project ([ADR 0080](0080-code-analysis-next-to-greptile.md)), and SonarScanner CLI does not cascade nested
   `sonar-project.properties` files in a single-project scan. Keeping exclusions in the root file guarantees that CI
   and SonarQube for IDE read the same configuration.

## Consequences

- Refactoring `design-system-sample-app` or moving showcase mock data into `mocks/` folders no longer fails the
  SonarQube Cloud new-code coverage gate while real libraries and apps remain held to 80% coverage.

- If `design-system-sample-app` ever gains non-showcase application logic of its own, that logic moves into a
  tested library rather than staying under the coverage exclusion.

- Any project-level exclusion added in the future goes into root `sonar-project.properties` with a recorded ADR
  amendment rather than ad-hoc CI flags.

## Alternatives considered

- **Add `unit` and browser `functional` test suites to `design-system-sample-app`:** would duplicate coverage
  already provided by `libs/design-system`'s functional suite and `host-e2e`, and add `tools-test-isolated` to the
  showcase app solely to satisfy LCOV accounting.

- **Per-project `sonar-project.properties` override files:** not supported natively by SonarScanner CLI in a
  single-project scan (`sonar.modules` is deprecated and ignored); supporting separate properties files would
  require splitting the monorepo into 44+ independent SonarQube Cloud projects and scans.

- **Custom CI script merging per-project exclusion fragments into `-Dsonar.coverage.exclusions`:** introduces custom
  plumbing outside native Sonar tooling and causes SonarQube for IDE (Connected Mode), which reads
  `sonar-project.properties` directly, to drift from CI.

## Terms

- **New code (Sonar):** lines added or modified by a pull request relative to `main`; the pull request quality gate
  evaluates only new-code conditions.

Shared repository terms (`LCOV`, `quality gate`, `code coverage`) are defined in the [glossary](../../../glossary.md).
