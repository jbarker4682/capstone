# platform-chat-app

The Node service behind the chat page (spec 011). In this spec it is a skeleton: it checks its settings, serves
`GET /health`, logs each request with its request id, and shuts down cleanly. Spec 013 adds tracing: each request
is a server span continued from the browser's `traceparent`, and `POST /traces` relays the browser's own spans. The chat routes, the model calls
(`ollama-lib`), and the data access come in spec 012; the settings for them are already checked at start. The build
is self-contained: `dist/apps/platform/chat/app/main.js` runs with `node` and no install.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/e1433038-f015-4e64-9fe4-800969551907/version/v0.1/edit)

```mermaid
flowchart LR
  entry["main.ts"] --> cliMain["main(args, env)<br/>(cli.ts)"]
  cliMain -->|"any argument"| usage["usage line, exit 1"]
  cliMain --> readConfig["readConfig<br/>(config.ts)"]
  readConfig -->|"invalid settings"| invalid["every error, exit 1"]
  readConfig --> startTracing["startTracing<br/>(platform-shared-telemetry)"]
  startTracing --> serve["serve<br/>(cli.ts)"]
  serve --> owner["ownerFromSetting<br/>(api/owner.ts)"]
  serve --> server["createAppServer<br/>(server.ts)"]
  server --> match["matchRoute<br/>(api/router.ts)"]
  match --> health["GET /health"]
  match --> traces["POST /traces<br/>(api/traces.ts)"]
  traces --> limit["token bucket<br/>(api/rate-limit.ts)"]
  traces -->|"relayedSpan, exportSpans"| exporter["platform-shared-telemetry"]
  server -->|"server span, traceparent echo<br/>(inSpan, platform-shared-tracing)"| span["span per request"]
  server -->|"x-request-id, request log"| logging["platform-shared-logging"]
  serve -->|"SIGTERM / SIGINT"| shutdown["shutdown<br/>(server.ts)"]
  body["readJson<br/>(api/body.ts)"] -.->|"for spec 012 routes"| server
```

## Interface

`node main.js` serves. Any argument prints `usage: node main.js` and exits 1.

| Request | Answer |
|---|---|
| `GET /health` | `200 { "status": "ok" }` |
| `POST /traces` with `{ "spans": [...] }` | `202 { "status": "accepted", "relayed": <n> }`; see below |
| a path no route has | `404 { "error": "not_found" }` |
| a known path with another method | `405 { "error": "invalid_input" }` with an `allow` header |
| a malformed request target | `400 { "error": "invalid_input" }` |
| a handler that throws | `500 { "error": "internal" }`; the reason is logged, not returned |

- Every response carries `x-request-id`: the request's own value, or a new UUID. Everything logged while handling the
  request carries it.
- Every request is a server span named `<METHOD> <route pattern>` (just `<METHOD>` when no route matched), with
  `http.request.method`, `url.path` and `http.response.status_code`. An incoming `traceparent` is continued, and the
  response echoes `traceparent` with this span's id. A 5xx marks the span failed. The request's log lines carry its
  `traceId` and `spanId`. After each request the spans are flushed, so a Lambda instance does not freeze with
  unsent ones.
- No CORS headers: the browser reaches the service on its own origin through a gateway route.
- On `SIGTERM` or `SIGINT` it stops accepting, lets requests in flight finish, and exits 0; if
  `SHUTDOWN_TIMEOUT_MS` passes first, it closes the connections and exits 1.

### `POST /traces`

The browser's finished spans, relayed to X-Ray through this same-origin service, so the browser holds no AWS
credentials (spec 013 contracts/aws-infra-and-cli.md 4.3).

- Body: 1 to 50 spans, each `traceId` (32 hex), `spanId` (16 hex), optional `parentSpanId`, `name` (1 to 128
  characters), `startTimeUnixNano` and `endTimeUnixNano` as decimal strings (a JSON number loses digits past 2^53),
  end not before start, and optional `attributes`: at most 64, keys up to 64 characters, values a string up to 512
  characters, a number or a boolean.
- The browser is not trusted: any `capstone.*` attribute it sent is dropped and `capstone.source: browser-untrusted`
  is added. The spans go out under the service name `capstone-browser`.
- `400 { "error": "invalid_trace_payload" }` for an invalid body, `413 { "error": "payload_too_large" }` over 64 KiB,
  `429 { "error": "rate_limit_exceeded" }` past 60 a minute (a token bucket per process, bursts of 10).
- `x-amz-content-sha256` is not checked here: in AWS the Function URL's IAM auth checks the signed body hash first.

Ready for spec 012's routes: `matchRoute` matches a method and a path with `:name` segments (e.g.
`/turns/:id/refresh`); `readJson` reads a JSON body up to 64 KiB (413 above it) and validates it with a zod schema
(400 `invalid_input` with `fieldErrors`); `ownerFromSetting` is the one place a request gets its owner.

## Settings

