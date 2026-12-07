# 0085. Coverage counts code with logic: entry points, launchers and tool configs are left out

- Status: Accepted
- Date: 2026-11-22
- Source: #284 (pull request #291's quality gate, owner, 2026-11-22); amends
  [ADR 0080](0080-code-analysis-next-to-greptile.md) item 8

## Terms

- **Coverage exclusion, wiring, quality gate, LCOV, code coverage:** see the [glossary](../../../glossary.md).
- **New code (Sonar):** what a pull request changes relative to `main`; a pull request's gate uses only new-code
  conditions.

## Context

- Since [ADR 0084](../cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md) the quality gate decides `verify`, and "Sonar
  way" requires new-code coverage of at least 80%. Pull request #291's first gated run failed at 30.5%: 35 of its 49
  new lines were in `tools/infra/src/cli.ts` (already 0% on `main`, 108 lines) and `tools/infra/bin/verified-pr.js`.
- `sonar-project.properties` analyses the whole repository as one project and sets no coverage exclusion, so every
  file under `apps`, `libs`, `packages` and `tools` counts, entry points and configs included. On `main`, 67 files sat
  at 0%, nearly all of them entry points, bin launchers and configs.
- Whether a config counts depends on how it is written: `export default createUnitTestConfig();` gives Sonar no line
  to cover, `export const config = defineBuildConfig({ … });` gives it one.
- Sonar's docs: `sonar.coverage.exclusions` "Defines the source files to be excluded from the code coverage
  analysis", beside `sonar.exclusions`, which "Defines the source files (non-test files) to be excluded from the
  analysis" (docs.sonarsource.com, setting-analysis-scope). A quality gate condition "is defined on either new code
  or overall code", with no path scope (managing-quality-gates).

## Decision

1. **`sonar.coverage.exclusions` leaves out entry points, launchers and tool configs,** so coverage counts code with
   logic. The files stay in `sonar.sources`: still analysed for issues, security hotspots and duplication.

   | Pattern | What it matches |
   |---|---|
   | `**/bin/**` | the tools' launchers (`tools/*/bin/*.js`) |
   | `**/src/cli.ts` | each tool's command table and argument wiring |
   | `**/src/main.ts`, `**/src/main.tsx` | each app's start-up file |
   | `tools/infra/src/cdk-app.ts` | the CDK app that instantiates the stacks |
   | `**/eslint.config.ts`, `**/vitest*.config.ts`, `**/playwright*.config.ts`, `**/build.config.ts` | each project's tool configs |

2. **Logic belongs in tested modules, not in `cli.ts`.** Code that decides what is tested or deployed lives beside the
   wiring in a module with its own tests, as `verified-pr.ts` now holds the parsing of GitHub's replies
   (`githubReads`), so `tools/infra/src/cli.ts` keeps only argument checks, the `gh` call and the printing. Some
   `cli.ts` files still hold logic from before this rule; moving it out is Backlog issue #292 (below), since the
   exclusion stops the gate from measuring it.
3. **No coverage include list changes:** Vitest still reports `src/**/*.{ts,tsx}` (`COVERAGE_INCLUDE`), and Sonar
   has no coverage-include setting; the exclusion is the only filter.

## Consequences

- On `main`'s last analysis these patterns cover 391 lines, all at 0%: `cli.ts` files 261, start-up files 63, bin
  launchers 50, configs 12, `cdk-app.ts` 5. Overall coverage then reads about 92.7% instead of 86.1%.
- Four launchers with a few lines of their own logic leave the count: `tools/test/e2e/bin/serve-static.js` (13
  lines), `tools/lint/bin/eslint-typed.js` (8), `tools/test/e2e/bin/playwright.js` and
  `tools/test/isolated/bin/vitest.js` (3 each); also `apps/platform/data-mcp/app/src/main.ts` (34 lines, 12
  conditions) and `apps/web/ui/host/app/src/main.tsx` (10). Their e2e suites run them; logic that grows there moves
  into a tested module.
- Logic already in `cli.ts` files leaves the count with them, until Backlog issue #292 moves it into tested modules:
  `tools/deploy/src/cli.ts` (reading the stack outputs, `releaseInput`'s one-of rule for `release-s3`, the host
  version), `tools/build/src/cli.ts` (the build run and its clean-up on failure) and `tools/schema/src/cli.ts`
  (`run`'s exit codes, already written against injected `io`).
- A new file matching a pattern is never held to coverage; a reviewer catches logic placed in one.

## Alternatives considered

- **A separate Sonar project for `tools`, with its own gate:** Sonar scopes gates per project only; two projects
  double the scan setup.
- **Per-folder Vitest thresholds** (`coverage.thresholds['<glob>']`): Vitest's own runs would fail, but Sonar's gate
  would still count the same files.
- **Tests that only call each `main()` or `bin` file:** coverage without assertions.
- **Excluding only the `cli.ts` files that are wiring alone** (`tools/design-tokens`, `tools/test/e2e`): keeps the
  older logic measured, but every later change to the other `cli.ts` files would be gated on lines a unit test
  cannot reach without the logic first moving out.
