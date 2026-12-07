# tools-test-common

Helpers shared by the test tools (`tools-test-isolated`, `tools-test-e2e`): report folders, the browser check, the
accessibility matcher, and the Docker check. Test projects use them through those tools, not directly.

- **Scope:** It is tooling only: nothing here reaches an app's runtime output.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/385ea7e2-2b06-46f4-a2a6-26a03e2a4754)

```mermaid
flowchart LR
  subgraph common["tools-test-common (tools/test/common)"]
    R["reports<br/>reportDir, cdnDir, findWorkspaceRoot, isCI"]
    B["browser<br/>assertBrowserInstalled"]
    A["a11y<br/>toHaveNoViolations (axe)"]
    D["docker<br/>ensureDockerRunning, withDeadline"]
    G["generate, random-source<br/>seeded data that fits a handed-in schema"]
  end
  IU["tools-test-isolated:<br/>unit and functional configs,<br/>CI and coverage settings"]
  IS["tools-test-isolated:<br/>shared test setup"]
  IP["tools-test-isolated:<br/>postgres global setup"]
  IG["tools-test-isolated/generate"]
  EC["tools-test-e2e:<br/>createE2EConfig, e2e-deploy, lhci"]
  EI["tools-test-e2e:<br/>expect with the axe matcher"]
  EW["tools-test-e2e:<br/>with-postgres"]
  R --> IU
  B -- "functional config" --> IU
  A --> IS
  D --> IP
  G --> IG
  R --> EC
  B --> EC
  A --> EI
  D --> EW
  IG --> TP["test projects:<br/>unit and functional tests"]
```

---

## Exports

| Export | Purpose |
|---|---|
| `tools-test-common/reports` | `reportDir(target)`, `cdnDir()`, `findWorkspaceRoot()`, `isCI()`; type `TestTarget`: report paths under `dist/reports/{projectRoot}/` |
| `tools-test-common/browser` | `assertBrowserInstalled(browser)`: fails with the workspace install command when a Playwright browser is missing |
| `tools-test-common/a11y` | `toHaveNoViolations`: the axe matcher both test tools add to `expect` |
| `tools-test-common/docker` | `ensureDockerRunning()`: fails with one message naming Docker when Testcontainers finds no container runtime; `withDeadline(work, ms, message)` |
| `tools-test-common/generate` | `generate(schema, { seed, overrides? })`: random data that fits the schema a test hands in; types `GenerateOptions`, `Override` |
| `tools-test-common/random-source` | `randomSource(seed)`: seeded integers, picks, keys, words, misspellings, decimal strings, dates and timestamps; type `RandomSource` |

`generate` knows no shape of ours and imports no schema library: like `tools-schema` with a domain's schema module,
it reads what the handed-in schema carries at run time, its Standard Schema `~standard.jsonSchema.output` and
`~standard.validate`.

It walks a fixed set of JSON Schema keywords (types, `properties`, `required`, `additionalProperties`,
`propertyNames`, `enum`, `const`, `anyOf`, `oneOf`, `items`, size and number bounds, `pattern`, the `date`,
`date-time` and `uuid` formats, and local `$ref`); a pattern is matched by a small parser for the regular-expression
subset JSON Schema patterns use.

Each candidate then goes through the schema's own `validate`, which also applies rules JSON Schema cannot state, such
as zod's `.refine`, and a refused one is drawn again. Anything outside that set throws, naming it and its JSON Pointer,
so no test gets guessed data; the test supplies such a value through `overrides`.

An override replaces a value where the generator draws one, so it cannot make an optional property present; a test
that needs one sets it after generating. A pattern's alternatives are drawn evenly, so zod's uuid pattern (a random
uuid, the nil uuid or the max uuid) gives the nil or max uuid two times in three; a test that needs distinct ids draws
them until unused.

It returns `unknown`: the caller parses the value with its own schema for the type. Test projects import it through
`tools-test-isolated/generate`.

`reportDir(target)` returns `dist/reports/{projectRoot}/<target>/`. `TestTarget` is `'unit'`, `'functional'`,
`'e2e'` or `'smoke'`. `smoke` is a Playwright run against a deployed site (`host-e2e:smoke`, spec 013 Phase 5); it
has its own folder because Playwright empties its output folder at start, and a smoke run must not erase the e2e
run's reports.

