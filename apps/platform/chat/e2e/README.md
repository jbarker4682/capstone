# platform-chat-e2e

End-to-end tests of the chat API service (`platform-chat-app`): its build output started as a real process and
called over HTTP, the way CloudFront and the browser call it, on a fresh tenant database with the real data service
and a scripted fake model. The same calls against the live site are part of `host-e2e`'s smoke test.

## How the stack is built

The stack is `chat-e2e`'s without the test CDN and the browser (diagram: "How the stack is built" in
[apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built)):

1. The `e2e` script runs `playwright test` inside `with-postgres` (`tools-test-e2e`). It starts a throwaway
   PostgreSQL container and hands the run its secrets as environment variables, never files
   ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)): the admin password in
   `POSTGRES_ADMIN_PASSWORD` (`--admin-password-env`), and a new random value for each login's password
   (`LOCAL_DB_MIGRATOR_PASSWORD` to `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD`) and for the signing key
   (`INTERNAL_CONTEXT_SECRET_CURRENT`), one `--secret-env` each, with `SECRET_SOURCE=env`.
2. Two `--setup` steps run the migration job's build output (`dist/apps/platform/db-migrate/app/main.js`) in
   order: `install` (with `TENANT=e2e`, set through `env` since the steps run without a shell) bootstraps the tenant
   database with those passwords and runs every domain's migrations; `seed` writes the local user's sample expenses.
3. Playwright starts the servers (`playwright.config.ts`, settings in `tests/e2e/service-settings.ts`), each from its
   build output with the settings production passes:

| Port | Server | Ready when |
|---|---|---|
| 4360 | the chat service, the first server and the tests' `baseURL` | `/health` answers |
| 4361 | the data service (`platform-data-mcp-app`), on the tenant's fin reader login | `/health` answers |
| 4362 | `fake-ollama --replies fixtures/model-replies.json` | `/` answers |
| 4363 | a second chat service the rate-limit test starts and stops itself | `/health` answers |

