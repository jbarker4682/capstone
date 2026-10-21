# Testing strategy

Behavior is proven by tests, not asserted (constitution Principle III): new behavior ships with
tests, every bug fix with a regression test, and tests are never skipped to make a gate pass. Tests
check **our** behavior and intent, not library internals or incidental output.

## Levels

| Level | Tool | Runs in | Lives in | Nx targets |
|---|---|---|---|---|
| unit | `tools-test-isolated` (Vitest) | Node, or jsdom by opt-in | `src/**/*.unit.ts`, next to the code | `typecheck-unit`, `unit` |
| functional | `tools-test-isolated` (Vitest browser mode) | Chromium | `tests/functional/` | `typecheck-functional`, `functional` |
| end to end | `tools-test-e2e` (Playwright) | Chromium, against built and deployed output | `tests/e2e/`, or a whole `<name>-e2e` project | `typecheck-e2e`, `e2e` |

- **Unit**: pure logic (registry validation, path resolution, override parsing, build and deploy
  helpers).
- **Functional**: a project's behavior in a real browser without deploying it (design-system
  components: keyboard use, focus, styles added and removed).
- **End to end**: user-facing flows through the real build, publish, and serve steps (host routing,
  loading, failures, shared libraries, release, overrides).

Test code is type-checked by its own target, separate from the project's `typecheck`.

## Accessibility

One axe-core version (forced by a pnpm override) serves every level: `toHaveNoViolations` in unit and
functional tests, `checkA11y(page)` in Playwright. UI code also passes `jsx-a11y` lint rules.

## End to end: build → deploy → test

End-to-end suites follow the shape CI will use:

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

## Reports and verification

Reports go to `dist/reports/{projectRoot}/{unit|functional|e2e}/`, never inside a project's source
or build output. Verification runs with `--skip-nx-cache`, so results come from a fresh run:

```bash
pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
pnpm nx affected -t typecheck-e2e e2e --skip-nx-cache
```

Known issue: on WSL2, Chromium can abort local requests with `net::ERR_NETWORK_CHANGED`, failing
random tests ([#3](https://github.com/jbarker4682/capstone/issues/3)).