All missing or invalid settings are reported at once, and the service exits 1 before listening.

| Variable | Default | Rule |
|---|---|---|
| `PORT` | 3000 | integer from 1 to 65535 |
| `SHUTDOWN_TIMEOUT_MS` | 10000 | integer, 0 or more |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, or `error` |
| `DATABASE_URL` | required | `postgres:` or `postgresql:` URL; its value never appears in an error |
| `OLLAMA_HOST` | required | `http:` or `https:` URL |
| `OLLAMA_MODEL` | `qwen3.6:27b` | a model name |
| `MODEL_TIMEOUT_MS` | 120000 | integer, 1 or more |
| `PROMPT_MAX_LENGTH` | 2000 | integer, 1 or more |
| `TABLE_ROW_LIMIT` | 200 | integer, 1 or more |
| `OWNER_ID` | `local` | not empty |
| `CURRENCY` | `USD` | an ISO 4217 code the runtime knows |

`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `AWS_REGION` turn on sending spans to X-Ray (`platform-shared-telemetry`);
an endpoint without a region stops the start with exit 1. Unset, spans are made but sent nowhere, and `/traces`
accepts and drops them.

No `*_PASSWORD_FILE` setting. The service connects to neither the database nor the model in this spec, so
`DATABASE_URL` and `OLLAMA_HOST` are only checked. Spec 012 replaces `DATABASE_URL` and `OWNER_ID`.

## On AWS Lambda

`capstone-demo-chat-api` (spec 013 contract AWS 1.1) runs the build output behind the Lambda Web Adapter layer. The
handler is `run.sh` (`#!/bin/sh` then `exec node main.js`, committed as mode 755), which `build.config.ts`
`files: ['run.sh']` copies beside `main.js`; `tools-build` keeps its mode. The adapter starts it, forwards each
request to port 3000, strips the `/api/chat` prefix CloudFront adds (`AWS_LWA_REMOVE_BASE_PATH`), and waits for
`/health` before the first request. `DATABASE_URL` and `OLLAMA_HOST` hold placeholders there
(`postgres://unused@127.0.0.1:1/unused`, `http://127.0.0.1:1`): the function serves only `/health` and
`POST /traces` in spec 013, which use neither; spec 012 sets the real ones.

## Migrations

The service has no migrations and no `migrate` command: both were removed in spec 011 (T041), so no running service
holds a migration login. Its tables moved to the `fin` domain, and spec 012 adds a `chat` schema.

- Migrations live in each domain library: `libs/platform/shared/iam-data/migrations/` and
  `libs/platform/shared/fin-data/migrations/`.
- The migration job `platform-db-migrate-app` applies them (`node main.js migrate`, or `install` to bootstrap a
  tenant first). Its build copies each domain's folder to `migrations/<domain>` beside its `main.js`.

## Run and test

```bash
pnpm nx run platform-chat-app:build            # dist/apps/platform/chat/app/
DATABASE_URL=postgres://e2e@127.0.0.1:1/e2e OLLAMA_HOST=http://127.0.0.1:1 \
  node dist/apps/platform/chat/app/main.js     # nothing listens on these; nothing connects to them yet
curl http://localhost:3000/health

pnpm nx run platform-chat-app:lint
pnpm nx run platform-chat-app:typecheck
pnpm nx run platform-chat-app:typecheck-unit
pnpm nx run platform-chat-app:unit             # src/tests/ and src/api/tests/ (spans from tools-observability)
pnpm nx run platform-chat-e2e:e2e              # builds first; the built service on port 4360
```

The e2e project (`apps/platform/chat/e2e`) checks `/health` with an echoed `x-request-id` and a continued
`traceparent`, `POST /traces` (202, 400, 413), and that an invalid `PORT` stops the start with exit 1 and names the
setting. The 429 case is a unit test: a burst in e2e would rate-limit the other tests on the shared server.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md) (hosting behind CloudFront and OAC),
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (tracing and the browser relay).

- Implemented:
  - Node HTTP service with health check and typed config: Built.
  - A server span per request, continued from and echoed as `traceparent`: Built.
  - Browser spans relayed to X-Ray through the same origin, rate-limited (token bucket): Built.
  - Ready for Lambda behind the web adapter (`run.sh`, placeholder settings): Built (spec 013 Phase 4).
  - Deployed on Lambda behind CloudFront, traces seen in Transaction Search: Built; in T030 (2026-11-13) the smoke
    test's trace `46421fc5f6b1b31cfaecd86d57861f2c` showed `GET /health` and the relayed browser span in `aws/spans`
    and in the function's log lines.
- Planned:
  - Chat API with SSE streaming, rate limiting for the chat routes: 12-1, spec 012.

## Terms

- **Token bucket, `traceparent`, span, span kind, semantic conventions, SigV4:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Function URL:** see "Lambda Function URL" in the glossary.
- **Lambda Web Adapter (LWA):** see the glossary; it runs an ordinary HTTP server as a Lambda function.
