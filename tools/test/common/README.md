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
| `tools-test-common/generate` | `generate(schema, { seed, overrides? })`: random data that fits the schema a test hands in; types `GenerateOptions`, `Override` |
| `tools-test-common/random-source` | `randomSource(seed)`: seeded integers, picks, keys, words, misspellings, decimal strings, dates and timestamps; type `RandomSource` |

`generate` knows no shape of ours and imports no schema library: like `tools-schema` with a domain's schema module,
it reads what the handed-in schema carries at run time, its Standard Schema `~standard.jsonSchema.output` and
`~standard.validate`. It walks a fixed set of JSON Schema keywords (types, `properties`, `required`,
`additionalProperties`, `propertyNames`, `enum`, `const`, `anyOf`, `oneOf`, `items`, size and number bounds,
`pattern`, the `date`, `date-time` and `uuid` formats, and local `$ref`); a pattern is matched by a small parser for
the regular-expression subset JSON Schema patterns use. Each candidate then goes through the schema's own `validate`,
which also applies rules JSON Schema cannot state, such as zod's `.refine`, and a refused one is drawn again. Anything
outside that set throws, naming it and its JSON Pointer, so no test gets guessed data; the test supplies such a value
through `overrides`. An override replaces a value where the generator draws one, so it cannot make an optional
property present; a test that needs one sets it after generating. A pattern's alternatives are drawn evenly, so zod's
uuid pattern (a random uuid, the nil uuid or the max uuid) gives the nil or max uuid two times in three; a test that
needs distinct ids draws them until unused. It returns `unknown`: the caller parses the value with its own schema for
the type. Test projects import it through `tools-test-isolated/generate`.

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
  - Test tools by execution model (unit, functional, e2e): Built. Row: the same name in
    [10. Testing](../../../docs/competencies.md#10-testing).
  - Real PostgreSQL in tests (Testcontainers), with a Docker check by step: Built for local runs; its proof is open in
    #80 (on 2026-11-13 the quickstart's `DOCKER_HOST` test did not show it failing). Diagram: `tools-test-isolated`'s
    [How it fits together](../isolated/README.md#how-it-fits-together) (`tools-test-common/docker`). Row: "Real
    PostgreSQL in tests (Testcontainers)" in [10. Testing](../../../docs/competencies.md#10-testing).
  - Retries and reports in CI: `isCI()`, which the test tools read to retry once and write JUnit reports: Built. Row:
    the same name in [6. Reliability (SRE)](../../../docs/competencies.md#6-reliability-sre).
  - Accessibility, WCAG 2.2 AA checked in tests (axe): Built. Row: the same name in
    [2. Frontend](../../../docs/competencies.md#2-frontend).
  - The `smoke` test kind's report folder: Built (spec 013 Phase 5). Row: "Post-deploy smoke test against the live
    environment" in [6. Reliability (SRE)](../../../docs/competencies.md#6-reliability-sre).
  - Post-deploy smoke test against the live environment, which writes to that folder: Built (spec 013 Phase 5); 5 of
    5 on the live site in T030 (2026-11-13). Row: the same name in
    [6. Reliability (SRE)](../../../docs/competencies.md#6-reliability-sre).
  - The smoke test run by `deploy.yml` after every deploy: Built (spec 013); first passes in deploy runs 43466627004 (attempt 3) and 43477875504
    ([ADR 0065](../../../docs/adr/0065-github-actions-ci-and-cd.md)). Row: "Deploy the CDK stacks from GitHub Actions
    through OIDC" in [5. Cloud, CI and CD](../../../docs/competencies.md#5-cloud-ci-and-cd).
  - Generated test data from a contract's own schema: `generate` and `randomSource`, seeded, with no new dependency
    and no import of any project of ours: Built (spec 012 Phase 4a, #222). The agnostic layers' tests use it through
    `tools-test-isolated/generate`: data-contracts, chat-contracts, iam-data, the chat service and the chat page. Row:
    the same name in [10. Testing](../../../docs/competencies.md#10-testing).
  - Code coverage from its own unit run: the `unit` script runs `node --test` from the repo root with Node's coverage
    and writes `dist/reports/tools/test/common/unit/coverage/lcov.info`; `reportDir` and `findWorkspaceRoot` also
    place and name every Vitest project's report: Built (#255 commit 2). Row: "Code coverage from every unit and
    functional run (LCOV)" in [10. Testing](../../../docs/competencies.md#10-testing).
- Planned:
  - Nx's unit-test inputs miss the test support folders that hold generated data, and `tools/test/isolated/src/generate.ts`,
    so a change there alone may not rerun a cached unit run: Later, #244 (Batch H). No row of its own.
  - The design-system, postgres and data-service tests on generated data: Later, #241. Row: "Agnostic layers outside
    the Form path" in [1. System design and architecture](../../../docs/competencies.md#1-system-design-and-architecture).

## Terms

- **Testcontainers:** a library that starts throwaway Docker containers for tests.
- **Container runtime:** the program that runs containers (Docker here).
- **axe:** the accessibility rule engine the tests run on rendered pages.
- **Test kind (target):** which kind of test run a report belongs to: unit, functional, e2e or smoke.
- **Smoke test:** see [docs/glossary.md](../../../docs/glossary.md).
- **JUnit report:** an XML test-result file that CI systems read. **WCAG 2.2 AA:** the web accessibility standard
  level the tests check with axe. **CDK, OIDC:** see [docs/glossary.md](../../../docs/glossary.md).
- **Generated test data:** test values made at random from a schema, so a test holds for any data its interface
  accepts rather than for one hand-picked example.
- **Seed:** the number a random source starts from; the same seed gives the same values, so a failing case replays.
- **Standard Schema:** a published interface schema libraries put on each schema as `~standard`: `validate` checks a
  value and `jsonSchema` describes the shape as JSON Schema.
- **JSON Schema:** a standard, library-neutral description of a JSON value's shape.
- **JSON Pointer:** a path into a JSON value, such as `/rows/0/id`.
- **Pattern alternatives:** the `a|b` choices in a regular expression; a generated string takes one of them.
- **uuid, nil and max uuid:** a 128-bit id written as 32 hex digits in five groups; the nil uuid is all zeros and the
  max uuid all `f`, and both are valid ids.
- **mulberry32, murmur3 finalizer:** a small, fast seeded random number generator, and the bit-mixing step from the
  murmur3 hash that `randomSource` runs on the seed first, so nearby seeds give different draws.
- **Override:** a value a test hands `generate` for a property, used where the generator would draw one.
- **Generated fixture, contract gap:** see [docs/glossary.md](../../../docs/glossary.md) ("Generated fixture").
- **Code coverage, LCOV:** see [docs/glossary.md](../../../docs/glossary.md).
- More terms: [docs/glossary.md](../../../docs/glossary.md).
