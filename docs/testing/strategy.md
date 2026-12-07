# Testing strategy

How this repository tests its code, for a developer who writes or reviews a change: the three test
levels, the accessibility checks, the end-to-end shape, the test database and model, and the
verification command.

Behavior is proven by tests, not asserted (constitution Principle III): new behavior ships with
tests, every bug fix with a regression test, and tests are never skipped to make a gate pass. Tests
check **our** behavior and intent, not library internals or incidental output.

---

## Levels

| Level | Tool | Runs in | Lives in | Nx targets |
|---|---|---|---|---|
| unit | `tools-test-isolated` (Vitest) | Node, or jsdom by opt-in | `src/**/*.unit.ts`: new tests in a `tests/` folder next to the file they test (`src/foo/tests/bar.unit.ts`), older ones beside it | `typecheck-unit`, `unit` |
| functional | `tools-test-isolated` (Vitest; browser mode for browser tests) | Chromium, or Node with a PostgreSQL container by opt-in | `tests/functional/` | `typecheck-functional`, `functional` |
| end to end | `tools-test-e2e` (Playwright) | Chromium, against built and deployed output | `tests/e2e/`, or a whole `<name>-e2e` project | `typecheck-e2e`, `e2e` |

- **Unit**: pure logic (registry validation, path resolution, override parsing, build and deploy
  helpers).
- **Functional**: a project's behavior in a real browser without deploying it (design-system
  components: keyboard use, focus, styles added and removed).
- **End to end**: user-facing flows through the real build, publish, and serve steps (host routing,
  loading, failures, shared libraries, release, overrides).

Test code is type-checked by its own target, separate from the project's `typecheck`. Where unit
tests live is decided in
[ADR 0029](../adrs/records/testing-and-quality/0029-unit-tests-in-tests-folder.md).

---

## Accessibility

One axe-core version (forced by a pnpm override) serves every level: `toHaveNoViolations` in unit and
functional tests, `checkA11y(page)` in Playwright. UI code also passes `jsx-a11y` lint rules.

---

## End to end: build → deploy → test

End-to-end suites run in the same shape locally and in CI:

[View in Mermaid Chart](https://mermaid.ai/d/2b6616c8-5c72-469d-8f50-46231f792e97)

```mermaid
flowchart LR
  B["Nx builds the apps<br/>(dependsOn build)"] --> F["e2e-fixtures<br/>builds test micro-frontends"]
  F --> D["e2e-deploy<br/>publish + release into a test CDN"]
  D --> P["Playwright<br/>serve-cdn + tests"]
```

Playwright starts its web server before any global setup, so building or publishing inside
Playwright would leave the server serving an empty folder. Instead, Nx targets build and deploy first,
and Playwright only serves (waiting for `/registry.json`) and tests.

- `host-e2e` owns host behavior and uses its own test micro-frontends in `fixtures/` (plain folders,
  not Nx projects), e.g. one whose `mount` throws.
- Each real app gets its own `<name>-e2e` for its own journeys, run through the deployed host.
- Tests that change shared state (e.g. releasing a different registry) use their own CDN folder and
  port, so parallel tests never see the change.

---

## Real PostgreSQL, a scripted model, generated data

- **Real PostgreSQL.** Tests that touch data run on a real PostgreSQL, started in a Docker container
  through Testcontainers, so Docker must be running.
  - A functional test asks for it with `database: 'postgres'`
    ([tools-test-isolated, Test database](../../tools/test/isolated/README.md#test-database)).
  - An end-to-end suite wraps its run in `with-postgres`
    ([tools-test-e2e](../../tools/test/e2e/README.md#with-postgres)).
- **A scripted model.** Agent turns run against a scripted model (`fake-ollama`). A recorded eval set
  checks each turn's tools, plan and figures, and red-team suites attack both services with a
  compromised model, injected text and forged calls
  ([ADR 0078](../adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md)).
- **Generated data.** Tests of the shared, domain-free layers run on data generated from each
  contract's own schema.

---

## Reports and verification

Reports go to `dist/reports/{projectRoot}/{unit|functional|e2e}/`, never inside a project's source
or build output. Verification runs with `--skip-nx-cache`, so results come from a fresh run:

```bash
pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
pnpm nx affected -t typecheck-e2e e2e --skip-nx-cache
```

The first line is the default verification; the second is added when end-to-end specs or the e2e tool
changed ([AGENTS.md](../../AGENTS.md), section 5).

Known issue: on WSL2, Chromium can abort local requests with `net::ERR_NETWORK_CHANGED`, failing
random tests (#3).

---

## Terms

- **Test CDN:** a local directory under `dist/reports/` serving built test micro-frontends and a test `registry.json`
  for one e2e suite.

Shared repository concepts are defined in the [glossary](../glossary.md).
