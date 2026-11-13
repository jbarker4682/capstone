# tools-test-e2e

End-to-end tests through Playwright. It gives e2e projects one Playwright config, the test API with an
accessibility check, and bins that build test micro-frontends, fill a test CDN, run a command against a throwaway
PostgreSQL, and stand in for Ollama. Projects call this tool and never import Playwright, axe, or Testcontainers
themselves ([ADR 0004](../../../docs/adr/0004-tooling-through-tool-projects.md)). It is tooling only: nothing here
reaches an app's runtime output.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/95ec5ebc-42b1-41ee-9a8d-039ccdc18578/diagrams/fea8bdff-a7b3-43bf-8898-79ba6f76e4fa/version/v0.1/edit)

```mermaid
flowchart LR
  config["project playwright.config.ts"] --> createE2EConfig["createE2EConfig (config.ts)"]
  createE2EConfig -->|"webServer"| own(["project's own server"])
  createE2EConfig -->|"cdn"| serveCdn["serve-cdn --dir (test CDN)<br/>--route (prefix)=(url)"]
  createE2EConfig -->|"services, in order"| services(["more servers"])
  services --> withPostgres["with-postgres (with-postgres.ts)<br/>runWithPostgres"]
  services --> fakeOllama["fake-ollama (fake-ollama.ts)<br/>createFakeOllama"]
  withPostgres --> container[("postgres:17.11-alpine<br/>through Testcontainers")]
  fixturesBin["e2e-fixtures (cli.ts)"] --> buildFixtures["buildFixtures (fixtures.ts)<br/>build web per fixture"]
  deployBin["e2e-deploy (cli.ts)"] --> deploy["deploy (deploy.ts)"]
  deploy -->|"publish, then release"| cdn[("dist/reports/(projectRoot)/cdn")]
  serveCdn --> cdn
  lhciBin["e2e-lhci (cli.ts)"] -->|"first"| deploy
  lhciBin --> runLhci["runLhci (lhci.ts)<br/>serve-cdn, optional service, lhci autorun"]
  runLhci --> lhciReports[("dist/reports/(projectRoot)/lhci")]
```

## Interface

### Bins

| Bin | Does |
|---|---|
| `playwright` | the Playwright Test CLI, resolved from this tool's own dependencies |
| `e2e-fixtures` | builds every `fixtures/<folder>` that holds a `package.json`, with `build web` |
| `e2e-deploy [--config <file>]` | publishes into the project's empty test CDN and releases its registry; default config `e2e.deploy.json` |
| `e2e-lhci [--config <file>] [--url <path>]... [--port <n>] [--route <prefix>=<url>]... [--service <command> --service-ready <url>]` | fills the test CDN like `e2e-deploy`, serves it, and runs Lighthouse CI against it |
| `with-postgres [--url-env <NAME>] [--secrets-dir-env <NAME>] [--setup <command>] [--seed <file.sql>] -- <command...>` | runs a command against a throwaway PostgreSQL |
| `fake-ollama --replies <file.json> [--port <n>]` | answers Ollama chat requests from a file |
| `serve-static <dir> <port>` | a minimal static file server for this tool's own fixture app |

### Exports

| Export | Purpose |
|---|---|
| `tools-test-e2e` | `test`; `expect` with the `toHaveNoViolations` matcher; `checkA11y(page, { include?, exclude?, disableRules? })` (axe, with the WCAG 2.2 target-size rule turned on); types `Page`, `Locator`, `Route`, `Request`, `Response`, `BrowserContext`, `TestInfo`, `AxeResults`, `CheckA11yOptions` |
| `tools-test-e2e/config` | `createE2EConfig(options)`; types `E2EConfigOptions`, `WebServerOptions`, `CdnOptions` |
| `tools-test-e2e/fake-ollama` | `createFakeOllama(replies)`, `parseReplies(raw)`; types `FakeReplies`, `FakeReply` |
| `tools-test-e2e/tsconfig.e2e.json` | e2e preset (Node types) |

### `createE2EConfig(options)`

Takes one of three shapes:

- `webServer: { command, port, readyPath? }`: a server the project starts itself.
- `cdn: { port?, routes? }`: `serve-cdn` on the project's test CDN, which `e2e-deploy` filled. Default port 4350.
  Each `routes` entry becomes `--route <prefix>=<url>`, so a micro-frontend reaches its API on the page's own
  origin. Ready when `/registry.json` answers.
