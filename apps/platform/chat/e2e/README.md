# platform-chat-e2e

End-to-end tests of the chat API service (`platform-chat-app`): its build output started as a real process and
called over HTTP, the way CloudFront and the browser call it, on a fresh tenant database with the real data service
and a scripted fake model. The same calls against the live site are part of `host-e2e`'s smoke test.

---

## How the stack is built

[View in Mermaid Chart](https://mermaid.ai/d/e3a21539-a2e4-4411-aafa-1099a3076cf6)

```mermaid
flowchart LR
  NX["Nx platform-chat-e2e:e2e<br/>(apps/platform/chat/e2e)"] --> WP["with-postgres<br/>(tools-test-e2e)"]
  WP --> PG[("PostgreSQL container<br/>database e2e")]
  WP --> SEC["generated secrets as environment variables:<br/>admin password, login passwords, signing key<br/>(tools-test-e2e)"]
  WP --> JOB["install, seed<br/>(platform-db-migrate-app main.js)"]
  JOB --> PG
  WP --> PW["playwright test<br/>(tools-test-e2e createE2EConfig)"]
  PW --> CHAT["chat service :4360, the tests' baseURL<br/>(platform-chat-app main.js)"]
  PW --> MCP["data service :4361<br/>(platform-data-mcp-app main.js)"]
  PW --> FAKE["fake-ollama :4362<br/>(tools-test-e2e)"]
  T["tests/e2e/service.spec.ts, turns.spec.ts<br/>HTTP calls, no browser"] --> CHAT
  T -- "starts and stops" --> RL["second chat service :4363<br/>RATE_LIMIT_BURST=1"]
  CHAT -- signed MCP --> MCP
  CHAT --> FAKE
  CHAT --> PG
  MCP -- fin reader login --> PG
```

The stack is `chat-e2e`'s without the test CDN and the browser (the same stack with both: "How the stack is built" in
[apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built)):

1. The `e2e` script runs `playwright test` inside `with-postgres` (`tools-test-e2e`). It starts a throwaway
   PostgreSQL container and hands the run its secrets as environment variables, never files
   ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)): the admin password in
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

The chat service gets:

- **`DATABASE_URL`:** the admin URL with no password and the database `/e2e` (it sets its own logins).
- **No secret setting:** each service reads its passwords and the signing key (the one the data service checks) from
  those variables under its default secret names.
- **`DATA_MCP_URL`:** `http://127.0.0.1:4361/mcp` (the client signs the URL's path, and the data service answers only
  `/mcp`).
- **`AI_PROVIDER=ollama` and `AI_MODEL=fake-model`:** with `OLLAMA_HOST` the fake model (the Ollama provider's fake
  model, ADR 0088).
- **`AUTH_MODE=local`:** the local sign-in option, with no `OWNER_ID`, so every request acts as its default login
  `local.developer`, the local user `seed` wrote the expenses for.

Run outside the target, the settings throw `<NAME> is not set; run the e2e target, which starts with-postgres`.

The fake model's replies (`fixtures/model-replies.json`): the one prompt has three replies in order, the tool phase's
calls (`query_dataset` for expenses and an `aggregate_dataset` count), an empty reply that ends the tool phase, and
the presentation plan: a `DataTable` of `<result:0>` and a `Card` of `<result:1>`, which `fake-ollama` replaces with
the turn's real result ids.

Any other prompt gets a refusal. `fake-ollama` counts attempts per prompt for as long as it runs, so each turn in the
suite needs its own prompt.

A run needs Docker and leaves nothing behind: the container is removed however it ends, no secret is written to a
file, and the next run starts from a new database with new secrets.

---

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

---

## Targets

| Target | What it does |
|---|---|
| `e2e` | type-checks, builds `platform-chat-app`, `platform-data-mcp-app` and `platform-db-migrate-app`, then runs the Playwright tests inside `with-postgres` (`playwright.config.ts`) |
| `typecheck-e2e`, `lint` | type check and lint of the tests |

`package.json` lists `platform-chat-app` (#127, spec 013 Phase 1), `platform-data-mcp-app` and
`platform-db-migrate-app` (spec 012 Phase 8) as implicit dependencies: the tests run their build output as processes
and never import them, so without the link `nx affected` would skip this suite when one of them changes. E2e targets
run one at a time (`nx.json`, `parallelism: false`), so the three suites share ports 4360 to 4362.

---

## How to run and test

Docker must be running: `with-postgres` stops with `Docker is not running or not reachable: start Docker Desktop and
run the tests again.` otherwise.

```bash
pnpm nx run platform-chat-e2e:lint
pnpm nx run platform-chat-e2e:typecheck-e2e
pnpm nx run platform-chat-e2e:e2e
```

Reports: `dist/reports/apps/platform/chat/e2e/e2e/`.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: ["How the stack is built"](#how-the-stack-is-built) above, the chat
service's "How it fits together" in [apps/platform/chat/app/README.md](../app/README.md) and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

### Implemented

- **[Health endpoint; host survives failing remotes](../../../../docs/competencies.md#health-endpoint-host-survives-failing-remotes):**
  the chat service's health endpoint, called from outside.
- **[Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray](../../../../docs/competencies.md#manual-opentelemetry-spans-and-a-sigv4-signed-otlp-exporter-for-x-ray):**
  a server span per request, continued from and echoed as `traceparent` (spec 013;
  [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md)).
- **[Browser spans relayed through the same-origin chat service](../../../../docs/competencies.md#browser-spans-relayed-through-the-same-origin-chat-service):**
  the relay (`POST /traces`), with payload limits (spec 013).
- **[Chat API with SSE streaming](../../../../docs/competencies.md#chat-api-with-sse-streaming)** and
  **[Agent host with MCP tools over deterministic operations](../../../../docs/competencies.md#agent-host-with-mcp-tools-over-deterministic-operations):**
  end to end, a turn streams progress and one answer whose figures were read from the database through the real data
  service, and the turn is kept (spec 012, #246). Diagram: "How the stack is built".
- **[Rate limiting for the chat routes](../../../../docs/competencies.md#rate-limiting-for-the-chat-routes):** from
  outside, `429` before the request is read, on a server of its own (spec 012, #246).
- **[Secrets never committed and never in a file](../../../../docs/competencies.md#secrets-never-committed-and-never-in-a-file)**
  and **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  the services run with no password in any setting (spec 012, #246), on passwords and a signing key `with-postgres`
  generates into environment variables, read through the `env` secret source, nothing written to a file (#272).
  Diagram: "How the stack is built" (the generated secrets).
- **[Every test kind runs in CI](../../../../docs/competencies.md#every-test-kind-runs-in-ci):** this suite, as part
  of the required `verify` check (spec 013,
  [ADR 0065](../../../../docs/adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)).
- **Picked by `nx affected` whenever a service it runs changes:** the implicit dependencies (#127, spec 013). No item
  of its own; the nearest is
  [PR gate: affected checks, started by hand, a required `verify` status](../../../../docs/competencies.md#pr-gate-affected-checks-started-by-hand-a-required-verify-status).

### Planned

Nothing open for this project.

---

## Terms

- **`with-postgres` & `fake-ollama`:** `tools-test-e2e` bins that wrap a test command around a throwaway PostgreSQL
  container and a scripted stand-in model server ([tools-test-e2e](../../../../tools/test/e2e/README.md#terms)).

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[agent chat architecture](../../../../docs/architecture/agent-chat.md#terms).
