# platform-chat-app

The Node service behind the chat page (spec 011). In this spec it is a skeleton: it checks its settings, serves
`GET /health`, logs each request with its request id, and shuts down cleanly. The chat routes, the model calls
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
  readConfig --> serve["serve<br/>(cli.ts)"]
  serve --> owner["ownerFromSetting<br/>(api/owner.ts)"]
  serve --> server["createAppServer<br/>(server.ts)"]
  server --> match["matchRoute<br/>(api/router.ts)"]
  match --> health["GET /health"]
  server -->|"x-request-id, request log"| logging["platform-shared-logging"]
  serve -->|"SIGTERM / SIGINT"| shutdown["shutdown<br/>(server.ts)"]
  body["readJson<br/>(api/body.ts)"] -.->|"for spec 012 routes"| server
```

## Interface

`node main.js` serves. Any argument prints `usage: node main.js` and exits 1.

| Request | Answer |
|---|---|
| `GET /health` | `200 { "status": "ok" }` |
| a path no route has | `404 { "error": "not_found" }` |
| a known path with another method | `405 { "error": "invalid_input" }` with an `allow` header |
| a malformed request target | `400 { "error": "invalid_input" }` |
| a handler that throws | `500 { "error": "internal" }`; the reason is logged, not returned |

- Every response carries `x-request-id`: the request's own value, or a new UUID. Everything logged while handling the
  request carries it.
- No CORS headers: the browser reaches the service on its own origin through a gateway route.
- On `SIGTERM` or `SIGINT` it stops accepting, lets requests in flight finish, and exits 0; if
  `SHUTDOWN_TIMEOUT_MS` passes first, it closes the connections and exits 1.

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

No `*_PASSWORD_FILE` setting. The service connects to neither the database nor the model in this spec, so
`DATABASE_URL` and `OLLAMA_HOST` are only checked. Spec 012 replaces `DATABASE_URL` and `OWNER_ID`.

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
pnpm nx run platform-chat-app:unit             # src/tests/ and src/api/tests/
pnpm nx run platform-chat-e2e:e2e              # builds first; the built service on port 4360
```

The e2e project (`apps/platform/chat/e2e`) checks `/health` with an echoed `x-request-id`, and that an invalid `PORT`
stops the start with exit 1 and names the setting.
