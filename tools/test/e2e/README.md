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
  withPostgres["with-postgres (with-postgres.ts)<br/>runWithPostgres"] --> container[("postgres:17.11-alpine<br/>through Testcontainers")]
  withPostgres -->|"--admin-password-env, --secret-env"| secrets[("child environment<br/>admin password, each generated secret")]
  withPostgres -->|"each --setup, in order"| setup(["setup commands<br/>e.g. the migration job"])
  withPostgres -->|"then the command"| playwright(["playwright test"])
  playwright --> config["project playwright.config.ts"]
  config --> createE2EConfig["createE2EConfig (config.ts)"]
  createE2EConfig -->|"webServer"| own(["project's own server"])
  createE2EConfig -->|"cdn"| serveCdn["serve-cdn --dir (test CDN)<br/>--route (prefix)=(url)"]
  createE2EConfig -->|"services, in order"| services(["more servers"])
  services --> fakeOllama["fake-ollama (fake-ollama.ts)<br/>createFakeOllama"]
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
| `with-postgres [--url-env <NAME>] [--base-url-env <NAME>] [--admin-password-env <NAME>] [--secret-env <NAME>]... [--setup <command>]... [--seed <file.sql>] -- <command...>` | runs a command against a throwaway PostgreSQL, after setup steps, with the admin password and generated secrets in environment variables when asked |
| `fake-ollama --replies <file.json> [--port <n>]` | answers Ollama chat requests from a file |
| `serve-static <dir> <port>` | a minimal static file server for this tool's own fixture app |

### Exports

| Export | Purpose |
|---|---|
| `tools-test-e2e` | `test`; `expect` with the `toHaveNoViolations` matcher; `checkA11y(page, { include?, exclude?, disableRules? })` (axe, with the WCAG 2.2 target-size rule turned on); types `Page`, `Locator`, `Route`, `Request`, `Response`, `BrowserContext`, `TestInfo`, `APIRequestContext`, `APIResponse`, `AxeResults`, `CheckA11yOptions` (`APIRequestContext` and `APIResponse` are the `request` fixture and its reply, so a spec that calls an API over HTTP never imports Playwright) |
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
2. Makes the child environment: the URL, and with `--admin-password-env` or `--secret-env` the admin password and a
   new random value per secret. Nothing is written to a file.
3. Runs each `--setup`, in the order given. Each is split on spaces and runs without a shell, so it takes no quoting;
   set a variable with `env NAME=value <command>`. The first step that exits non-zero ends the run with its code, and
   the later steps and the command do not run.
4. Copies the `--seed` file, if given, into the container and runs it with `psql -v ON_ERROR_STOP=1 -f`.
5. Runs the command after `--`, without a shell, with inherited stdio.

- `--setup` and the command get the container's admin URL in `--url-env` (default `DATABASE_URL`).
- `--base-url-env <NAME>` also puts the container's URL with no username and no password in `<NAME>`, for commands
  that put their own login in it: the migration job's routine commands, such as `seed`, read it as `DATABASE_URL`
  ([ADR 0098](../../../docs/adr/0098-protect-live-tenant-databases.md)).
- `--admin-password-env <NAME>` leaves the password out of the URL and puts the container's admin password in
  `<NAME>`, as the apps' URLs never hold one ([ADR 0089](../../../docs/adr/0089-secrets-off-the-file-system.md)).
- `--secret-env <NAME>`, repeatable, gives `<NAME>` a new random secret, 32 random bytes in base64url, before the
  setup steps run: the login passwords the migration job creates logins with and the services connect with, and the
  signing key the chat and data services share. The apps read them through the `env` secret source under their
  default secret names, so no setting names them.
- When either is given, the setup steps and the command also get `SECRET_SOURCE=env`. The exported
  `childEnv(args, url, password)` builds these variables.
- Every name must match `^[A-Z][A-Z0-9_]*$`, and a name given twice (across `--url-env`, `--base-url-env`,
  `--admin-password-env` and `--secret-env`) is a usage error.
- `SIGINT` and `SIGTERM` are passed to the running child. The exit code is the command's (130 or 143 when a signal
  ended it). The container is stopped on every exit path.
- If Docker can't be reached: `Docker is not running or not reachable: start Docker Desktop and run the tests again.`