The chat service gets `DATABASE_URL` as the admin URL with no password and the database `/e2e` (it sets its own
logins); no secret setting, since each service reads its passwords and the signing key (the one the data service
checks) from those variables under its default secret names; `DATA_MCP_URL`
`http://127.0.0.1:4361/mcp` (the client signs the URL's path, and the data service answers only `/mcp`); and
`AI_PROVIDER=ollama` and `AI_MODEL=fake-model` with `OLLAMA_HOST` the fake model (the Ollama provider's fake model,
ADR 0088); and `AUTH_MODE=local`, the local sign-in option, with no `OWNER_ID`, so every request acts as its default
login `local.developer`, the local user `seed` wrote the expenses for. Run outside the target, the settings throw
`<NAME> is not set; run the e2e target, which starts with-postgres`.

The fake model's replies (`fixtures/model-replies.json`): the one prompt has three replies in order, the tool phase's
calls (`query_dataset` for expenses and an `aggregate_dataset` count), an empty reply that ends the tool phase, and
the presentation plan: a `DataTable` of `<result:0>` and a `Card` of `<result:1>`, which `fake-ollama` replaces with
the turn's real result ids. Any other prompt gets a refusal. `fake-ollama` counts attempts per prompt for as long as
it runs, so each turn in the suite needs its own prompt.

A run needs Docker and leaves nothing behind: the container is removed however it ends, no secret is written to a
file, and the next run starts from a new database with new secrets.

## What it checks

`tests/e2e/service.spec.ts`:

1. `GET /health` answers and echoes `x-request-id`.
2. The service refuses to start with an invalid `PORT` and names the setting.
3. A request's `traceparent` is continued and echoed with the service's own span id (spec 013 FR-017).
4. `POST /traces` relays browser spans: 202 with the count, 400 for an invalid payload, 413 over 64 KiB (spec 013
   contracts/aws-infra-and-cli.md 4.3).

`tests/e2e/turns.spec.ts` (spec 012 T033):

5. `POST /turns` answers `text/event-stream`: `progress` events, then one `answer` (spec 012 contracts/http-api.md).
   The answer's table counts more than 0 rows and its card's one value is that same count, both read from the
   database through the data service. `GET /conversations/:id` then lists the turn as answered.
6. Rate limit: a second chat service on port 4363 with `RATE_LIMIT_BURST=1` answers a blank prompt `400 { error:
   'invalid_prompt' }`, which spends its one token, and the next request `429 { error: 'rate_limit_exceeded' }`: the
   limit is checked before the request is read. It runs on its own server because a burst on the shared one would
   limit the other tests.

## Targets

| Target | What it does |
|---|---|
| `e2e` | type-checks, builds `platform-chat-app`, `platform-data-mcp-app` and `platform-db-migrate-app`, then runs the Playwright tests inside `with-postgres` (`playwright.config.ts`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `platform-chat-app` (#127, spec 013 Phase 1), `platform-data-mcp-app` and
`platform-db-migrate-app` (spec 012 Phase 8) as implicit dependencies: the tests run their build output as processes
and never import them, so without the link `nx affected` would skip this suite when one of them changes. E2e targets
run one at a time (`nx.json`, `parallelism: false`), so the three suites share ports 4360 to 4362.

## How to run and test

Docker must be running: `with-postgres` stops with `Docker is not running or not reachable: start Docker Desktop and
run the tests again.` otherwise.

```bash
pnpm nx run platform-chat-e2e:lint
pnpm nx run platform-chat-e2e:typecheck-e2e
pnpm nx run platform-chat-e2e:e2e
```

Reports: `dist/reports/apps/platform/chat/e2e/e2e/`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: "How the stack is built" in
[apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built) (this suite's stack
without the CDN and browser), the chat service's "How it fits together" in
[apps/platform/chat/app/README.md](../app/README.md) and the overview in that file.

- Implemented:
  - Health endpoint: Built. Row: "Health endpoint; host survives failing remotes" in
    [6. Reliability (SRE)](../../../../docs/competencies.md#6-reliability-sre).
  - A server span per request, continued from and echoed as `traceparent`: Built (spec 013;
    [ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md)). Row: "Manual OpenTelemetry
    spans (HTTP server, SQL, model) ..." in [7. Observability](../../../../docs/competencies.md#7-observability).
  - Browser spans relayed through the same-origin chat service, with payload limits: Built (spec 013). Row: "Browser
    spans relayed through the same-origin chat service (`POST /traces`)" in
    [7. Observability](../../../../docs/competencies.md#7-observability).
  - Chat API with SSE streaming, end to end: a turn streams progress and one answer whose figures were read from the
    database through the real data service, and the turn is kept: 12-1, spec 012 T033, Phase 8 (#246), on the spec
    branch. Diagram: chat-e2e's "How the stack is built". Rows: "Chat API with SSE streaming" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api); "Agent host with MCP tools over
    deterministic operations" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture).
  - Rate limiting for the chat routes, from outside: `429` before the request is read, on a server of its own: Built,
    spec 012 T033, Phase 8 (#246), on the spec branch. Row: "Rate limiting for the chat routes" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api).
  - The services run with no password in any setting: Built, spec 012 Phase 8 (#246); since #272 commit 4 on
    passwords and a signing key `with-postgres` generates into environment variables, read through the `env` secret
    source, nothing written to a file. Diagram: chat-e2e's "How the stack is built" (the generated secrets). Rows:
    "Secrets never committed and never in a file" (Built) and "Secrets read through one injected secret source"
    (12-1) in [8. Security](../../../../docs/competencies.md#8-security).
  - Picked by `nx affected` whenever a service it runs changes (implicit dependencies, #127): Built (spec 013
    Phase 1). No row of its own; the nearest is "PR gate: affected lint, typecheck, unit, functional, e2e and
    Lighthouse" in [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd).
  - Every test kind runs in CI, as part of the required `verify` check: Built (spec 013; required since spec 013's
    merge, [ADR 0065](../../../../docs/adr/0065-github-actions-ci-and-cd.md)). Row: "Every test kind runs in CI" in
    [10. Testing](../../../../docs/competencies.md#10-testing).
- Planned: nothing open for this project. The two rows above still at 12-1 ("Chat API with SSE streaming" and
  "Agent host with MCP tools over deterministic operations") wait on the deploy workflow putting spec 012's stack on
  AWS (Amazon Web Services) after the merge, not on this suite.

## Terms

- **`x-request-id`:** the response header carrying the id the service gave this request, for finding its log lines.
- **`AI_PROVIDER`, `AI_MODEL`:** the chat service's settings that pick the provider, then one of its models; here the
  Ollama provider's fake model ([ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md)).
- **`AUTH_MODE`, the `local` option:** the chat service's setting that picks how it learns who is calling; `local`
  has no sign-in and acts as the login `OWNER_ID` names (default `local.developer`), looked up like a signed-in
  person (see the chat service's [Sign-in and session](../app/README.md#sign-in-and-session)).
- **Implicit dependency:** a project-graph link declared in `package.json` `nx.implicitDependencies`, for a link no
  import shows.
- **E2e (end-to-end) test:** a test that drives a built app the way a user or caller does, from outside.
- **Docker:** the program that runs containers; `with-postgres` starts the PostgreSQL container through it.
- **`with-postgres`, `fake-ollama`:** `tools-test-e2e` bins: the throwaway database around a command, and the
  stand-in model that answers from a replies file; see `tools/test/e2e/README.md`.
- **`baseURL`:** the address Playwright puts in front of a relative path such as `request.get('/health')`.
- **Tool phase, presentation plan:** the agent loop's first phase, in which the model calls the data tools, and the
  answer it writes after (glossary: "Agent loop", "Presentation plan").
- **`RATE_LIMIT_BURST`:** how many requests one token bucket holds before it refuses.
- **Span, `traceparent`, affected, PR gate, SSE, token bucket, secret source, secret-name setting, result placeholder
  (`<result:N>`), migration job, tenant, tenant login, signed internal context:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Deploy workflow (`deploy.yml`), Lighthouse CI:** see the glossary.
