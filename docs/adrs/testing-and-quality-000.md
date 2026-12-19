# Testing and Quality Decisions

Decisions about how tests are run and where they live: the test tool projects, the accessibility engine, the test
database, the unit test folder and whether end-to-end results are cached. Also the code analysis checks: lint limits,
type-aware rules, coverage, knip and SonarQube Cloud with its exclusions.

---

## Current Decisions

| Thread | Current Effective Rule | Original | Amendments / Supersessions |
|---|---|---|---|
| Test tool projects | `tools-test-isolated` runs the tests that need no running application (`unit` and `functional`, on Vitest), `tools-test-e2e` runs `e2e` with Playwright Test against a started app, and `tools-test-common` holds what both share. Each level's typecheck (`typecheck-unit`, `typecheck-functional`, `typecheck-e2e`) sees only its own globals. | [0009](records/testing-and-quality/0009-test-tools-by-execution-model.md) | None |
| Accessibility engine | axe-core, at one catalog version forced by a workspace override, is the only accessibility rule engine, and one `toHaveNoViolations` matcher and one violation formatter in `tools-test-common` serve unit, functional and e2e tests. Unit checks in jsdom turn off `color-contrast`, e2e pages are checked through `@axe-core/playwright`, and `jsx-a11y` lint rules run on all UI. | [0010](records/testing-and-quality/0010-one-accessibility-engine.md) | None |
| E2e result caching | The `e2e` target has `cache: false` in `nx.json`, so end-to-end tests run every time they are asked for. `publish` is also uncached; lint, typecheck, unit, functional and build results are cached. | [0012](records/testing-and-quality/0012-e2e-not-cached.md) | None |
| Unit test location | New unit tests go in a `tests/` folder next to the file they test (`src/foo/bar.ts` has `src/foo/tests/bar.unit.ts`), and helper files in that folder are also named `*.unit.ts`. Generated projects follow the same rule, and existing co-located tests stay where they are until issue #12 moves them. | [0029](records/testing-and-quality/0029-unit-tests-in-tests-folder.md) | None |
| Functional test database | `createFunctionalTestConfig` with `database: 'postgres'` adds a Vitest global setup that starts one `postgres:17.11-alpine` container per run through `@testcontainers/postgresql`, and `createTestDatabase()` (export `tools-test-isolated/postgres`) creates a uniquely named empty database for one test file. When no container runtime is found, the run fails at once with a message that Docker is not running or not reachable. | [0033](records/testing-and-quality/0033-test-database-testcontainers.md) | None |
| Code analysis checks | Production and tooling code is held to complexity limits in `lint` (`complexity` 15, `max-depth` 3, `max-params` 4, `max-nested-callbacks` 3) and to typescript-eslint's type-aware rules inside `typecheck`, with existing findings recorded in each project's `eslint-suppressions.json` and `eslint-typed-suppressions.json`. Every unit and functional run writes LCOV coverage, knip runs over the whole workspace on every CI run, and SonarQube Cloud scans pull requests into `main` and `main` itself with secretless sign-in: its quality gate decides `verify`, its coverage leaves out entry points, launchers and tool configs, and its copy-paste detection leaves out migration SQL. | [0080](records/testing-and-quality/0080-code-analysis-next-to-greptile.md) | Amended by [0084](records/cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md) (item 8: Sonar's gate decides verify and deploys); amended by [0085](records/testing-and-quality/0085-coverage-counts-code-with-logic.md) (item 8: coverage exclusions); amended by [0101](records/testing-and-quality/0101-duplication-leaves-out-generated-migrations.md) (item 8: duplication exclusions) |
| Coverage exclusions | `sonar.coverage.exclusions` leaves entry points, launchers, tool configs, mock-data folders and the design-system showcase app out of coverage (`**/bin/**`, `**/src/cli.ts`, `tools/review/src/review-cli.ts`, `**/src/main.ts`, `**/src/main.tsx`, `tools/infra/src/cdk-app.ts`, each project's ESLint, Vitest, Playwright and build configs, `**/mocks/**`, and `apps/web/ui/design-system-sample/app/**`), while those files stay in `sonar.sources`. Code that decides what is tested or deployed lives in a module with its own tests, not in `cli.ts`. | [0085](records/testing-and-quality/0085-coverage-counts-code-with-logic.md) | Amended by [0106](records/testing-and-quality/0106-coverage-leaves-out-mocks-and-sample-app.md); amended by [0110](records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md) (`tools/review/src/review-cli.ts`, by its exact path) |
| Duplication exclusions | `sonar.cpd.exclusions=**/migrations/**/*.sql` leaves migration SQL out of copy-paste detection only: the files stay in `sonar.sources` and out of `sonar.exclusions`. The 3% duplication condition stays for all other code. | [0101](records/testing-and-quality/0101-duplication-leaves-out-generated-migrations.md) | None |

---

## Records in This Topic

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0009](records/testing-and-quality/0009-test-tools-by-execution-model.md) | Test tools split by execution model | Accepted | 2026-10-15 |
| [0010](records/testing-and-quality/0010-one-accessibility-engine.md) | One accessibility engine at every test level | Accepted | 2026-10-14 |
| [0012](records/testing-and-quality/0012-e2e-not-cached.md) | End-to-end results are not cached | Accepted | 2026-10-15 |
| [0029](records/testing-and-quality/0029-unit-tests-in-tests-folder.md) | Unit tests in a tests folder next to the file they test | Accepted | 2026-10-26 |
| [0033](records/testing-and-quality/0033-test-database-testcontainers.md) | Functional-test database through Testcontainers in tools-test-isolated | Accepted | 2026-10-28 |
| [0080](records/testing-and-quality/0080-code-analysis-next-to-greptile.md) | Code analysis next to Greptile: complexity limits in lint, type-aware rules in typecheck, recorded suppressions, coverage, knip and SonarQube Cloud | Accepted; amended by 0084, 0085 and 0101 | 2026-11-19 |
| [0085](records/testing-and-quality/0085-coverage-counts-code-with-logic.md) | Coverage counts code with logic: entry points, launchers and tool configs are left out | Accepted; amended by 0106 and 0110 | 2026-11-22 |
| [0101](records/testing-and-quality/0101-duplication-leaves-out-generated-migrations.md) | Duplication leaves out generated migrations: migration SQL is not counted by copy-paste detection | Accepted | 2026-12-02 |
| [0106](records/testing-and-quality/0106-coverage-leaves-out-mocks-and-sample-app.md) | Coverage leaves out mock-data folders and the design-system showcase app | Accepted | 2026-12-15 |

---

## Terms

ADR-system terms are in the [ADR index](README.md#terms); shared repository terms are in the
[glossary](../glossary.md). Historical records' `## Terms` sections predate the current terminology rule
(`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are no longer listed.