`ensureDockerRunning` asks Testcontainers for its container runtime client (`getContainerRuntimeClient`) as a step of
its own, within 30 seconds, and turns any failure into
`Docker is not running or not reachable: start Docker Desktop and run the tests again.`, keeping the original error
as `cause`. The failing step is the signal, not the error's text, which Testcontainers does not promise to keep (#80).

---

## How to run and test

```bash
pnpm nx run tools-test-common:lint
pnpm nx run tools-test-common:typecheck
pnpm nx run tools-test-common:unit
pnpm nx run tools-test-common:install-browsers   # Playwright's Chromium for the test tools
```

---

## Competencies

What this project does for items of the [competency register](../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: ["How it fits together"](#how-it-fits-together) above and the
[architecture overview](../../../docs/competencies.md#architecture-overview-c4-container-level).

### Implemented

- **[Test tools by execution model (unit, functional, e2e)](../../../docs/competencies.md#test-tools-by-execution-model-unit-functional-e2e):**
  the helpers both test tools share.
- **[Real PostgreSQL in tests (Testcontainers)](../../../docs/competencies.md#real-postgresql-in-tests-testcontainers):** a Docker check by
  step (`ensureDockerRunning`), proven in CI by the `Docker-missing check` step of `ci.yml` (#80). Diagram: "How it
  fits together" (docker) and `tools-test-isolated`'s [How it fits together](../isolated/README.md#how-it-fits-together)
  (`tools-test-common/docker`).
- **[Retries and reports in CI](../../../docs/competencies.md#retries-and-reports-in-ci):** `isCI()`, which the test tools read to retry once
  and write JUnit reports.
- **[Accessibility, WCAG 2.2 AA checked in tests (axe)](../../../docs/competencies.md#accessibility-wcag-22-aa-checked-in-tests-axe):** the
  axe matcher, `toHaveNoViolations`, which both test tools add to `expect`.
- **[Post-deploy smoke test against the live environment](../../../docs/competencies.md#post-deploy-smoke-test-against-the-live-environment):**
  - the `smoke` test kind's report folder (spec 013).
  - the smoke test, which writes to that folder (spec 013); 5 of 5 on the live site.
- **[Deploy the CDK stacks from GitHub Actions through OIDC](../../../docs/competencies.md#deploy-the-cdk-stacks-from-github-actions-through-oidc):**
  the smoke test run by `deploy.yml` after every deploy (spec 013,
  [ADR 0065](../../../docs/adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)).
- **[Generated test data from a contract's own schema](../../../docs/competencies.md#generated-test-data-from-a-contracts-own-schema):**
  `generate` and `randomSource`, seeded, with no new dependency and no import of any project of ours (spec 012,
  #222). The agnostic layers' tests use it through `tools-test-isolated/generate`: data-contracts, chat-contracts,
  iam-data, the chat service and the chat page.
- **[Code coverage from every unit and functional run (LCOV)](../../../docs/competencies.md#code-coverage-from-every-unit-and-functional-run-lcov):**
  coverage from its own unit run: the `unit` script runs `node --test` from the repo root with Node's coverage and
  writes `dist/reports/tools/test/common/unit/coverage/lcov.info`; `reportDir` and `findWorkspaceRoot` also place and
  name every Vitest project's report (#255).

### Planned

- **[Real PostgreSQL in tests (Testcontainers)](../../../docs/competencies.md#real-postgresql-in-tests-testcontainers):** a local proof of
  the Docker check: the quickstart's `DOCKER_HOST` test did not show it failing (#193).
- **[Agnostic layers outside the Form path](../../../docs/competencies.md#agnostic-layers-outside-the-form-path):** the design-system,
  postgres and data-service tests on generated data (#241).
- **Unit-test inputs:** Nx's unit-test inputs miss the test support folders that hold generated data, and
  `tools/test/isolated/src/generate.ts`, so a change there alone may not rerun a cached unit run (#244).

---

## Terms

- **Generated test data & seed:** schema-driven random fixtures built from Standard Schema contracts so agnostic tests
  hold for arbitrary valid inputs and replay deterministically from a seed.
- **Standard Schema (`~standard`):** the cross-library schema interface exposing `validate` and `jsonSchema` metadata
  for fixture generation.

Shared repository terms are defined in the [glossary](../../../docs/glossary.md).