- Neither: Playwright starts no web server. A project that tests a command-line job leaves `baseURL` out; a smoke
  test passes `baseURL?: string` to test a site that is already running, such as the live demo. `baseURL` goes into
  Playwright's `use` beside `trace: 'retain-on-failure'`, so a failed test still keeps its trace. This form takes no
  `services`.

With `webServer` or `cdn`, `services?: WebServerOptions[]` adds more servers (for example a database-backed API
and a fake model). They start after the first server, in order. Each must answer its `readyPath` (default `/`) on
`127.0.0.1`. A service gets 120 s to start, for a first image pull, and is stopped with `SIGTERM`, so
`with-postgres` can remove its container.

Also: `browsers?` (default `['chromium']`, each checked as installed), `overrides?` (merged last), and
`target?: 'e2e' | 'smoke'` (default `'e2e'`). Tests are `tests/e2e/**/*.spec.{ts,tsx}`; with a server, `baseURL` is
the first server. Reports go to `dist/reports/{projectRoot}/<target>/`: `e2e/` by default, `smoke/` for a smoke run,
so a smoke run never empties the e2e run's reports (Playwright empties its output folder at start).

```ts
// host-e2e's playwright.smoke.config.ts, its form for the live site (used when CLOUDFRONT_URL is set)
import { createE2EConfig } from 'tools-test-e2e/config';

export default createE2EConfig({ target: 'smoke', baseURL: process.env['CLOUDFRONT_URL'], overrides: { testDir: 'smoke' } });
```

```ts
// playwright.config.ts of an e2e project that tests through the deployed host
import { createE2EConfig } from 'tools-test-e2e/config';

export default createE2EConfig({
  cdn: { routes: { '/api/chat': 'http://127.0.0.1:4360' } },
  services: [
    { command: 'with-postgres -- node <app main.js>', port: 4360 },
    { command: 'fake-ollama --replies <replies.json>', port: 11435 },
  ],
});
```

### `with-postgres`

1. Starts `postgres:17.11-alpine` through Testcontainers (120 s limit). A missing `--seed` file fails before that.
2. Runs `--setup`, if given. It is split on spaces and runs without a shell, so it takes no quoting. A non-zero exit
   ends the run with that code.
3. Copies the `--seed` file, if given, into the container and runs it with `psql -v ON_ERROR_STOP=1 -f`.
4. Runs the command after `--`, without a shell, with inherited stdio.

- `--setup` and the command get the container's admin URL in `--url-env` (default `DATABASE_URL`).
- `--secrets-dir-env <NAME>` writes the admin password to `<dir>/admin` (mode `0600`) in a new temporary folder,
  sets `<NAME>` to that folder, and leaves the password out of the URL (ADR 0043). The folder is removed on every
  exit path.
- Both names must match `^[A-Z][A-Z0-9_]*$`.
- `SIGINT` and `SIGTERM` are passed to the running child. The exit code is the command's (130 or 143 when a signal
  ended it). The container is stopped on every exit path.
- If Docker can't be reached: `Docker is not running or not reachable: start Docker Desktop and run the tests again.`

```jsonc
// apps/platform/db-migrate/e2e/package.json
"e2e": "with-postgres --url-env ADMIN_DATABASE_URL --secrets-dir-env SECRETS_DIR -- playwright test"
```

### `fake-ollama`