```jsonc
// apps/platform/db-migrate/e2e/package.json
"e2e": "with-postgres --url-env ADMIN_DATABASE_URL --admin-password-env POSTGRES_ADMIN_PASSWORD --secret-env LOCAL_DB_MIGRATOR_PASSWORD ... --secret-env LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD -- playwright test"
```

The `...` stands for one `--secret-env` per other `LOCAL_*_PASSWORD` the job's secret-name settings default to. The
service suites also generate the signing key, install a tenant with the migration job's two steps (`install` reads the
admin URL, `seed` the URL with no login), then run Playwright (`apps/platform/data-mcp/e2e/package.json`, `<job>`
standing for `../../../../dist/apps/platform/db-migrate/app/main.js`):

```jsonc
"e2e": "with-postgres --url-env ADMIN_DATABASE_URL --base-url-env DATABASE_URL --admin-password-env POSTGRES_ADMIN_PASSWORD --secret-env LOCAL_DB_MIGRATOR_PASSWORD ... --secret-env LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD --secret-env INTERNAL_CONTEXT_SECRET_CURRENT --setup 'env TENANT=e2e node <job> install' --setup 'env TENANT=e2e node <job> seed' -- playwright test"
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
- A reply can also ask for tool calls: `{ toolCalls: [{ name, arguments }], content?, delayMs? }` (spec 012 T013).
  Its `message` then carries Ollama's wire shape, `tool_calls: [{ function: { name, arguments } }]`, with
  `content` `''` when none is given; `arguments` must be an object. Since an agent turn's tool phase and its answer
  phase send the same first `user` message, one prompt's list scripts both phases in order:

  ```json
  {
    "replies": {
      "Show my expenses from last month": [
        { "toolCalls": [{ "name": "query_dataset", "arguments": { "dataset": "expenses", "filters": [], "sort": [], "page": { "size": 50, "after": null } } }] },
        "{\"outcome\":\"answered\",\"title\":\"Last month's expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\"}]}"
      ]
    },
    "default": "{\"outcome\":\"refused\",\"title\":\"No answer\",\"refusalReason\":\"no scripted reply\"}"
  }
  ```
- In a reply's text, `<result:N>` (a result placeholder) becomes the Nth distinct `resultId` value found in the
  request's message texts, counted from 0 in the order they first appear; an id that appears twice counts once. A
  scripted plan needs it because every result gets a new random id per call, and the plan step's messages carry the
  turn's results only as text. A token with no Nth id stays as written, so the app's plan check refuses it as it
  would a real model's wrong id. It is the same token the eval recordings use
  (`apps/platform/chat/app/tests/functional/evals/eval-tools.ts`), so recorded and scripted plans share one format.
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

`with-postgres` reads no variables; it sets `--url-env`, `--base-url-env`, `--admin-password-env`, each
`--secret-env` and `SECRET_SOURCE` for its children.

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

Rows in [docs/competencies.md](../../../docs/competencies.md); diagrams: "How it fits together" above, and for the
service suites' stack, "How the stack is built" in
[apps/web/ui/chat/e2e/README.md](../../../apps/web/ui/chat/e2e/README.md#how-the-stack-is-built).

- Implemented:
  - Accessibility, WCAG 2.2 AA checked in tests (axe): Built. Row: "Accessibility, WCAG 2.2 AA checked in tests (axe)"
    in [2. Frontend](../../../docs/competencies.md#2-frontend).
  - Real PostgreSQL in tests (Testcontainers): Built. Row: "Real PostgreSQL in tests (Testcontainers)" in
    [10. Testing](../../../docs/competencies.md#10-testing).
  - A tenant installed per e2e run: repeatable `--setup` steps run the migration job's `install` and `seed`, so each
    suite builds its stack from nothing and leaves nothing behind: Built, spec 012 Phase 8 (#246); since #272 commit 4
    the admin password, login passwords and signing key are environment variables (`--admin-password-env`,
    `--secret-env`), never files. Diagram: chat-e2e's "How the stack is built" (`with-postgres`, the generated
    secrets). Rows: "Real PostgreSQL in tests (Testcontainers)" in
    [10. Testing](../../../docs/competencies.md#10-testing); "Secrets never committed and never in a file" (Built)
    and "Secrets read through one injected secret source" (12-1) in
    [8. Security](../../../docs/competencies.md#8-security).
  - A scripted fake model for agent turns: `fake-ollama` replies with text, a delay, or Ollama tool calls, one per
    attempt, so a test drives the tool phase and the answer phase: Built, spec 012 T013 (#216); result placeholders
    (`<result:N>`), so a scripted plan names the turn's real results: Built, spec 012 Phase 8 (#246). Diagram: "How it
    fits together" above (`fake-ollama`). Row: "Scripted fake model for
    agent turns (text, delays, tool calls)" in [10. Testing](../../../docs/competencies.md#10-testing).
  - Test tools by execution model (unit, functional, e2e): Built. Row: "Test tools by execution model (unit,
    functional, e2e)" in [10. Testing](../../../docs/competencies.md#10-testing).
  - Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages, `host-e2e:lhci`: Built. Row:
    "Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages" in
    [9. Performance and cost](../../../docs/competencies.md#9-performance-and-cost).
  - Smoke runs: the `smoke` report folder and a `baseURL` for a running site, used by `host-e2e:smoke`: Built (spec
    013 Phase 5). Row: "Post-deploy smoke test against the live environment" in
    [6. Reliability (SRE)](../../../docs/competencies.md#6-reliability-sre).
  - Post-deploy smoke test against the live environment, through these options: Built; 5 of 5 on the live site in
    T030 (2026-11-13). Row: the same.
  - The Lighthouse gate as part of the required `verify` check: Built (spec 013; `ci.yml` runs it, and the
    `Require CI on main` ruleset requires `verify` since spec 013's merge,
    [ADR 0065](../../../docs/adr/0065-github-actions-ci-and-cd.md)). Row: "PR gate: affected lint, typecheck, unit,
    functional, e2e and Lighthouse, ..." in [5. Cloud, CI and CD](../../../docs/competencies.md#5-cloud-ci-and-cd).
- Planned:
  - An SSE frame reader and a JSON path helper for the e2e projects: the helper, `at()`, is now copied in three
    suites (`platform-chat-e2e`'s `tests/e2e/turns.spec.ts`, `chat-e2e`'s `tests/e2e/scripted-plan.ts` and
    `platform-data-mcp-e2e`'s `tests/e2e/mcp.spec.ts`), and the reader lives in `platform-chat-e2e`'s `turns.spec.ts`
    only (an interface change of this tool): Later, #247, in Batch H (#201). No diagram of its own. Row: "Test tools
    by execution model (unit, functional, e2e)" in [10. Testing](../../../docs/competencies.md#10-testing).

## Terms

- **Lighthouse CI (LHCI):** Google's runner that audits pages with Lighthouse several times and fails on score
  budgets.
- **Test CDN:** the folder `e2e-deploy` fills with published apps and a registry, served locally by `serve-cdn` as the
  real CDN would serve them.
- **CLS, LCP, TBT:** Lighthouse's layout shift, largest paint time, and main-thread blocking time measures.
- **Target size (WCAG 2.5.8):** see [docs/glossary.md](../../../docs/glossary.md); axe-core ships this rule off,
  and `checkA11y` turns it on.
- **Tool call:** a model reply that asks the agent host to run a named tool with arguments, instead of answering
  in text; Ollama sends them in `message.tool_calls`.
- **`baseURL`:** the address Playwright puts in front of a relative path such as `page.goto('/capstone')`.
- **Smoke test:** see [docs/glossary.md](../../../docs/glossary.md).
- **Secret source, secret-name setting, result placeholder (`<result:N>`), migration job, tenant, SSE:** see
  [docs/glossary.md](../../../docs/glossary.md).
- **Testcontainers:** the library that starts and removes Docker containers from test code.
- **Base64url:** a way to write bytes as text with only letters, digits, `-` and `_`, safe in a header, URL or
  environment variable.
- **`resultId`:** the random id the chat service gives each tool result of a turn; a plan names a result by it.
- **`APIRequestContext`, `APIResponse`:** Playwright's HTTP client, which a test gets as `request`, and its reply.
- **SSE frame reader:** test code that splits an event-stream body into its named events.
- More terms: [docs/glossary.md](../../../docs/glossary.md).
