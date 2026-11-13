# tools-test-common

Helpers shared by the test tools (`tools-test-isolated`, `tools-test-e2e`): report folders, the browser check, the
accessibility matcher, and the Docker check. Test projects use them through those tools, not directly. It is tooling
only: nothing here reaches an app's runtime output.

## Exports

| Export | Purpose |
|---|---|
| `tools-test-common/reports` | `reportDir(target)`, `cdnDir()`, `findWorkspaceRoot()`, `isCI()`; type `TestTarget`: report paths under `dist/reports/{projectRoot}/` |
| `tools-test-common/browser` | `assertBrowserInstalled(browser)`: fails with the workspace install command when a Playwright browser is missing |
| `tools-test-common/a11y` | `toHaveNoViolations`: the axe matcher both test tools add to `expect` |
| `tools-test-common/docker` | `ensureDockerRunning()`: fails with one message naming Docker when Testcontainers finds no container runtime; `withDeadline(work, ms, message)` |

`reportDir(target)` returns `dist/reports/{projectRoot}/<target>/`. `TestTarget` is `'unit'`, `'functional'`,
`'e2e'` or `'smoke'`. `smoke` is a Playwright run against a deployed site (`host-e2e:smoke`, spec 013 Phase 5); it
has its own folder because Playwright empties its output folder at start, and a smoke run must not erase the e2e
run's reports.

`ensureDockerRunning` asks Testcontainers for its container runtime client (`getContainerRuntimeClient`) as a step of
its own, within 30 seconds, and turns any failure into
`Docker is not running or not reachable: start Docker Desktop and run the tests again.`, keeping the original error
as `cause`. The failing step is the signal, not the error's text, which Testcontainers does not promise to keep (#80).

## How to run and test

```bash
pnpm nx run tools-test-common:lint
pnpm nx run tools-test-common:typecheck
pnpm nx run tools-test-common:unit
pnpm nx run tools-test-common:install-browsers   # Playwright's Chromium for the test tools
```

## Competencies

Rows in [docs/competencies.md](../../../docs/competencies.md); diagrams: the overview in that file (this project has
no diagram of its own yet, #14).

- Implemented:
  - Test tools by execution model (unit, functional, e2e): Built.
  - Real PostgreSQL in tests (Testcontainers), with a Docker check by step: Built for local runs; its proof is open in
    #80 (on 2026-11-13 the quickstart's `DOCKER_HOST` test did not show it failing).
  - Accessibility, WCAG 2.2 AA checked in tests (axe): Built.
  - The `smoke` test kind's report folder: Built (spec 013 Phase 5).
  - Post-deploy smoke test against the live environment, which writes to that folder: Built (spec 013 Phase 5); 5 of
    5 on the live site in T030 (2026-11-13).
  - The smoke test run by `deploy.yml` after every deploy: Built (spec 013); first passes in deploy runs 43466627004 (attempt 3) and 43477875504
    ([ADR 0065](../../../docs/adr/0065-github-actions-ci-and-cd.md)).
- Planned: nothing open for this project.

## Terms

- **Testcontainers:** a library that starts throwaway Docker containers for tests.
- **Container runtime:** the program that runs containers (Docker here).
- **axe:** the accessibility rule engine the tests run on rendered pages.
- **Test kind (target):** which kind of test run a report belongs to: unit, functional, e2e or smoke.
- **Smoke test:** see [docs/glossary.md](../../../docs/glossary.md).
- More terms: [docs/glossary.md](../../../docs/glossary.md).