Listens on `127.0.0.1`, default port 11435 (clear of a real Ollama on 11434). `GET /` answers 200 for readiness.
`POST /api/chat` answers in Ollama's non-streamed shape: `{ model, created_at, message: { role: 'assistant',
content }, done: true, done_reason: 'stop' }`.

```json
{
  "replies": { "Show my expenses": ["first attempt", { "delayMs": 5000, "content": "second attempt, slow" }] },
  "default": "no reply for this prompt"
}
```

- The reply is picked by the request's first `user` message, so a retry that appends messages keeps its prompt.
- Each prompt's list gives one reply per attempt, in order; the last one repeats. An unknown prompt gets `default`.
- A reply is text, or `{ delayMs, content }` to answer late (for example past the app's model timeout).
- A body that is not JSON gets 400; any other path gets 404.

### `e2e-fixtures` and `e2e-deploy`

Both run from the e2e project folder, through the project's own `tools-build` and `tools-deploy` installs (this
tool does not depend on them: spec 009 research R7).

`e2e.deploy.json` holds `apps` (each a `project` and optional extra `versions`), `fixtures` (true or false, default
false), `host` (a project name), and `registry` (a file path). `e2e-deploy` checks every project and build output
first, so a bad config leaves the last deploy in place. Then it empties the
test CDN (`dist/reports/{projectRoot}/cdn`) and runs `publish --cdn` for each app and each extra version, each
fixture, and the host (`--host`), then `release --registry <registry>`.

### `e2e-lhci`

Audits pages of the test CDN with Lighthouse CI (spec 013 FR-007), from the e2e project folder:

1. Fills the test CDN exactly as `e2e-deploy` does (`--config`, default `e2e.deploy.json`).
2. Starts `serve-cdn` from the project's own `tools-deploy` install on `--port` (default 4370, clear of the e2e CDN
   on 4350 and the platform service on 4360), with any `--route` forwards, and the optional `--service` command
   (run through a shell; it is ready when `--service-ready` answers).
3. Runs `lhci autorun` on every `--url` (default `/capstone`): three desktop runs each in Playwright's Chromium.
   Accessibility below 1 or layout shift of 0.1 and more fails the run; load timing (LCP, TBT) only warns, since
   shared CI runners make it noisy.
4. Writes the reports and LHCI's working files to `dist/reports/{projectRoot}/lhci/` (beside `e2e/`, which
   Playwright empties at start; spec 013 plan.md Complexity Tracking), emptied first so it holds only this run's
   reports (#160), and stops every server however the run ends.

The exit code is LHCI's. `host-e2e:lhci` runs it on `/capstone` and `/capstone/chat` with the real apps
(`lhci.deploy.json`) and the chat API started from its build; CI runs it through `nx affected -t lhci`.

## Settings

| Variable | Effect |
|---|---|
| `CI` | when set: one retry, and JUnit and HTML reports beside the list output |

`with-postgres` reads no variables; it sets `--url-env` and `--secrets-dir-env` for its children.

## How to run and test

```bash
pnpm nx run tools-test-e2e:lint
pnpm nx run tools-test-e2e:typecheck
pnpm nx run tools-test-e2e:typecheck-unit
pnpm nx run tools-test-e2e:unit           # config (services, target, baseURL), deploy, fixtures, with-postgres, fake-ollama, lhci
pnpm nx run tools-test-e2e:typecheck-e2e
pnpm nx run tools-test-e2e:e2e            # the fixture app in fixtures/app, served by serve-static
```

## Competencies

Rows in [docs/competencies.md](../../../docs/competencies.md); diagram: "How it fits together" above.

- Implemented:
  - Accessibility, WCAG 2.2 AA checked in tests (axe): Built.
  - Real PostgreSQL in tests (Testcontainers): Built.
  - Test tools by execution model (unit, functional, e2e): Built.
  - Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages, `host-e2e:lhci`: Built.
  - Smoke runs: the `smoke` report folder and a `baseURL` for a running site, used by `host-e2e:smoke`: Built (spec
    013 Phase 5).
  - Post-deploy smoke test against the live environment, through these options: Built; 5 of 5 on the live site in
    T030 (2026-11-13).
  - The Lighthouse gate as part of the required `verify` check: Built (spec 013; `ci.yml` runs it, and the
    `Require CI on main` ruleset requires `verify` since spec 013's merge,
    [ADR 0065](../../../docs/adr/0065-github-actions-ci-and-cd.md)).
- Planned: nothing open for this project.

## Terms

- **Lighthouse CI (LHCI):** Google's runner that audits pages with Lighthouse several times and fails on score
  budgets.
- **Test CDN:** the folder `e2e-deploy` fills with published apps and a registry, served locally by `serve-cdn` as the
  real CDN would serve them.
- **CLS, LCP, TBT:** Lighthouse's layout shift, largest paint time, and main-thread blocking time measures.
- **Target size (WCAG 2.5.8):** see [docs/glossary.md](../../../docs/glossary.md); axe-core ships this rule off,
  and `checkA11y` turns it on.
- **`baseURL`:** the address Playwright puts in front of a relative path such as `page.goto('/capstone')`.
- **Smoke test:** see [docs/glossary.md](../../../docs/glossary.md).
- More terms: [docs/glossary.md](../../../docs/glossary.md).
