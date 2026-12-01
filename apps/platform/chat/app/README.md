# platform-chat-app

The Node service behind the chat page (spec 011). It checks its settings, serves `GET /health`, logs each request
with its request id, and shuts down cleanly. Spec 013 adds tracing: each request is a server span continued from the
browser's `traceparent`, and `POST /traces` relays the browser's own spans. Spec 012 Phase 3 (T014, #216) adds the
agent host: `POST /turns` streams one turn as SSE (server-sent events), runs the two-phase agent loop against the
configured model (`createModel`, `src/model.ts`) and `platform-data-mcp-app`'s tools over MCP (Model Context Protocol),
builds the answer as A2UI messages, and writes the turn and its audit rows in one transaction. Phase 4 (T017, T018,
#217) adds the user path for writes: an answer can hold an expense `Form`, and `POST /actions` saves what it sends, then
replays the turn's reads, so the answer's table and card update without a model call. Phase 5 (T021, #218) adds
conversation history: list, reopen and delete conversations, flag a saved answer as stale when its data changed,
`POST /turns/:id/refresh` to read it again without the model, and one expense's edit history. Phase 7 (T030-T032a,
#221) adds Amazon Bedrock as a model provider (`MODEL_PROVIDER=bedrock`; since #272 `AI_PROVIDER=bedrock`, ADR 0088), a versioned eval set that replays a real
model's recorded replies through the real turn route, per-hop trace tests, and what the service needs on AWS: secrets
read by name (since #272 through the secret source, never from files,
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)), and SigV4 signing for the data service's
`AWS_IAM` Function URL. The AWS side is built and unit-tested in `tools-infra`, not deployed. Phase 4a (#222) makes the Form path
work for any dataset: `cli.ts` is the composition point, the only module that names a domain, and hands the routes
the datasets, the actions they publish and their readers (since #328, also their columns' messages); the answer is built through chat's catalog registry; a
Form's submit runs its action and a turn event in one unit of work on the orchestrator login; refusals are message
descriptors; and the model reads result shapes only. Spec 014 Phase 3 (#308) adds sign-in: every route except a short
public list needs a caller, the signed-in person the request acts as, which the sign-in option `AUTH_MODE` picks
resolves (`cognito` from the session cookie on AWS, `local` from the person cookie, else `OWNER_ID`, locally and in
tests); `GET /me` returns the caller, and data calls are signed with the caller's user and role. Since #335 the `local`
option lists the active personas (`GET /people`) and switches between them (`POST` and `DELETE /session`), so a local
run can act as any of them without a restart. The build is self-contained:
`dist/apps/platform/chat/app/main.js` runs with `node` and no install.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/e1433038-f015-4e64-9fe4-800969551907/version/v0.1/edit)

```mermaid
flowchart LR
  entry["main.ts"] --> cliMain["main(args, env)<br/>(cli.ts)"]
  cliMain -->|"any argument"| usage["usage line, exit 1"]
  cliMain --> ssm["readSecretSource<br/>(platform-shared-secrets)"]
  ssm -->|"SECRET_SOURCE not a registry key"| ssmFail["reported with the settings' errors, exit 1"]
  ssm --> readConfig["readConfig<br/>(config.ts)"]
  readConfig -->|"invalid settings"| invalid["every error, exit 1"]
  readConfig -->|"DATA_MCP_AUTH=aws_iam, no AWS_REGION"| noRegion["exit 1"]
  readConfig -->|"DATA_MCP_AUTH=aws_iam"| sigv4["sigv4Fetch, service lambda<br/>(platform-shared-telemetry)"]
  readConfig --> startTracing["startTracing<br/>(platform-shared-telemetry)"]
  startTracing --> serve["serve<br/>(cli.ts)"]
  sigv4 -.->|"MCP client fetch"| serve
  serve --> auth["the sign-in option AUTH_MODE picks<br/>(cli.ts AUTH_OPTIONS, auth/select-auth.ts)"]
  server -->|"resolveCaller, deny by default"| auth
  serve --> compose["chatRoutes: the composition point<br/>(cli.ts: finDatasets, publishedActions,<br/>audit + fin default messages,<br/>recordHistory, changesSince handed in)"]
  compose -->|"routes on any datasets"| server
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

One turn, from the page's `POST /turns` to its last event:

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/4c39581a-9ebc-4e0f-9f44-f41f91560bb9/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant page as chat-page<br/>(turn-client.ts)
  participant turns as POST /turns<br/>(api/turns.ts, api/sse.ts)
  participant agent as runTurn<br/>(agent/run-turn.ts)
  participant model as model client<br/>(AI_PROVIDER, AI_MODEL)
  participant mcp as platform-data-mcp-app<br/>(signed MCP client, agent/data-tools.ts)
  participant view as buildSurface<br/>(a2ui/build-surface.ts)
  participant db as chat_wrtr_lgn pool<br/>(recordTurn, platform-shared-chat-data)
  page->>turns: prompt, optional conversationId
  alt blank or too long prompt
    turns-->>page: 400 invalid_prompt, nothing written
  else unknown conversationId
    turns-->>page: 404 not_found
  else accepted
    turns-->>page: 200 text/event-stream, then a ping comment every 15 s
    turns->>agent: prompt, AGENT_MAX_STEPS, signal (MODEL_TIMEOUT_MS or client gone)
    agent->>mcp: tools/list, signed for the user and the turn trace
    loop Phase 1, up to AGENT_MAX_STEPS model calls
      agent-->>page: progress thinking (through turns)
      agent->>model: messages and tool definitions, no format
      model-->>agent: tool calls, or none (Phase 1 ends)
      agent-->>page: progress querying_data
      agent->>mcp: tools/call query_dataset or aggregate_dataset (signed POST /mcp)
      mcp-->>agent: full result for the service, its shape only for the model, or a refusal the model can correct
    end
    agent-->>page: progress validating_view
    loop Phase 2, at most 2 attempts
      agent->>model: presentation plan JSON Schema as the format, no tools
      model-->>agent: presentation plan
      agent->>view: plan, this turn's tool results and the published actions
      view-->>agent: A2UI v0.9.1 messages checked against the catalog, or issues (retry)
    end
    agent-->>turns: status, steps, tool calls, results, messages
    turns->>db: one transaction, conversation, turn, agent_steps, tool_calls, turn_results
    db-->>turns: committed, conversation summary
    turns-->>page: event answer when answered, else event error
  end
```

## Interface

`node main.js` serves. Any argument prints `usage: node main.js` and exits 1.

| Request | Answer |
|---|---|
| `GET /health` | `200 { "status": "ok" }` |
| `POST /traces` with `{ "spans": [...] }` | `202 { "status": "accepted", "relayed": <n> }`; see below |
| `POST /session` with `{ "code", "codeVerifier", "redirectUri" }` (`cognito`) or `{ "login" }` (`local`) | `204` with the option's cookie: the session cookie under `cognito`, the person cookie under `local`; see Sign-in and session below |
| `DELETE /session` | `204` with the option's cookie cleared; see below |
| `GET /people` | `200 { "people": [{ "login", "firstName", "lastName", "title" }] }`, the active persons by login (`peopleResponse`); `local` only, an unknown path under `cognito`; see below |
| `GET /me` | `200 { "userId", "login", "firstName", "lastName", "role", "title" }`, the caller (`meResponse`) |
| `POST /turns` with `{ "prompt": "...", "conversationId"?: "<uuid>" }` | `200` event stream; see below |
| `POST /actions` with `{ "action": { "name": "<published action>", "kind": "submit" \| "cancel", ... } }` | `200 { "messages": [...] }`; see below |
| `GET /conversations` | `200 { "conversations": [...] }`, most recent first; see below |
| `GET /conversations/:id` | `200 { "conversation", "turns": [...] }` with each turn's saved messages, `asOf` and `stale`; see below |
| `DELETE /conversations/:id` | `204`, a soft delete; see below |
| `POST /turns/:id/refresh` | `200 { "turn": {...} }` with fresh messages; see below |
| `GET /datasets/:historySource/rows/:ref/history` | `200 { "events": [...] }`, oldest first; see below |
| any request but the public routes (four under `cognito`, five under `local`), with no caller | `401 { "error": "unauthorized" }`, or `503 { "error": "unavailable" }` when the check cannot run; see Sign-in and session below |
| a path no route has, with a caller | `404 { "error": "not_found" }` |
| a known path with another method, with a caller | `405 { "error": "invalid_input" }` with an `allow` header |
| a malformed request target | `400 { "error": "invalid_input" }` |
| a limited route over its limit | `429 { "error": "rate_limit_exceeded" }`; see Rate limits and failure logging below |
| a handler that throws | `500 { "error": "internal" }`; its failure fields and trace id are logged, never its message |

- Every response carries `x-request-id`: the request's own value, or a new UUID. Everything logged while handling the
  request carries it.
- Every request is a server span named `<METHOD> <route pattern>` (just `<METHOD>` when no route matched), with
  `http.request.method`, `url.path` and `http.response.status_code`. An incoming `traceparent` is continued, and the
  response echoes `traceparent` with this span's id. A 5xx marks the span failed. The request's log lines carry its
  `traceId` and `spanId`. After each request the spans are flushed, so a Lambda instance does not freeze with
  unsent ones.
- No CORS headers: the browser reaches the service on its own origin through a gateway route.
- The chat page sends `traceparent` (its `chat.turn.submit` or `chat.action.submit` span) on `POST /turns` and
  `POST /actions`, so the turn joins the browser's trace, and `x-amz-content-sha256` (the hex SHA-256 of the exact
  body) on `POST /turns`, `/actions`, `/traces` and Refresh, none on `DELETE` (`chat-page`, `web-shared-telemetry`
  `bodyHash`). CloudFront's origin access control needs the hash to sign a POST to the `AWS_IAM` Function URL
  ([ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md)); this service does not check it, since IAM auth checks
  the signed hash before the request reaches it.
- On `SIGTERM` or `SIGINT` it stops accepting, lets requests in flight finish, and exits 0; if
  `SHUTDOWN_TIMEOUT_MS` passes first, it closes the connections and exits 1.

### Sign-in and session

Spec 014 Phase 3 (#308): who a request acts as. The diagram shows the `cognito` option, the one the demo stack picks.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/09275b2e-6b14-497f-b86b-d1fff2574686/version/v0.1/edit)

```mermaid
---
title: "[Backend - Chat Service] Session and request auth · spec-014"
---
sequenceDiagram
  autonumber
  participant B as Browser (host page)
  participant CF as CloudFront /api/chat/*
  participant S as platform-chat-app server.ts
  participant A as cognito option (src/auth/cognito)
  participant T as Cognito token endpoint
  participant K as Cognito keys (JWKS)
  participant DB as PostgreSQL, fin_rdr_lgn
  B->>CF: POST /api/chat/session with code, codeVerifier, redirectUri, Origin
  CF->>S: POST /session (OAC overwrites Authorization)
  S->>A: public route, no caller needed
  A->>A: Origin equals the origin of COGNITO_REDIRECT_URI and redirectUri equals it, else 401
  A->>T: grant_type authorization_code, client_id, code, code_verifier, redirect_uri
  T-->>A: access_token and expires_in, id and refresh tokens dropped
  A->>K: keys, cached after the first fetch
  A->>A: signature, iss, exp, token_use access, client_id, scope has openid
  A->>DB: active person by the token's username
  DB-->>A: userId, names, role key, title
  A-->>B: 204 and Set-Cookie capstone_demo_session, HttpOnly, Secure, SameSite Strict, Path /api/chat, Max-Age expires_in
  Note over B,DB: Later, any protected request
  B->>CF: GET /api/chat/conversations with the cookie
  CF->>S: GET /conversations
  S->>A: resolve the caller from the cookie only, Authorization ignored
  A->>K: check the token, cached keys
  A->>DB: active person by login
  alt token or identity refused
    S-->>B: 401 unauthorized, logged with traceId, route, reason, login
  else keys, token endpoint, database or settings out of reach
    S-->>B: 503 unavailable, logged the same way
  else caller resolved
    S->>S: Cache-Control private, no-store, handler gets the caller
    S-->>B: 200, data calls signed with the caller's userId and role
  end
```

- **Deny by default** (`server.ts`): only the public allow-list, `GET /health`, `POST /traces`, `POST /session` and
  `DELETE /session` (and under `local` also `GET /people`), runs without a caller. Every other request, an unknown path or a wrong method included, is
  resolved first, so without a caller it gets `401` (or `503`) and learns nothing about which routes exist; it never
  reaches a handler, the model or business data. A refusal answers `Cache-Control: no-store`; every response to a
  caller answers `Cache-Control: private, no-store`, so neither CloudFront nor the browser keeps a copy.
- **The sign-in option** (`src/auth/`): `AuthStrategy` (`auth-strategy.ts`) is the interface the server knows: it
  resolves a request's caller and lists the option's own public routes. `AUTH_MODE` picks the option from
  `AUTH_OPTIONS` in `cli.ts`, the composition module and the only module that names one (`select-auth.ts` derives
  the allowed values from its keys). Each option owns its settings, its library calls and its routes:
  - `cognito` (`src/auth/cognito/`): the caller comes only from the `capstone_demo_session` cookie's access token; an
    `Authorization` header is ignored (CloudFront's origin access control overwrites it anyway). The token is checked
    with `aws-jwt-verify` against the pool `COGNITO_USER_POOL_ID` names: signature, issuer (from the pool id), expiry,
    `token_use: access`, `client_id`, and a `scope` that holds `openid` (a token from a direct SDK password sign-in
    has no `scope` and is refused). The keys are fetched once and cached (5 s timeout); a token naming an unknown key
    waits out the library's penalty box before the keys are fetched again.
  - `local` (`src/auth/local/`, never deployed: the demo stack picks `cognito`): a request acts as the login the
    person cookie `capstone_local_person` names, else the login `OWNER_ID` names (default `local.developer`). Either
    way the login goes through the same active-person lookup as a signed-in session (below), so a cookie naming no
    active person (a system user's login, say) is `401`, not trusted; a cookie value that breaks the login rule
    names nobody, and the request acts as `OWNER_ID`. Its three public routes (`person-routes.ts`, #335) let the
    host's name menu switch the persona without a restart, and each answers `Cache-Control: no-store`, since who is
    active and who is chosen change:
    - `GET /people`: `200 { "people": [{ "login", "firstName", "lastName", "title" }] }` (`peopleResponse`), every
      active person ordered by login (`listPeople`), with no user id or role; a failed lookup is
      `503 { "error": "unavailable" }`, logged by its failure fields only.
    - `POST /session` with `{ "login" }` (`localSessionRequest`; any other body is `400 invalid_input`): a login that
      breaks the login rule is `401` without a lookup; one that names no active person is `401`, and a failed lookup
      `503`; otherwise `204` with `Set-Cookie: capstone_local_person=<login>; HttpOnly; SameSite=Strict; Path=/api/chat`.
      A refusal sets no cookie.
    - `DELETE /session`: always `204` with the cookie cleared (the same name, path and attributes, empty, `Max-Age=0`),
      whatever it holds, so later requests act as `OWNER_ID` again. The host calls it when a request is refused.

    The person cookie (`person-cookie.ts`): `HttpOnly` keeps it from the page's scripts, `SameSite=Strict` from other
    sites' pages, and `Path=/api/chat` sends it only to the chat API (the local CDN forwards `/api/chat` and removes
    the prefix before the service sees the request). It has no `Max-Age`, so it lasts the browser session. It has no
    `Secure`: local runs are plain `http`, and Safari does not treat `http://localhost` as a secure origin, so it would
    drop a `Secure` cookie; the demo's `cognito` cookie is always `Secure`. Both options read their cookie through one
    reader, `src/auth/cookie-value.ts`.
- **The caller** (`find-person.ts`): both options end with the same lookup of an active person by login, on the
  read-only `fin_rdr_lgn` pool (its `iam` column grants come from `LOGIN_READS`): a person (not a system user) whose
  user, profile and title are not soft-deleted, whose names are filled, and whose role has access in fin
  (`roleAccessOf`, so no role is named). The caller is `userId`, `login`, `firstName`, `lastName`, `role` (the role
  key) and `title`. A login with no active person is `401`; a failed lookup is `503`, so an outage never signs anyone
  out. Every route acts as the caller, and each data call is signed with the caller's `userId` and `role`. The `local`
  option's person list (`listPeople`) and this lookup (`findPerson`) run one query (`activePeople`), so the list and
  the sign-in check never disagree on who is active. The list is ordered by login, which `LOGIN_READS` grants and
  which is unique; `created_at` is neither granted nor distinct (the seeded personas share one insert's time).
- **`POST /session`** (`session-routes.ts`, `token-exchange.ts`, `session-cookie.ts`): the `Origin` header must equal
  the origin of `COGNITO_REDIRECT_URI` and the body's `redirectUri` must equal it exactly (`401` otherwise, with the
  token endpoint never called). The code and its PKCE verifier are traded at `COGNITO_DOMAIN`'s `/oauth2/token`
  (5 s timeout): a `400` there is `401`, any other failure `503`. The access token is checked and its `username`
  resolved like any request's; only then the answer is `204` with
  `Set-Cookie: capstone_demo_session=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/chat; Max-Age=<expires_in>`.
  The id and refresh tokens are dropped. A refusal sets no cookie. The route has its own rate-limit bucket, shared by
  all anonymous callers.
- **`DELETE /session`:** always `204` with the cookie cleared, whatever the cookie holds (expired, tampered, none).
- **Settings out of reach:** with `AUTH_MODE=cognito` and any `COGNITO_*` setting missing or invalid, the service
  still starts (health and the trace relay need none of them), logs one error naming the settings, never their
  values, and answers `503` (`settings`) on every protected route and on `POST /session`.
- **Logs**, never a token, a cookie or an `Authorization` value:

| Line | Level | Fields |
|---|---|---|
| `auth refused` | warn | `traceId`, `route`, `status`, `reason`, `login` when known |
| `session refused` | warn | `traceId`, `route` (`POST /session`), `status`, `reason`, `login` when known |
| `session started` | info | `traceId`, `route`, `login`, `expiresIn` |
| `session ended` | info | `traceId`, `route` (`DELETE /session`), `login` when the cookie still verified |
| `sign-in settings missing or invalid` | error | `settings`: the names |
| `person lookup failed` | warn | `login`, `errorName`, `errorCode`, `constraintName` |
| `local person refused` | warn | `traceId`, `route` (`POST /session`), `status`, `reason`, `login` when it fits the login rule (`local`) |
| `local person chosen` | info | `traceId`, `route`, `login` (`local`) |
| `local person cleared` | info | `traceId`, `route` (`DELETE /session`), `login` when the cookie's value fits the login rule (`local`) |
| `person list failed` | warn | `traceId`, `route` (`GET /people`), `errorName`, `errorCode`, `constraintName` (`local`) |

The reasons: `no_session`, `expired`, `scope`, `token_use`, `client_id`, `issuer`, `invalid_token`,
`no_active_person`, `origin`, `redirect_uri`, `code_refused`, `keys_unreachable`, `token_endpoint`, `lookup_failed`,
`settings` and, under `local`, `login_rule`.

The host page's own sign-in (`cognito`: Managed Login with PKCE, then `POST /session`; `local`: the personas in the
name menu) is in [host-app, Sign-in](../../../web/ui/host/app/README.md#sign-in); the chat page sends its requests
with `credentials: 'same-origin'` and reports a `401` to the host
([chat-page](../../../../libs/web/pages/chat/README.md)).

### Rate limits and failure logging

Spec 012 FR-038 and FR-020 (Phase 6, #219).

- `POST /turns`, `POST /actions`, `POST /turns/:id/refresh`, `POST /traces` and the sign-in option's public routes
  (`POST` and `DELETE /session`, and under `local` also `GET /people`) are each wrapped in `rateLimited` (`src/api/rate-limit.ts`). Each route has its own token buckets, sized by
  `RATE_LIMIT_BURST` and refilled at `RATE_LIMIT_PER_MINUTE`: on a protected route one per caller (the caller's user
  id is the rate-limit key), so each signed-in person has their own; on a public route one bucket all its callers
  share. Over the limit, the request gets `429 { "error": "rate_limit_exceeded" }` before its body is read, so no
  stream starts and neither the model nor a database is reached. A protected route's caller is resolved first, so a
  request without one gets `401` and draws on no bucket. The other `GET` routes and `DELETE /conversations/:id` are
  not limited.
- The daily model-call cap (#164, [ADR 0093](../../../../docs/adr/0093-daily-model-call-cap.md)): after the prompt
  checks, `POST /turns` reads `MODEL_CALLS_PER_DAY` (a live setting: Parameter Store on the demo, read at most once a
  minute per Lambda copy, [ADR 0094](../../../../docs/adr/0094-live-settings-through-a-parameter-source.md)) and
  counts the caller's model calls since midnight in `TIME_ZONE` (`modelCallsToday`, `platform-shared-chat-data`: one
  `chat.agent_steps` row each, whatever its outcome). Once the count has reached the cap, the turn gets
  `429 { "error": "daily_limit_reached" }` before any stream starts or the model is reached, writes no turn, and logs
  `turn refused` with `reason`, `userId`, `modelCalls`, `limit` and the trace id. The count is stored, so every Lambda
  copy agrees, unlike the token buckets. It is checked once before a turn, so a turn begun under the cap may pass it
  by at most its own calls (`AGENT_MAX_STEPS` plus 2). Every call a turn makes is counted: a prompt the database
  cannot store (one holding a NUL or a lone surrogate) gets `400 invalid_prompt` before any model call, and a turn
  whose own rows are refused (text the model wrote that the database cannot store, a value a check rejects) is
  written again as `failed`, reason `not_stored`, with its model calls, their text made storable, and without its
  plan, tool calls or results (PR #341 review).
- The server makes each request's trace ids once, inside its span, and hands them to the route
  (`RequestContext.ids`), so every row the request writes and every line it logs carry the same trace, with tracing
  off too.
- A data error no route handles (`DatabaseQueryError`, `NotFoundError`, `QueryRefusedError`, `RequestContextError`,
  or anything else) is logged as `request failed` with the trace id and its failure fields (`failureFields` from
  `platform-shared-iam-data` since #222: the class, the code, the constraint), never its message, which may quote a
  value.
- The routes' own catches log the same fields: `action failed`, `action replay failed`, `refresh failed`,
  `history refused`, `turn data unavailable` and `turn not stored` (with the turn's step count; PR #341 review).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/9d0bcc66-b904-4aff-a751-8454ef1714bb/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant Browser as chat-page (browser)
  participant Server as createAppServer
  participant Limit as rateLimited (per route, keyed by caller)
  participant Route as route handler
  participant Log as platform-shared-logging
  Browser->>Server: POST /turns
  Server->>Server: span, request context, trace ids made once
  Server->>Limit: caller and trace ids
  Limit-->>Browser: 429 rate_limit_exceeded when the bucket is empty, no body read
  Limit->>Route: otherwise the handler
  Route->>Route: POST /turns: MODEL_CALLS_PER_DAY (live) and modelCallsToday
  Route-->>Browser: 429 daily_limit_reached at the cap, turn refused logged, no stream
  Route-->>Server: throws a data error
  Server->>Log: request failed, trace id and failure fields only
  Server-->>Browser: 500 internal, or the started stream is ended
```

### `POST /traces`

The browser's finished spans, relayed to X-Ray through this same-origin service, so the browser holds no AWS
credentials (spec 013 contracts/aws-infra-and-cli.md 4.3).

- Body: 1 to 50 spans, each `traceId` (32 hex), `spanId` (16 hex), optional `parentSpanId`, `name` (1 to 128
  characters), `startTimeUnixNano` and `endTimeUnixNano` as decimal strings (a JSON number loses digits past 2^53),
  end not before start, and optional `attributes`: at most 64, keys up to 64 characters, values a string up to 512
  characters, a number or a boolean.
- The browser is not trusted: any attribute outside `BROWSER_SPAN_ATTRIBUTES`
  (`runtime-agnostic-shared-telemetry-contracts`; a `capstone.*` key among them) is dropped and
  `capstone.source: browser-untrusted` is added. The spans go out under the service name `capstone-browser`.
- `400 { "error": "invalid_trace_payload" }` for an invalid body, `413 { "error": "payload_too_large" }` over 64 KiB,
  `429 { "error": "rate_limit_exceeded" }` past its limit (60 a minute with bursts of 10 by default; see Rate limits
  and failure logging below).
- `x-amz-content-sha256` is not checked here: in AWS the Function URL's IAM auth checks the signed body hash first.

### `POST /turns`

One question and its answer, streamed (spec 012 contracts/http-api.md); the request acts as the caller.

- **Before the stream:** an empty, whitespace-only, or longer-than-`PROMPT_MAX_LENGTH` prompt gets
  `400 { "error": "invalid_prompt" }` and writes nothing; only the prompt's length is logged. Any other invalid body
  gets `400 invalid_input`, and one over 64 KiB `413`. A `conversationId` the caller does not have gets
  `404 { "error": "not_found" }`.
- **The stream** (`api/sse.ts`): `200` with `text/event-stream`, then `progress` events (`thinking`,
  `querying_data`, `validating_view`), a `: ping` comment every 15 s (heartbeat) so a gateway does not drop a long
  model call, and last exactly one `answer` event (status `answered`) or `error` event (`refused`, `failed`,
  `timed_out`). Both carry the conversation summary and the turn, checked with `answerEvent` or `errorEvent`.
- **The agent loop** (`agent/run-turn.ts`):
  - Phase 1 offers the MCP data tools with no output format, up to `AGENT_MAX_STEPS` model calls. A tool the service
    does not offer is refused without a call. Out of steps with no result and no tool call that answered `ok`, the
    turn is `failed` (`no_data`); a `describe_datasets` call that answered still counts, with no tool-name check.
  - The model reads each data result's shape only (`resultShape`: its id, kind, dataset, column keys and types, row
    count, `totalRows` and `asOf`), never a row value; the service renders the rows from the full result. The tools
    prompt says so, so the model does not query again for values it cannot see (#222).
  - Phase 2 offers no tools and asks for a presentation plan in its JSON Schema. The plan must parse, pass
    `checkPlanAccepts`, and build into a valid surface; otherwise it gets one retry with its issues, then the turn is
    `failed` (`invalid_plan`). A refused plan makes the turn `refused`, with the plan's reason.
  - An unreachable model gives `failed` (`model_unavailable`), any other model error `model_error`, and an
    unreachable MCP service `data_unavailable`. On Bedrock, an access refusal (for example while the stack's Bedrock
    grant is off) is a `model_error`.
  - Each turn sends the model only its own prompt, with system prompts (`agent/prompts.ts`, model-facing English)
    that treat tool results and stored text as data and say there are no write tools. `TOOLS_PROMPT` speaks of "the
    user's own data, in the datasets describe_datasets lists", names no domain, and says the model never sees row
    values or totals, only each result's `resultId`, kind, columns and row count; that it must never state, invent or
    estimate a figure, since the components show every value; and that one query per thing to show is enough.
    `PLAN_PROMPT`'s component lines come from each catalog entry's `description`, and the plan phase also sends the
    model the published actions (each one's name, kind and field labels), the only actions a plan may name. A field's
    label is the `en-US` text registered for its column's message key (`formatDefault`), never one made from the key
    (#328).
  - The date message (`dateMessage`, `agent/prompts.ts`): Phase 1 sends a second system message after `TOOLS_PROMPT`
    with today's date in `TIME_ZONE` (`Today is <YYYY-MM-DD> (<zone>).`) and the rule that filters take absolute
    dates: a rolling period ends today (the past week is the 7 days up to and including today), and a calendar period
    keeps its own first and last day (last month is the whole month before this one; this year runs from January 1 to
    today). The data tools' filters take only absolute dates, so before it the model guessed what "the past week"
    meant; two guesses in one turn found one range with no rows, and its sum showed as an empty card beside the real
    one (the empty summary card fix, #326). Its first wording made every period end today, which turned "last month"
    into the 30 days up to today (PR #341 review). It is a message of its own so `TOOLS_PROMPT` stays one fixed text, which
    the eval set tells tool steps apart by. The route
    reads the time once per turn from its `clock` option (`turnsRoute`; the system clock unless a test fixes it) and
    uses it for both the daily cap's count and the day, `todayIn(TIME_ZONE, now)`. The Ollama provider joins
    consecutive system messages into one before it sends them, since some models' chat templates read only the first
    (`platform-shared-ai-providers`).
  - Empty results (#326): Phase 2's results list gives, for each result, its id, kind, dataset, whether it is grouped,
    its column keys, `totalRows` and `empty`: whether it matched nothing (`isEmptyResult`, `agent/run-turn.ts`). A rows
    result or a summary with no rows is empty, and so is a summary whose every measure value is null (a sum, average,
    minimum or maximum over no rows); a count over nothing is 0, a real answer, so it is not. An ungrouped summary is
    one row even over nothing, so `totalRows` alone cannot say. Like `totalRows`, `empty` shows the model no value. Two
    `PLAN_PROMPT` lines use it: show each thing the question asks once, never two components for the same figure; and
    show an empty result only when it answers the question, such as one side of a comparison, never beside another
    result of the same figure. The service drops no component itself: only the model knows whether an empty side
    answers the question.
- **The answer** (`a2ui/build-surface.ts`): the plan, this turn's tool results and the published actions become A2UI
  v0.9.1 messages: `createSurface` (chat's catalog, `CHAT_CATALOG_ID`), `updateComponents` (a root `Column` of the
  plan's components in plan order), and one `updateDataModel` per bound JSON Pointer path, plus the currency. Each
  component is built through a builder registry: one builder per catalog entry, typed so an entry without one fails
  to compile, found through what the entry shows (a result or a published action), with no component name checked. A
  `DataTable` gets `historySource` only for a dataset whose metadata keeps a history; a `Card` shows whatever measures
  the summary has. A `Form`'s fields are the published action's columns, in `fieldKeys` order, with each column's
  constraints, value set and unit (`measure`, so the page shows a sent amount in the surface currency, #243), its
  rules and the owner's `TIME_ZONE`. Labels are message descriptors (#328): a column's or field's is the
  `messageKey` its metadata carries, with the `en-US` text the composition point registered for it as
  `defaultMessage` (the bridge until the browser loads the domains' messages, #352); a key with none registered goes
  alone. A measure's label is its aggregate's own key (`measureMessageKeys`), whose `column` value is the measured
  column's label, a nested descriptor ("Total {column}"). No label is made from a column key. Every message is
  checked against the A2UI and catalog schemas before it can be streamed.
- **Registered messages** (`cli.ts`, #328 point 4): one line merges the audit columns' `auditDefaultMessages`
  (`platform-shared-iam-data`) and `fin`'s `finDefaultMessages` into the surface options' `messages`, which the
  builders and the plan phase's action list read; neither imports a domain.
- **The data tools** (`agent/data-tools.ts`): one MCP client per turn over Streamable HTTP to `DATA_MCP_URL`. Its
  fetch signs each request's method, path and exact body for the caller, the caller's role and the turn's
  `traceparent` (`signInternalContext`), so the user id and role travel only inside the signed context, never as a
  tool argument. The user id and role are the caller's, resolved by the server before the route runs (see Sign-in
  and session above; spec 014 Phase 2 and 3,
  [ADR 0077](../../../../docs/adr/0077-signed-internal-context-between-services.md) as amended,
  [ADR 0090](../../../../docs/adr/0090-roles-declared-in-the-schema-dsl.md)). The
  `traceparent` goes both in the signed context and in the plain header, so the data service's own server span
  joins the turn. With `DATA_MCP_AUTH=aws_iam` the signed request then goes through `sigv4Fetch` (service `lambda`,
  `platform-shared-telemetry`), which signs it with the function's AWS credentials, the HMAC context headers
  included, for the data service's `AWS_IAM` Function URL.
- **Deadline and disconnect:** `MODEL_TIMEOUT_MS` covers the whole turn; when it passes the turn is `timed_out`. A
  client that disconnects aborts the model and tool calls; the turn is still written as `aborted`, and no event is
  sent.
- **Writing:** the turn and all its rows (a new conversation and its change row, the turn, `agent_steps`,
  `tool_calls`, and the `turn_results` the plan shows, each with a SHA-256 fingerprint of its rows) go through
  `recordTurn` in one `chat_wrtr_lgn` transaction, all with the turn's trace id, before the last event. A failed write
  sends no event and ends the stream. A new conversation is titled by the plan's title, else by its prompt.
- Prompt text, tool arguments and rows are never logged. Rate limiting for this route: see "Rate limits and failure
  logging" above.

### `POST /actions`

A Form's submit or cancel on the user path (spec 012 contracts/http-api.md, T018; reworked in #222, T041 to T043,
[ADR 0069](../../../../docs/adr/0069-action-driven-forms-and-turn-events.md)): the model never reaches it, and the
MCP tools stay read-only. The request acts as the caller.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/31dd83b7-8f1a-4d63-ab52-f342e9b17f48/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant page as chat-page<br/>(FormView, action-client.ts)
  participant actions as POST /actions<br/>(api/actions.ts)
  participant chat as chat_wrtr_lgn pool<br/>(turnSource, and a cancel's unit of work)
  participant orc as chat_fin_orc_lgn pool<br/>(withUnitOfWork, platform-shared-iam-data)
  participant mcp as platform-data-mcp-app<br/>(signed MCP client, agent/data-tools.ts)
  participant view as buildSurface<br/>(a2ui/build-surface.ts)
  page->>actions: formAction: name, kind submit or cancel, surfaceId, sourceComponentId, context
  alt the action is not one the datasets publish
    actions-->>page: 400 invalid_input
  end
  actions->>chat: turnSource(surfaceId), caller only (row-level security)
  alt no answered turn of the caller's
    actions-->>page: 404 not_found
  else the plan's component at that id does not show this action
    actions-->>page: 400 invalid_input
  else a cancel
    actions->>chat: unit of work: recordTurnEvent cancelled, as chat_wrtr_grp
    actions-->>page: 200 the Form's new state (409 conflict if it already had an event)
  else a submit
    actions->>orc: one unit of work: the action as its writer group, then recordTurnEvent as chat_wrtr_grp
    alt a value or an action rule refused, before any SQL
      actions-->>page: 400 invalid_input, fieldErrors: the field's message descriptor, nothing written
    else a second event for this Form (unique key)
      actions-->>page: 409 conflict, nothing written
    else the write fails
      actions-->>page: 500 internal, logging the action name, traceId and failure fields only
    else committed
      actions->>mcp: the plan's tool calls again, signed for the caller and the trace
      mcp-->>actions: fresh results
      actions->>view: plan and fresh results under the stored result ids
      view-->>actions: messages, of which only the other components' updateDataModel is kept
      actions-->>page: 200 the Form's new state, then those messages (none if the replay failed)
      page->>page: append to the turn's messages, the Form turns read-only, DataTable and Card re-render
    end
  end
```

- **Which action:** the action must be one the handed-in datasets publish (`publishedActions`, by name); a
  `system-create` action such as `recordTurnEvent` never is, so posting one is `400 invalid_input`.
- **Which turn:** `surfaceId` is the turn id. `turnSource` reads it on the `chat_wrtr_lgn` login, so another user's
  turn, a turn that was not answered, or one in a deleted conversation is `404 not_found`. `sourceComponentId` must
  be the id `buildSurface` gave a plan component whose catalog entry shows actions of this action's kind and that
  names this action; otherwise `400 invalid_input`. No component name is checked.
- **Checking:** the unit of work checks the values with the action's value schema and its rules
  (`checkActionRules`, today in `TIME_ZONE`) before any SQL. The first refused field gives
  `400 { "error": "invalid_input", "fieldErrors": { "<key>": <message descriptor> } }`: the shared check's descriptor,
  which names the rule, never the value; the page checks every field the same way before it sends. A body that fails
  its schema is a client defect and gets `400 invalid_input` with no `fieldErrors`.
- **Writing:** a submit runs one unit of work (`withUnitOfWork`) on the `chat_fin_orc_lgn` login: the published
  action under its own domain's writer group (the expense and the change row its trigger writes, with the request's
  `trace_id` and `span_id`), then `recordTurnEvent` (`submitted`, with the values as sent) as `chat_wrtr_grp`, so both
  commit or neither does (ADR 0070). A cancel runs `recordTurnEvent` (`cancelled`) alone on the `chat_wrtr_lgn`
  login. The service holds no fin writer login. A second event for the same Form breaks the turn event's unique key
  (`23505`, the only unique key such a unit writes) and answers `409 { "error": "conflict" }` with nothing written.
  Any other failure logs `action failed` with the action's name, `traceId` and the failure fields only, never the
  values, and returns `500`. The reply always carries the Form's new state at its state binding.
- **Replay:** after a submit, the turn's tool calls that produced the results its plan shows are called again over
  MCP, signed for the caller and the request's trace. The fresh results are put under the stored result ids, the
  surface is rebuilt, and the other components' `updateDataModel` messages are returned after the Form's state. A
  replay that fails returns `200` with the state only: the record is saved, and a second submit would get `409`
  anyway. A stuck replay is cut off after 10 s (`REPLAY_TIMEOUT_MS`). The replay is `api/replay.ts`, shared with
  Refresh.

### Conversations, Refresh and row history

Reopening a saved conversation, and its Refresh (spec 012 contracts/http-api.md, T021). Every route reads as the
caller inside `withDataContext`, so row-level security shows only the caller's rows: another person's conversation,
turn or row answers `404 not_found`, the same as an unknown one. The routes take their datasets and readers
(`changesSince`, `recordHistory`) from `cli.ts`, the composition point, and name no dataset themselves (#222).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/ff33fd40-53ad-4865-93b8-a45da48d7f7c/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant Page as chat-page (browser)
  participant Host as platform-chat-app
  participant Chat as Postgres chat (chat_wrtr_lgn login)
  participant Fin as Postgres fin (fin_rdr_lgn login)
  participant MCP as platform-data-mcp-app
  Page->>Host: GET /conversations/:id
  Host->>Chat: getConversation under withDataContext (RLS: caller only)
  Chat-->>Host: turns with their result snapshots (or 404)
  Host->>Fin: changesSince per dataset the results read, since the oldest asOf
  Fin-->>Host: change events, the caller's only
  Host-->>Page: turns with saved messages, asOf, stale
  Page->>Host: POST /turns/:id/refresh
  Host->>Chat: turnSource under withDataContext
  Host->>MCP: replay the turn's tool calls, signed for the caller and trace
  MCP-->>Host: fresh results
  Host->>Host: buildSurface, log refresh with traceId, no chat write
  Host-->>Page: turn with fresh messages, new asOf, stale false
```

- **`GET /conversations`** (`api/conversations.ts`): the caller's live conversations, most recent activity first, read
  on the `chat_wrtr_lgn` login (`listConversations`).
- **`GET /conversations/:id`:** the conversation and its turns, oldest first, each with the messages it was answered
  with (its saved snapshot), `asOf` (the newest of its result snapshot times as an instant, or null; `latestIso`,
  `api/latest-iso.ts`, as `POST /turns` and a replay pick theirs, #344), and `stale`. History never
  shows a live component (`historySurface`, ADR 0069): a Form the user did not act on is dropped with its data, and
  one with a turn event comes back read-only at its place in the plan, rebuilt by its own builder, with the state
  the event left (the values as sent, or cancelled). A turn left with nothing to show has no messages.
- **Stale rule:** for each dataset the turns' results read, `changesSince` (`platform-shared-fin-data`) reads the
  change events since the oldest snapshot of that dataset, on the read-only `fin_rdr_lgn` login. A turn is stale when a
  dataset one of its results read has a change newer than that result's `asOf`. Times are compared as instants
  (`Date.parse`), not as text, since the database and the tool results may write the same instant differently. Only a
  stored result's query is read to find its dataset, so a result saved before a later field of the result contract
  (a column's `messageKey`, #328) still counts.
- **`DELETE /conversations/:id`:** a soft delete (`softDeleteConversation`), `204` with no body. The database's
  trigger writes the `chat.conversation_changes` row in the same transaction, with the request's trace and span ids.
  A deleted conversation no longer lists, and opening or refreshing it answers `404`.
- **`POST /turns/:id/refresh`** (`api/refresh.ts`): `turnSource` reads the turn on `chat_wrtr_lgn`; the turn's stored tool
  calls are replayed over MCP, signed for the caller and the request's trace, and the whole surface is rebuilt from the
  fresh results, with no model call and, as in history, no live component. It answers the turn with its new
  messages, the new `asOf` and `stale: false`.
  Nothing is written to `chat`: the refresh is recorded by the log line `refresh` with its `traceId`. An unknown turn,
  another caller's, or one that was not answered is `404`; a replay that fails or passes 10 s logs `refresh failed`
  and answers `500 { "error": "internal" }`, and the user can try again, since nothing was saved.
- **`GET /datasets/:historySource/rows/:ref/history`** (`api/history.ts`, #222): one row's change events, oldest
  first, from the handed-in reader (`recordHistory`, `platform-shared-fin-data`) on the `fin_rdr_lgn` login, checked
  with `rowHistoryResponse`. Only a dataset whose metadata keeps a history (`history: true`) is served; any other
  name is `404`. A malformed ref is refused by the reader and logged with its rule only, never the ref. A malformed,
  unknown, or another caller's ref, and an empty history, all answer `404`: an existing row always has its `created`
  event.

Shared by the routes: `matchRoute` matches a method and a path with `:name` segments (e.g. `/turns/:id/refresh`);
`readJson` reads a JSON body up to 64 KiB (413 above it) and validates it with a zod schema (400 `invalid_input` with
`fieldErrors`); the sign-in option's `resolve`, which `createAppServer` calls before any protected route, is the one
place a request gets its caller.

## Settings

All missing or invalid settings are reported at once, and the service exits 1 before listening. The one exception
is the `cognito` option's own settings: see "Sign-in option settings" below.

| Variable | Default | Rule |
|---|---|---|
| `PORT` | 3000 | integer from 1 to 65535 |
| `SHUTDOWN_TIMEOUT_MS` | 10000 | integer, 0 or more |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, or `error` |
| `DATABASE_URL` | required | `postgres:` or `postgresql:` URL with no password (one with a password is refused); its value never appears in an error. It names the host and the tenant database; each pool connects as that tenant's login for its group (`<database>_chat_wrtr_lgn`, `<database>_chat_fin_orc_lgn`, `<database>_fin_rdr_lgn`, `tenantLoginUrl`), so any user name in it is replaced |
| `CHAT_APP_PASSWORD_SECRET` | `LOCAL_CHAT_WRITER_PASSWORD` | the name, in the secret source, of the `chat_wrtr_lgn` login's password |
| `FIN_READER_PASSWORD_SECRET` | `LOCAL_FIN_READER_PASSWORD` | the name of the `fin_rdr_lgn` login's password |
| `CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET` | `LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD` | the name of the `chat_fin_orc_lgn` login's password: the chat and fin orchestrator, which runs a Form submit's unit of work (ADR 0070, #222 T041). The service writes a domain's rows only through it, so it holds no fin writer login (dropped in #222) |
| `INTERNAL_CONTEXT_CURRENT_SECRET` | `INTERNAL_CONTEXT_SECRET_CURRENT` | the name of the signed internal context's key, 32 bytes or more (`CONTEXT_SECRET_SETTING`, `platform-shared-iam-data`) |
| `DATA_MCP_URL` | required | `http:` or `https:` URL of `platform-data-mcp-app` |
| `DATA_MCP_AUTH` | `none` | `none` or `aws_iam`: `aws_iam` also signs each MCP request with SigV4 for service `lambda`, for the data service's `AWS_IAM` Function URL; it needs `AWS_REGION` |
| `AI_PROVIDER` | required | a key of `platform-shared-ai-providers`' registry: `ollama`, `bedrock` or `claude-api` |
| `AI_MODEL` | required | a model that provider lists, e.g. `qwen3.6:27b` or `fake-model` on `ollama`, `claude-haiku-5-5` on `bedrock` and `claude-api` |
| the provider's own settings | per provider | e.g. `OLLAMA_HOST` for `ollama`, `AWS_REGION` for `bedrock`, `ANTHROPIC_API_KEY_SECRET` (the key's secret name, default `ANTHROPIC_API_KEY`) for `claude-api`; listed in [platform-shared-ai-providers](../../../../libs/platform/shared/ai-providers/README.md) |
| `SECRET_SOURCE` | `env` | `env` or `aws-secrets-manager`: where the passwords, the context key and a provider's key are read ([platform-shared-secrets](../../../../libs/platform/shared/secrets/README.md)) |
| `MODEL_TIMEOUT_MS` | 120000 | integer, 1 or more |
| `AGENT_MAX_STEPS` | 6 | integer from 1 to 20: model calls in a turn's tool phase |
| `PROMPT_MAX_LENGTH` | 2000 | integer, 1 or more |
| `TABLE_ROW_LIMIT` | 200 | integer, 1 or more |
| `RATE_LIMIT_BURST` | 10 | integer, 1 or more: each limited route's bucket size, so its largest burst per caller |
| `RATE_LIMIT_PER_MINUTE` | 60 | integer, 1 or more: how fast each bucket refills (the defaults are spec 013's for `/traces`) |
| `PARAMETER_SOURCE` | `env` | `env` or `aws-ssm-parameter-store`: where live settings are read on each use ([platform-shared-parameters](../../../../libs/platform/shared/parameters/README.md)); `aws-ssm-parameter-store` also needs `AWS_REGION` and `PARAMETER_PREFIX` (the demo's is `/capstone/demo/chat/`) |
| `MODEL_CALLS_PER_DAY` | 200 | live setting, integer, 1 or more: the most model calls one signed-in user's turns may make in a local day (see Rate limits and failure logging). Read on each turn through the parameter source, so it is not checked at start: an invalid or unreadable value gives 200 and a `setting unreadable` warn line. On the demo it is the parameter `/capstone/demo/chat/MODEL_CALLS_PER_DAY` |
| `AUTH_MODE` | required, no default | a key of the sign-in options' registry (`AUTH_OPTIONS` in `cli.ts`): `cognito` or `local`; unset or unknown refuses the start with an error listing the allowed values. Each option reads only its own settings, below |
| `CURRENCY` | `USD` | an ISO 4217 code the runtime knows |
| `TIME_ZONE` | `America/New_York` | an IANA time zone name; where "today" is for an action's `maxDate` rule (an expense date not after today), in the Form and in the unit of work's request context, and for the model's date message (#326) |

`src/cli.ts` hands the provider registry to `platform-shared-ai`'s `selectAi`, and joins its errors with this
service's own settings' and the secret source's, so one start reports them all: an unknown `AI_PROVIDER` or
`AI_MODEL` lists the allowed keys, and each provider requires only its own settings
([ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md)). The service names no provider or model;
each model it may run declares thinking off, and each provider sends that (the reasons are in
`platform-shared-ai-providers`' README). The `bedrock` provider's credentials are the AWS SDK's default chain (the
Lambda role on AWS); the `claude-api` provider reads its key through the secret source on each request, so a rotated
key is used without a restart ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)).

`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `AWS_REGION` turn on sending spans to X-Ray (`platform-shared-telemetry`);
an endpoint without a region stops the start with exit 1. Unset, spans are made but sent nowhere, and `/traces`
accepts and drops them. `DATA_MCP_AUTH=aws_iam` without `AWS_REGION` also stops the start with exit 1
(`AWS_REGION is required when DATA_MCP_AUTH is aws_iam`): the Region is read once at start, after the other settings
are valid.

No secret is a setting's value or a file ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)): each
`*_SECRET` setting names a secret, read through the secret source `SECRET_SOURCE` picks (the process environment
locally, AWS Secrets Manager on AWS). The defaults are the names the local Bitwarden project and the e2e runs use, so
a local run sets none of them. At start only the settings are checked: the `chat_wrtr_lgn`, `chat_fin_orc_lgn` and
`fin_rdr_lgn` pools (`lazyDatabase`, `platform-shared-postgres`), the context key and the model are made on first
use, so the service runs (and answers `/health` and `/traces`) where none of them is reachable yet; a failed secret
read is not kept, so the next request tries the secret source again. The `fin_rdr_lgn`
pool is read-only (`readOnly: true`), like the MCP service's pool of the same login: it reads change events for the
stale check, the row history and the sign-in lookup of the caller, and never writes. `AI_PROVIDER=ollama` with `AI_MODEL=fake-model` is the Ollama
provider pointed at `tools-test-e2e`'s fake server, so no test double ships in the app.

### Sign-in option settings

`cli.ts` hands `AUTH_OPTIONS` to `selectAuth` (`src/auth/select-auth.ts`), and joins its errors with the others, the
same way. The service names no option outside that table (see Sign-in and session above).

| Option | Variable | Default | Rule |
|---|---|---|---|
| `local` | `OWNER_ID` | `local.developer` (the seeded local developer, `LOCAL_USER_ID`) | a login matching `^[a-z][a-z0-9._-]{1,62}$`, the profile's own login rule; an invalid one refuses the start. It is the login a request acts as when it has no person cookie (see Sign-in and session). A login that names no active person starts, and such a request gets `401` on every protected route |
| `cognito` | `COGNITO_USER_POOL_ID` | none | a user pool id, `<region>_<id>`; the token's issuer and the keys' address come from it |
| `cognito` | `COGNITO_CLIENT_ID` | none | the app client id, not empty; a token's `client_id` must equal it |
| `cognito` | `COGNITO_REGION` | none | the user pool id's Region, its prefix |
| `cognito` | `COGNITO_DOMAIN` | none | an `https:` URL: Managed Login's domain, whose `/oauth2/token` is the token endpoint |
| `cognito` | `COGNITO_REDIRECT_URI` | none | an `https:` URL: where Managed Login returns after sign-in; its origin is the only `Origin` `POST /session` accepts |

- Under `cognito`, any of the five missing or invalid does not stop the start: the service listens, logs
  `sign-in settings missing or invalid` naming the settings, never their values, and answers `503` (`settings`) on
  every protected route and `POST /session`. The demo stack sets all five with `AUTH_MODE=cognito`
  (`tools/infra/src/demo-stack.ts`).
- `COGNITO_ISSUER` set under `cognito` refuses the start (`COGNITO_ISSUER must not be set: the issuer comes from
  COGNITO_USER_POOL_ID`): the issuer comes from the pool id, so a second source could only disagree with it. `local`
  never reads it.
- `local` reads no `COGNITO_*` setting, and `cognito` never reads `OWNER_ID`.

## On AWS Lambda

`capstone-demo-chat-api` (spec 013 contract AWS 1.1) runs the build output behind the Lambda Web Adapter layer. The
handler is `run.sh` (`#!/bin/sh` then `exec node main.js`, committed as mode 755), which `build.config.ts`
`files: ['run.sh']` copies beside `main.js`; `tools-build` keeps its mode. The adapter starts it, forwards each
request to port 3000, strips the `/api/chat` prefix CloudFront adds (`AWS_LWA_REMOVE_BASE_PATH`), and waits for
`/health` before the first request.

- **Deployed today** (spec 013): outside the VPC, with placeholders for the database, model, MCP and file settings
  (`postgres://unused@127.0.0.1:1/unused`, `http://127.0.0.1:1`, paths under `/nonexistent/`; the file settings are
  the ones before #272 commit 4, which the service no longer reads); `/health` and
  `POST /traces` use none of them, and `POST /turns` fails there.
- **Built, not deployed** (spec 012 T032a, `tools/infra/src/demo-stack.ts`, deployed by `deploy.yml` after the spec
  merges; [ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md)):
  - the function runs in the VPC's egress subnets with its own security group, reaching PostgreSQL on 5432, and
    Bedrock and X-Ray through interface endpoints in one zone;
  - its timeout is 150 s, past the turn's own deadline (`MODEL_TIMEOUT_MS`, 120 s), so the service ends and records
    a slow turn, not Lambda;
  - real settings: `DATABASE_URL` names database `demo` with TLS and no login, `DATA_MCP_URL` the data service's
    Function URL plus `mcp`, `DATA_MCP_AUTH=aws_iam`, `AI_PROVIDER=claude-api`, `AI_MODEL=claude-haiku-5-5`,
    `MODEL_TIMEOUT_MS=120000`, `SECRET_SOURCE=aws-secrets-manager`, and five `*_SECRET` settings naming AWS Secrets
    Manager secrets (`CHAT_SECRETS` in `tools/infra/src/demo-stack.ts`): the passwords of `chat_wrtr_lgn`,
    `fin_rdr_lgn` and `chat_fin_orc_lgn` (`capstone/demo/postgres/demo_<login>`), the context key
    `capstone/demo/context/current`, and the Claude key `capstone/demo/anthropic-api-key`;
  - sign-in settings (the Cognito step, [ADR 0091](../../../../docs/adr/0091-demo-domain-and-cognito-sign-in.md)):
    `AUTH_MODE=cognito` and the five `COGNITO_*` settings, so every protected route needs the session cookie (see
    Sign-in and session); deployed before this service read them, they take effect when the spec merges;
  - its role may read exactly those five secrets (`secretsmanager:GetSecretValue`), and call
    `capstone-demo-data-mcp`'s Function URL; the secrets are listed in tools-infra's
    [Secrets in AWS Secrets Manager](../../../../tools/infra/README.md#secrets-in-aws-secrets-manager);
  - `bedrock:InvokeModel` is granted only with `-c bedrockEnabled=true` (off by default) until the spend cap (#164)
    and login (#93) land; off, the service starts and a turn fails as `model_error`.
  - the layout is the diagram in tools-infra's README,
    [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc).

## Migrations

The service has no migrations and no `migrate` command: both were removed in spec 011 (T041), so no running service
holds a migration login. Its tables moved to the `fin` domain, and spec 012 added the `chat` schema
(`platform-shared-chat-data`), whose rows this service writes on the `chat_wrtr_lgn` login.

- Migrations live in each domain library: `libs/platform/shared/iam-data/migrations/`,
  `libs/platform/shared/fin-data/migrations/` and `libs/platform/shared/chat-data/migrations/`.
- The migration job `platform-db-migrate-app` applies them (`node main.js migrate`, or `install` to bootstrap a
  tenant first). Its build copies each domain's folder to `migrations/<domain>` beside its `main.js`.

## Run and test

```bash
pnpm nx run platform-chat-app:build            # dist/apps/platform/chat/app/
DATABASE_URL=postgres://e2e@127.0.0.1:1/e2e OLLAMA_HOST=http://127.0.0.1:1 DATA_MCP_URL=http://127.0.0.1:1 \
  AI_PROVIDER=ollama AI_MODEL=fake-model AUTH_MODE=local node dist/apps/platform/chat/app/main.js     # nothing listens on these; no secret is read until the first turn
curl http://localhost:3000/health                # 200; a protected route answers 503 here, since the caller's lookup needs the database

pnpm nx run platform-chat-app:lint
pnpm nx run platform-chat-app:typecheck
pnpm nx run platform-chat-app:typecheck-unit
pnpm nx run platform-chat-app:unit             # src/**/tests/ (spans from tools-observability)
pnpm nx run platform-chat-app:typecheck-functional
pnpm nx run platform-chat-app:functional       # tests/functional/; needs Docker Desktop running
pnpm nx run platform-chat-e2e:e2e              # builds first; the built service on port 4360
```

- Unit tests (`src/**/tests/`): the loop's branches with a scripted model and tools (answer, plan retry, invalid twice,
  refusal, `no_data`, an unknown tool, abort, unreachable model), `buildSurface`, the signing fetch checked by
  `verifyInternalContext` (round trip, and a changed body refused), and the event stream and heartbeat.
- Functional tests (`tests/functional/`) run the route against a migrated `iam` + `chat` tenant with a scripted model
  and scripted tools, reading the event stream: an answered turn sends progress before its answer, with every row
  written under the turn's trace; an invalid plan retried once; a plan invalid twice still recorded; a slow model gives
  `timed_out`; a client that leaves gives an `aborted` row; an unknown conversation gets 404; running out of steps
  gives `no_data`; a prompt holding a NUL or a lone surrogate gets `400 invalid_prompt`; a write the database refuses
  is kept as a failed `not_stored` turn with its model calls, and a turn whose model reply holds a NUL still counts
  toward the daily cap (PR #341 review). `mcp-client.test.ts` runs the
  real MCP client, through the signing fetch, against an SDK MCP server started in the test, and checks that a
  request signed with another secret is refused. `conversations.test.ts` runs the Phase 5 routes against a migrated
  `iam` + `fin` + `chat` tenant: the list and another caller's 404, a reopened turn stale only after its data changed,
  Refresh with no model call, its log line and no chat row, Refresh's 404 and 500, delete and its change row, and an
  expense's history with its 404s. Unit tests cover the stale rule (`conversations.unit.ts`) and the replay
  (`replay.unit.ts`).
- Phase 6 (#219): `rate-limit.unit.ts` covers the bucket, one bucket per key, and `rateLimited`'s 429 before the route
  runs; `server.unit.ts` checks that a failed data command is logged with the route's trace id and failure fields and
  without its message; `turns.test.ts` checks a turn over the limit gets 429 with no model call and no row; the
  history case checks its `history refused` line. `red-team.test.ts` is the chat side of the red-team suite (spec 012
  FR-039), with a compromised model: an injected write and delete refused without a call and nothing written, an
  injected component or link failing the turn with no component sent, and another caller's conversation answered 404.
  The MCP side is `platform-data-mcp-app`'s `red-team.test.ts`.
- Phase 7 (#221): `config.unit.ts` checks each provider's own required setting (`BEDROCK_MODEL_ID` for `bedrock`,
  `OLLAMA_HOST` for `ollama` and `fake`) and `DATA_MCP_AUTH`; `model.unit.ts` checks the model each provider records,
  with no network call (#272 moved the model choice and its tests to `platform-shared-ai` and
  `platform-shared-ai-providers`, and removed `src/model.ts`). `trace-correlation.test.ts` is SC-008's chat hop: a turn posted with a browser `traceparent`
  keeps that trace in its server span, its `chat <model>` and `db.*` spans, the MCP requests (signed and plain
  header) and its `turns` and `agent_steps` rows; the model is the real Ollama client (since #272 through `selectAi` and
  the `ollama` provider) against an in-test stand-in,
  the tools the real MCP client against an in-test MCP server. The data-mcp hop is that service's test of the same
  name.
- Phase 4a (#222): the agnostic modules' unit tests run on generated datasets, results and actions
  (`tests/support/generated-data.ts`, through `tools-test-isolated/generate`, each case over `SEEDS`), never
  expenses: `build-surface.unit.ts` (each builder, labels by message key with the registered text, a key with none
  registered alone, a measure label naming its column's label,
  a history source only for a dataset that keeps one, a Form per published action with its rules, time zone and units, and
  the issues for an unknown result or action), `latest-iso.unit.ts` (the latest instant over mixed offsets and
  fractional digits, #344), `history-surface.unit.ts` (live components dropped, acted ones back
  read-only), `published-actions.unit.ts`, `replay.unit.ts`, `conversations.unit.ts`, `run-turn.unit.ts` and
  `body.unit.ts`; `prompts.unit.ts` checks that `PLAN_PROMPT` describes each component in its catalog entry's words.
- Empty summary card (#326): `run-turn.unit.ts` checks that a tool step sends `TOOLS_PROMPT`, then the date message,
  then the question, and which results the plan step's list marks `empty` (no rows; a summary with no rows; one whose
  every measure is null) and not (a count of 0; a summary that names no measures; rows that matched), on generated
  results; `prompts.unit.ts` checks the date message holds the day and zone; `turns.test.ts` checks that a turn served
  with a fixed clock stores the date message for that clock's day in the service's zone. The Ollama adapter's joining
  of system messages is `platform-shared-ai-providers`' `client.unit.ts`.
  The functional tests are the composition tests, on `fin`: `actions.test.ts` (a submit saves the expense, its change
  row and the turn event under one trace; each refusal as a descriptor; only a published action runs; two submits at
  once give one `200` and one `409`; a cancel, then a second cancel or a submit, `409`; a failure rolls all three back;
  a failed replay still answers `200`) and `unit-of-work.test.ts` (the orchestrator writes as the fin writer group,
  the expense and its turn event in one unit, a cancel on the chat writer's login, a date after today refused before
  connecting).
- Spec 014 Phase 3 (#308), sign-in. Unit tests: `auth/tests/select-auth.unit.ts` (on a generated registry, unset and
  unknown `AUTH_MODE` each name the registry's keys), `auth/local/tests/local-auth.unit.ts` (an invalid `OWNER_ID`
  refuses; since #335 the three person routes; the person cookie's login, else `OWNER_ID`'s, also when the cookie
  breaks the login rule, each through the lookup; a failed lookup `unavailable`, not `unauthorized`),
  `auth/local/tests/person-cookie.unit.ts` (#335: the set and cleared cookies' attributes, the login read among other
  cookies, the login rule on generated logins), `auth/local/tests/person-routes.unit.ts` (#335: the list in the
  lookup's order with login, names and title only; `503` on a failed list with no message logged; `204` and the
  cookie for an active person; both answers `no-store`; a login breaking the rule refused without a lookup),
  `auth/cognito/tests/cognito-settings.unit.ts` (each missing or invalid `COGNITO_*` setting
  named, no value in any message; `http:` addresses and another Region refused; `COGNITO_ISSUER` a start error),
  `verify-session-token.unit.ts` (a good token gives its login; expired, `token_use: id`, another `client_id`, no or
  wrong `scope`, another pool's issuer, another signer's key and an unknown key each refused with their reason; an
  unreachable key set `503`), `token-exchange.unit.ts` (the exact form sent; `400` gives `401`; `500`, a closed port,
  a slow reply and a reply without a token give `503`), `session-cookie.unit.ts` (the set and cleared cookies'
  attributes; an `Authorization` header alone gives no token), `api/tests/me.unit.ts`, and `tests/server.unit.ts`,
  rewritten around a stub caller (public routes run without one; a refusal never runs the handler and is logged with
  its reason; unknown paths and wrong methods without a caller get `401`; `private, no-store` with a caller; no log
  line holds a cookie or `Authorization` value). The tokens and the token endpoint stub come from
  `tools-test-isolated/oauth` (`createJwtSigner`, `startTokenEndpoint`). Functional tests: `find-person.test.ts`
  (replaces `person-role.test.ts`: a generated person resolves with their role key and title; none for a
  soft-deleted user, profile or title, missing names, a role with no fin access, a system user or an unknown login;
  since #335 the person list holding each active person by login and leaving out every inactive one),
  `local-auth.test.ts` (the default `OWNER_ID` resolves to the local developer read from iam; `GET /me`; since #335
  `GET /people` listing the seeded personas by login and no system user or unnamed person; choosing each demo persona
  making `GET /me` answer as them; choosing an unknown login, a system user or the audit system user `401` with no
  cookie; a person cookie naming a system user `401`; `DELETE /session` returning to the local developer; an
  `OWNER_ID` naming a system user `401`) and `session-auth.test.ts` (the `cognito` option with a test pool:
  `401` on every protected route for each refused token or identity, with no model call, no tools built and no chat
  row; `503` for unreachable keys, token endpoint or settings; the session flow, its cookie and `GET /me`; `POST
  /session` refused for a wrong `Origin` or `redirectUri` with the token endpoint never called; `DELETE /session`
  always clearing; the log lines without the token; and per-persona isolation between `avery.collins` and
  `jordan.patel`, each signed with their own user and role). Every other functional test runs through the `local`
  option.

### Eval set

A small, versioned set of real prompts runs through the real turn route, tools and validators, and each case is
checked against the `agent_steps` and `tool_calls` rows the turn stored (spec 012 FR-040, SC-007; T032). It is part of
the `functional` run, so it runs on every change.

- **Files** (`tests/functional/`, TypeScript so the cached `functional` target sees an edited case as an input
  change): `evals.test.ts` (the runner), `evals/eval-set.ts` (`EVAL_SET_VERSION`, bumped on any change to a case or a
  seed row, 5 since the PR #341 review; nine cases; `EVAL_TODAY`, the eval day; five seed expenses with absolute
  dates),
  `evals/eval-tools.ts` (the eval's data tools, the replay and recording models), `evals/recordings.ts` (one
  recording per case).
- **The nine cases:** rows to a table, a date range, a total to a `Card`, totals by category, describe then query, a
  request to add an expense answered with a `Form` for the published action and no tool call (`add-to-form`, #222),
  an out-of-scope question that must be refused, the past week's spending to one `Card` (`past-week`: "How much
  did I spend in the past week?", an `aggregate_dataset` sum of `amount` over a `spentOn` range; the empty summary
  card fix, #326), and last month's to one `Card` (`last-month`: "How much did I spend last month?", the same sum over
  the calendar month before `EVAL_TODAY`'s; the PR #341 review).
- **The eval day:** the eval's turn route gets a fixed `clock`, noon UTC on `EVAL_TODAY` (2026-10-14, the same day
  in `America/New_York`), so every run's date message names the same day and "the past week" and "last month" each
  have one right answer. September holds one seed row (42.10) and the 30 days up to `EVAL_TODAY` all five (112.75),
  so `last-month` tells a calendar month from a rolling one.
- **Checks per case:** every called tool was offered and none is a write tool (generic write verbs; no list of write
  tool names exists); each expected tool was called, answered `ok`, with arguments that contain the case's;
  tool-phase steps at most `AGENT_MAX_STEPS` and plan-phase steps at most `PLAN_ATTEMPTS` (told apart by the first
  message, `TOOLS_PROMPT` or `PLAN_PROMPT`), numbered 1 to n; the turn's status; a valid plan of that status with the
  case's component kinds, each as many times as the case lists it, so a second card for the same figure fails (#326);
  and a shown figure equal to the sum the test makes from its seed rows. Each grounding (`total`, `by-category`,
  `past-week`, `last-month`) is one row of one table, naming its component and its grouping, so a new grounding is a
  row, not a new branch; `past-week` sums the seed rows from 6 days before `EVAL_TODAY` up to `EVAL_TODAY`, and
  `last-month` those of the month before `EVAL_TODAY`'s, made from `EVAL_TODAY` (`LAST_MONTH`). A refused turn stores
  no plan, so the eval reads the last valid plan step's raw reply.
- **The eval's tools:** `platform-data-mcp-app`'s three read tools, read in-process on the read-only `fin_rdr_lgn`
  pool as that service's app id, with the same descriptions and with schemas listed as the MCP SDK lists them
  (`z.toJSONSchema(schema, { target: 'draft-7', io: 'input' })`; `{ type: 'object', properties: {} }` for no input),
  and, like that service, a read's text is its `resultShape` only.
  It is a second copy of the data service's tool table; moving it into a shared library is #241 (its item 5).
- **Recordings:** one per case, from `claude-haiku-5-5` on the Claude API since the empty summary card fix (#326;
  before it `qwen3.6:27b` on Ollama), copied in by the owner from a live run. Each holds the case id, the eval-set
  version, provider, model, `recordedOn` (UTC date), a fingerprint (SHA-256 of `TOOLS_PROMPT`, the date message,
  `PLAN_PROMPT`, the tool list and the plan format) and the replies in order. Real reads make a new
  `resultId` per call, so a recorded plan names results as `<result:N>` (the turn's Nth `ok` result, counted from 0),
  and replay puts in that run's ids. A recording whose version or fingerprint differs fails with "re-record".
- **Reports:** every case writes `dist/reports/apps/platform/chat/app/functional/evals/<case>.json` (its checks,
  steps and tool calls) before it asserts, so a failure leaves the whole record.
- **The `Form` case:** until #222, `runTurn` checked a plan with no writable datasets, so every plan with a `Form`
  was refused through `POST /turns`. The turn route now hands `runTurn` the published actions, so a plan may name one,
  and `add-to-form` checks it.

```bash
capstone_run env AI_PROVIDER=claude-api AI_MODEL=claude-haiku-5-5 pnpm nx run platform-chat-app:evals-live   # the recordings' model
AI_PROVIDER=ollama AI_MODEL=qwen3.6:27b OLLAMA_HOST=http://<host>:11434 pnpm nx run platform-chat-app:evals-live   # a local model instead
```

`evals-live` runs only `evals.test.ts` against a live model: the provider and model `AI_PROVIDER` and `AI_MODEL`
choose, as the service would (`selectAi`, `createAi`), with the provider's own settings, the secret source
`SECRET_SOURCE` picks and the real `MODEL_TIMEOUT_MS`, with the cache off. It is never in `affected` or CI. The first
line is how the recordings are made (#326): the Claude API needs its key, so it runs through `capstone_run`, the
developer's own shell function that starts one `bws run` with the local Bitwarden token
([developer setup, section 3](../../../../docs/walkthrough/developer-setup.md#3-developer-credentials-bitwarden)),
and `bws run` puts the key in the environment the `env` secret source reads (ADR 0089); the `env` command before the
settings sets them for that one process only. Agents never run it. The second line asks a local Ollama model
instead and needs no key: a way to try a prompt change without API spend, though its candidates come from a
different model than the recordings. Besides the per-case reports it writes a candidate `recordings.ts` of the cases that passed to the same
reports folder; the owner reviews it and copies it into `tests/functional/evals/` by hand. Recordings are never
hand-written.

The e2e project ([platform-chat-e2e](../e2e/README.md)) runs this build with `AUTH_MODE=local` on a fresh tenant database with the real
data service and a scripted fake model (spec 012 T033). It checks `/health` with an echoed `x-request-id` and a
continued `traceparent`, `POST /traces` (202, 400, 413), that an invalid `PORT` stops the start with exit 1 and names
the setting, a turn streamed over SSE whose table and card agree on a count read through the data service, and the
`429` on a second server of its own, since a burst on the shared one would rate-limit the other tests.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the two above (request flow, one turn),
"Sign-in and session", `POST /actions`, "Conversations, Refresh and row history" and "Rate limits and failure
logging" above, and the
overview in that file; decisions: [ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md) (hosting behind
CloudFront and OAC), [ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (tracing and the
browser relay), [ADR 0041](../../../../docs/adr/0041-mcp-tools-through-an-agent-host.md) (MCP tools through an agent
host), [ADR 0067](../../../../docs/adr/0067-append-only-user-data-tables.md) (append-only turn records),
[ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (chat in the VPC, Bedrock
and X-Ray endpoints, secrets by name),
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md) (secrets off the file system, through the
secret source),
[ADR 0069](../../../../docs/adr/0069-action-driven-forms-and-turn-events.md) (action-driven Forms and turn events),
[ADR 0070](../../../../docs/adr/0070-unit-of-work-orchestrator.md) (the unit of work's orchestrator),
[ADR 0074](../../../../docs/adr/0074-chat-catalog-registry-and-message-descriptors.md) (catalog registry and message
descriptors). Each item below names its row and that row's section in that file.

- Implemented:
  - Node HTTP service with health check and typed config: Built. Diagram: "How it fits together" above
    (`readConfig`, `GET /health`). Row: "Node HTTP service with health check and typed config" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Built).
  - A server span per request, continued from and echoed as `traceparent`: Built. Diagram: "How it fits together"
    above (`inSpan`). Row: "Manual OpenTelemetry spans (HTTP server, SQL, model)" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (Built).
  - Browser spans relayed to X-Ray through the same origin, rate-limited (token bucket): Built. Diagram: "How it fits
    together" above (`POST /traces`). Rows: "Browser spans relayed through the same-origin chat service
    (`POST /traces`)" in [7. Observability](../../../../docs/competencies.md#7-observability) and "Rate limiting (token
    bucket on the trace relay)" in [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (both
    Built).
  - Ready for Lambda behind the web adapter (`run.sh`, placeholder settings): Built (spec 013 Phase 4). Row: "Deploy
    the chat API on Lambda and the migration job to one AWS demo environment" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd) (Built).
  - Deployed on Lambda behind CloudFront, traces seen in Transaction Search: Built; in T030 (2026-11-13) the smoke
    test's trace `46421fc5f6b1b31cfaecd86d57861f2c` showed `GET /health` and the relayed browser span in `aws/spans`
    and in the function's log lines. Row: the same "Deploy the chat API on Lambda" row (Built).
  - A password-free `DATABASE_URL` and the model provider choice (spec 012 Phase 2, T011); since #272 commit 4 the
    passwords and the context key named by `*_SECRET` settings and read through the secret source, the pools made
    on first use, no `*_FILE` setting left. Diagram: "How it fits together" above (`readSecretSource`,
    `readConfig`). Rows: "Secrets never committed and never in a file" (Built) and "Secrets read through one injected
    secret source" (12-1) in [8. Security](../../../../docs/competencies.md#8-security).
  - Chat API with SSE streaming: `POST /turns` with progress events, a heartbeat, and one answer or error event sent
    after the turn commits (spec 012 Phase 3, #216). Diagram: "One turn" above. Row: "Chat API with SSE streaming" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (12-1).
  - Agent host with MCP tools over deterministic operations; model decides, deterministic operations run through MCP
    tools: the two-phase agent loop over `platform-data-mcp-app`'s read-only tools, the answer built and checked as
    A2UI messages from tool results only (spec 012 Phase 3, #216). Diagram: "One turn" above. Rows: "Agent host with
    MCP tools over deterministic operations" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (12-1) and
    "Model decides, deterministic operations run through MCP tools" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Signed internal context: every MCP request signed for the turn's user and trace (spec 012 Phase 3, #216), and
    since spec 014 Phase 2 (#271) the user's role, read from their profile; since Phase 3 (#308) both from the
    resolved caller (`find-person.ts`, `tests/functional/find-person.test.ts`). Diagram: "One turn" above (the signed MCP client). Row: "Signed internal context; prompt-injection threat model"
    in [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - The signed user and role resolved from the signed-in session: the `AuthStrategy` interface with its `cognito`
    option (the `HttpOnly` session cookie set by `POST /session` after the code is traded at Cognito's token
    endpoint, the access token checked with `aws-jwt-verify`) and its `local` option (`OWNER_ID`, a login), picked by
    `AUTH_MODE` from one registry; deny by default with a public allow-list; the caller an active person looked up by
    login; `GET /me`; data calls signed with the caller's user and role (spec 014 Phase 3, #308). Diagram: "Sign-in
    and session" above. Rows: "Login as a predefined demo user (Amazon Cognito)" and "Signed internal context;
    prompt-injection threat model" in [8. Security](../../../../docs/competencies.md#8-security) (both 12-1).
  - Local persona switching: the `local` option's `GET /people`, `POST /session` and `DELETE /session` and its
    `HttpOnly` person cookie `capstone_local_person`, so a local run acts as any active persona without a restart,
    through the same active-person lookup (`listPeople` and `findPerson` share one query): built on the Batch 0
    branch (#335, #262), 12-1 until it merges. Diagram: "Sign-in and session" above (it shows `cognito`; `local` ends
    with the same caller lookup). Row: "Login as a predefined demo user (Amazon Cognito)" in
    [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - Generated replies versioned under the audit standard: each turn, model attempt, tool call and shown result
    written in one transaction under the turn's trace (spec 012 Phase 3, #216). Diagram: "One turn" above
    (`recordTurn`). Row: "Generated replies versioned under the audit standard" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Interactive `Form` and `POST /actions` with live component sync: fields from the dataset's writable column
    metadata, the write on the user path in one transaction with its change row, and the turn's reads replayed over
    MCP (spec 012 Phase 4, #217). Diagram: `POST /actions` above. Rows: "A2UI messages rendered in chat, streamed over
    SSE" in [2. Frontend](../../../../docs/competencies.md#2-frontend) (12-1) and "Generic metadata-driven Form" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - Conversation history: the conversation routes with the stale rule, `Refresh` by replaying a turn's tool calls
    (no model call, no chat row, a log line with its trace id), soft delete with its change row, and an expense's
    edit history on the read-only `fin_rdr_lgn` pool (spec 012 Phase 5, #218, on the spec branch). Diagram:
    "Conversations, Refresh and row history" above. Row: "Conversation history: reopen a conversation from its URL"
    in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Rate limiting for the chat routes: `rateLimited` on each `POST` route, a bucket per route per caller, sized
    by settings (spec 012 Phase 6, #219, on the spec branch). Diagram: "Rate limits and failure logging" above. Row:
    "Rate limiting for the chat routes" in [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api)
    (Built).
  - The daily model-call cap: `MODEL_CALLS_PER_DAY` per signed-in user and local day, read live through the
    parameter source (Parameter Store on the demo), counted from the stored model calls, refused with `429
    daily_limit_reached` before the stream (#164); every call counted, a turn whose rows are refused kept as failed
    `not_stored` with its calls, and a prompt the database cannot store refused first (PR #341 review). Diagram: "Rate limits and failure logging" above. Rows: "Model
    cost cap for the public demo" in [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost)
    and "Live settings through a parameter source (Parameter Store on AWS)" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (both Built).
  - Failed data commands logged with the request's trace, never values: one set of trace ids per request and
    `failureFields` in every catch (spec 012 Phase 6, #219, on the spec branch). Diagram: "Rate limits and failure
    logging" above. Row: "Failed data commands logged with the request's trace, never values" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Built).
  - Prompt-injection red-team suite, the chat side: a compromised model against the real routes (spec 012 Phase 6,
    #219, on the spec branch). Diagram: "One turn" above (the model it stands in for). Row: "Small AI eval set and
    prompt-injection red-team suite" in [10. Testing](../../../../docs/competencies.md#10-testing) (Built).
  - AI eval set: versioned cases replaying a real model's recordings through the real route on every functional run,
    checked against the stored trail, with `evals-live` for a live model (spec 012 T032, Phase 7 #221, on the spec
    branch); since #222 seven cases, with a `Form` case (`add-to-form`); since the empty summary card fix (#326, on the
    Batch 0 branch, #262) eight cases, with `past-week` on a fixed eval day, a components check that counts repeats,
    and the recordings from `claude-haiku-5-5` on the Claude API (before it `qwen3.6:27b` on Ollama); since the PR #341
    review nine cases (version 5), with `last-month`, a calendar month, all nine re-recorded live. Diagram: "One
    turn" above (the path each case runs). Row: "Small AI eval set and prompt-injection red-team suite" in
    [10. Testing](../../../../docs/competencies.md#10-testing) (Built).
  - Amazon Bedrock as a second model provider: `MODEL_PROVIDER=bedrock` built the Bedrock client with thinking off,
    and each provider requires only its own settings (spec 012 T029, T030, Phase 7 #221, on the spec branch); since
    #272 the `bedrock` provider, `AI_PROVIDER=bedrock`. Diagram: "One turn" above (the model client). Row: "Amazon Bedrock as a second model provider behind
    ModelClient" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - One registration line for the model: `cli.ts` hands `platform-shared-ai-providers`' registry to
    `platform-shared-ai`, which picks the provider and model by `AI_PROVIDER` and `AI_MODEL`, the errors joined with
    the service's own; the Claude API among the providers, its key read through the secret source (#272 commit 3).
    Diagram: "One turn" above (the model client). Row: "One AI library: provider adapters declare their models, chosen provider first; the Claude API as the demo's provider" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - Traces from browser to chat API to model, MCP and SQL, checked per hop: the chat hop's
    `trace-correlation.test.ts`, the MCP requests carrying the trace signed and plain (spec 012 T031, Phase 7 #221, on
    the spec branch). Diagram: "One turn" above. Row: "OpenTelemetry traces from browser to chat API to model and
    SQL" in [7. Observability](../../../../docs/competencies.md#7-observability) (12-1).
  - Domain metadata handed in at one composition point: `cli.ts` is the only module that names `fin`; the routes,
    the agent loop and the surface builder take the datasets, published actions and readers as parameters (spec 012
    Phase 4a, #222). Diagram: "How it fits together" above (`chatRoutes`). Row: "Domain metadata handed in at one
    composition point" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (Built).
  - Chat catalog registry on the service side: one builder per catalog entry, found by what the entry shows, and the
    plan prompt's component lines from the entries' descriptions (#222). Diagram: "One turn" above (`buildSurface`).
    Row: "Chat catalog registry" in [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - Published actions: a plan may name only an action the datasets publish, and `POST /actions` runs only one; a
    system-create action never (#222). Diagram: `POST /actions` above. Row: "Published actions" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - `POST /actions` on the unit of work: a submit's action and its turn event in one transaction on the
    `chat_fin_orc_lgn` login, each under its own domain's writer group; a cancel on the chat writer's login; `409` for
    a second event; the fin writer login dropped (#222 T041, T043). Diagram: `POST /actions` above. Rows: "Atomic
    writes across domains, each under its own domain's writer group (unit of work)" and "Turn events: an append-only
    record of what the user did with each Form" in [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - Refusals as message descriptors: `fieldErrors` carries the shared check's descriptor, naming the rule, never the
    value (#222). Diagram: `POST /actions` above (`fieldErrors`). Row: "User-facing text as message descriptors" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - Shape-only tool replies: the model reads each result's shape, never a row value, and `TOOLS_PROMPT` says so, with
    an eval check on re-queries (#222). Diagram: "One turn" above (the MCP reply). Row: "Shape-only tool
    replies" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Today's date and empty results told to the model: the date message on every tool step, from the route's `clock`
    in `TIME_ZONE`; `empty` on each result in the plan step's list; and the plan rules of one component per figure and
    an empty result only when it answers the question (the empty summary card fix, #326): built on the Batch 0 branch
    (#262), 12-1 until it merges. Diagram: "One turn" above (the model client). Row: "Model decides, deterministic
    operations run through MCP tools" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Unit tests of the agnostic modules on generated data (#222). Row: "Generated test data from a contract's own
    schema" in [10. Testing](../../../../docs/competencies.md#10-testing) (Built).
  - Column labels from domain message files: every header, field and measure label is a column's message key with
    the registered `en-US` text, registered once in `cli.ts`; `labelOf` is gone (#328 part 1, #317). Diagram: "How it
    fits together" above (`chatRoutes`, the default messages). Row: "Column labels from domain message files" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - A sent Form's amounts in the surface currency: each Form field carries its column's unit (#243; the page's
    rendering is `chat-page`'s). Diagram: "The answer" above. Row: "Generic metadata-driven Form" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Built).
  - Snapshot times ordered as instants: `latestIso` picks a turn's and a replay's `asOf` by `Date.parse`, not by
    text (#344). Diagram: "Conversations, Refresh and row history" above. Row: "Conversation history: reopen a
    conversation from its URL, ..." in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - E2e checks of the built service: [platform-chat-e2e](../e2e/README.md) streams a turn over SSE from this build
    through the real data service (MCP) and a fresh tenant database, and gets the `429` from a server of its own
    (spec 012 T033, Phase 8 #246). Diagram: "How the stack is built" in
    [apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built). Rows: "Chat API with
    SSE streaming" (12-1) and "Rate limiting for the chat routes" (Built) in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api).
- Planned:
  - The chat Lambda on the Claude API (`AI_PROVIDER=claude-api`, its key in AWS Secrets Manager): 12-1, #272 commit 6.
    Diagram: "One turn" above (the model client). Row: "One AI library: provider adapters declare their models, chosen provider first; the Claude API as the demo's provider" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
  - Real settings on Lambda, in the VPC, with secrets read by name and SigV4 to the data service: built and
    unit-tested in `tools-infra` (spec 012 T032a; since #272 commit 6, the secret source's AWS Secrets Manager
    names), not deployed; 12-1: deploys after the spec merges. Diagrams: "How it
    fits together" above (`readSecretSource`, `sigv4Fetch`), tools-infra's
    [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc), and the architecture overview in
    `docs/competencies.md`. Row: "Chat in the VPC with Bedrock and X-Ray interface endpoints" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd) (12-1).
  - One turn's trace seen in CloudWatch Transaction Search: 12-1, after that deploy. Row: "OpenTelemetry traces from
    browser to chat API to model and SQL" in [7. Observability](../../../../docs/competencies.md#7-observability)
    (12-1).
  - Bedrock on the deployed service: after 12-1 (#261); the spend cap (#164) and login (#93) are built, and the
    owner's Bedrock model access waits on AWS account verification. Row: "Amazon Bedrock as a second model provider
    behind ModelClient" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (12-1).
  - The live read of `MODEL_CALLS_PER_DAY` from Parameter Store on the deployed service: after the deploy that adds it
    (#164). Row: "Live settings through a parameter source (Parameter Store on AWS)" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api).
  - A token or cost cap instead of calls (the model client reports no token counts yet): Later, #164 follow-up. Row:
    "Model cost cap for the public demo" in [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost).
  - One shared copy of the data tool table for the service and the eval: Later, #241 (its item 5; Phase 7 Q8). Row:
    "Agnostic layers outside the Form path" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (Later).
  - formatjs and locales for the descriptors' text, after which labels no longer carry the registered text as their
    default: Later, #239 and #352. Row: "Internationalization" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend) (Later).
  - Nx's unit-test inputs miss `tests/support/`, which the unit tests import: Later, #244 (Batch H). Row: "Task
    caching (Nx)" in [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost) (Built; #244 is
    a follow-up).
  - Login as a predefined demo user from the demo's own page: the host's sign-in (Managed Login with PKCE, then
    `POST /session`), spec 014 Phase 4: 12-1, #93. Diagram: "Sign-in and session" above (the browser's side). Row:
    "Login as a predefined demo user (Amazon Cognito)" in [8. Security](../../../../docs/competencies.md#8-security)
    (12-1).
  - Idempotency keys on the write routes, and the OpenAPI document generated from the zod schemas: Later, #115 (a
    stretch). Row: "Idempotency keys, OpenAPI from zod" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Later).
  - Request lifecycle (shared request states, and cancellation by the user or a timeout carried through every layer):
    Later, #96. Row: "Request lifecycle" in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Later).
  - Regenerate a reply in place from a reviewer's note (cut from spec 012, FR-042; asking again is a new turn): Later,
    #249. Row: "Regenerate a reply from a reviewer's note" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Later).

## Terms

- **Token bucket, `traceparent`, span, span kind, semantic conventions, SigV4:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Function URL:** see "Lambda Function URL" in the glossary.
- **Lambda Web Adapter (LWA):** see the glossary; it runs an ordinary HTTP server as a Lambda function.
- **Signed internal context, group role, login, AWS Secrets Manager, secret source, secret-name setting, ADR,
  orchestrator, unit of work:** see the glossary.
- **Model call, daily model-call cap, live setting, parameter source, Parameter Store:** see the glossary.
- **NUL, lone surrogate, storable text:** see the glossary. In short: the two characters PostgreSQL cannot store, and
  text without them, U+FFFD (the replacement character) taking each one's place.
- **`not_stored`:** the reason of a failed turn whose own rows the database refused; it keeps the turn's model calls.
- **MCP (Model Context Protocol):** the standard way a model calls tools; `platform-data-mcp-app` serves the data
  tools.
- **SSE (server-sent events):** the server streams a reply in pieces over one response.
- **Streamable HTTP, tool call, heartbeat, presentation plan, A2UI, catalog, surface, JSON Pointer:** see the
  glossary.
- **Agent loop:** the model and the tools taking turns until the model has what it needs; here in two phases (tools,
  then the presentation plan).
- **JSON Schema:** a JSON description of the shape a value must have; the model is asked to reply in it.
- **Fingerprint:** the SHA-256 of a result's rows, so a later read can tell whether they changed.
- **Action, replay, live sync, tenant login, user path:** see the glossary.
- **Composition point, published action, action rule, turn event, form state, catalog registry, message descriptor,
  shape-only reply, generated fixture:** see the glossary.
- **Builder registry:** the service's lookup from each catalog entry to the function that builds its component.
- **Live component:** a component whose state the user changes, here a `Form`; history shows it only after an action,
  read-only.
- **`23505`:** PostgreSQL's code for a broken unique key.
- **Stale (answer), Refresh, soft delete, change table and change event, read-only pool, RLS:** see the glossary.
- **Rate-limit key, failure fields, red-team suite, compromised model, indirect prompt injection:** see the glossary.
- **Snapshot:** the rows a result held when the turn was answered, saved with their time (`asOf`).
- **Message key, default messages, registered messages:** a message key is the stable, scoped id of one user-facing
  text (`data.expenses.spentOn`); default messages are its `en-US` text, exported by the domain beside its keys; the
  registered messages are the ones `cli.ts` hands the builders (#328).
- **Bridge (label default):** the service fills each label's `defaultMessage` from the registered messages, until the
  i18n work (#352) loads locale files in the browser.
- **Nested descriptor:** a message descriptor given as another's value and formatted first, as the column in a
  measure's "Total {column}".
- **Instant:** a moment in time, whatever offset or number of fractional digits it is written with; two texts can
  name one instant (`13:00:00+01:00` and `12:00:00Z`).
- **Amazon Bedrock, Converse API, inference profile, adaptive thinking, structured output, credential chain:** see the
  glossary.
- **AI library, provider adapter, model module, secret source, secret-name setting:** see the glossary (Workspace and
  workflow).
- **Bitwarden, `bws run`, AWS Secrets Manager:** see the glossary; locally `bws run` puts the Bitwarden project's
  secrets into the environment the `env` secret source reads.
- **Claude API:** Anthropic's own Messages API, the demo's model provider.
- **VPC, interface VPC endpoint, OAC (Origin Access Control), SecureString, cold start, Transaction Search, X-Ray:**
  see the glossary.
- **Eval set:** a fixed, versioned list of prompts with what a correct turn must do, run on every change.
- **Trajectory:** the path a turn took: which model steps, which tool calls with which arguments, in what order.
- **Recording (recorded fixture):** a real model's replies to one eval case, saved so a test can replay them without
  the model.
- **Seed rows:** the expenses a test writes before it runs, so expected figures come from known data.
- **System message:** a message that gives the model its rules, sent before the user's prompt; Phase 1 sends two
  (`TOOLS_PROMPT`, then the date message).
- **Date message:** Phase 1's second system message, naming today's date in `TIME_ZONE` and asking for a period as a
  range of absolute dates: a rolling period ends today, a calendar period keeps its own first and last day (#326, PR
  #341 review).
- **Rolling and calendar periods:** see the glossary.
- **Empty result, `capstone_run`:** see the glossary. In short: an empty result is a tool result that matched no rows;
  `capstone_run` is the developer's shell function that starts one `bws run` process with the local Bitwarden token.
- **Clock (`clock`):** the turn route's option for reading the time; the system clock unless a test fixes it.
- **Eval day (`EVAL_TODAY`):** the fixed day, 2026-10-14, every eval run takes as today, so relative periods in the
  cases have one right answer.
- **Grounding:** the figure an eval case must show, which the test sums from the seed rows itself.
- **Chat template:** the pattern a model uses to lay out the messages it is sent as one text; some read only the
  first system message as the system prompt.
- **`x-amz-content-sha256`:** the header carrying the hex SHA-256 of a request body; AWS checks it when the request is
  signed.
- **Security group:** an AWS firewall attached to a resource, naming which sources may connect on which ports.
- **Egress subnet:** a VPC subnet whose resources can reach out (here over IPv6) but cannot be reached from outside.
- **CDK context flag:** a value passed to `cdk synth` or `cdk deploy` (`-c name=value`) that the stack code reads.
- **E2e (end-to-end) test:** a test that runs the built service as a process and calls it from outside, as a caller
  does.
- **Scripted fake model:** `tools-test-e2e`'s `fake-ollama`, a stand-in model server that answers from a replies file.
- **OpenTelemetry (OTel), tenant, Nx, smoke test:** see the glossary.
- **Role key, role access, persona:** see the glossary (Data); the signed role is the role key on the caller's
  profile.
- **Caller, active person, deny by default and public allow-list, token endpoint, session cookie (`HttpOnly`),
  penalty box:** see the glossary. In short: the caller is the signed-in person a protected request acts as; an
  active person is a login that may sign in and act; deny by default means every route needs a caller unless it is
  on the short public list; the token endpoint is where a one-time sign-in code is traded for tokens; the session
  cookie holds the access token where the page's script cannot read it; the penalty box is `aws-jwt-verify`'s
  10-second wait before it fetches the keys again after a token named an unknown key.
- **JWT, JWKS, PKCE, Managed Login v2, Origin (request header), `Cache-Control: private, no-store`:** see the
  glossary.
- **Composition module, option registry, strategy pattern:** see the glossary; here `cli.ts` and its `AUTH_OPTIONS`,
  and the `AuthStrategy` interface.
- **`AUTH_MODE`, sign-in option:** the setting that picks how the service learns who is calling, and each way it can
  (`cognito`, `local`); see Sign-in and session.
- **Persona, account menu:** see the glossary; the host's name menu, given by its sign-in option, is how a local run
  picks the persona.
- **Person cookie (`capstone_local_person`):** the `local` option's cookie naming the persona a local run acts as;
  `POST /session` sets it and `DELETE /session` clears it.
- **`Secure`, `SameSite=Strict`, `Max-Age` (cookie attributes):** `Secure` lets the browser send a cookie only on a
  secure origin (HTTPS); `SameSite=Strict` keeps other sites' pages from sending it; `Max-Age` is how many seconds it
  lasts (`0` removes it at once; without one it lasts until the browser closes).
- **Secure origin:** a page address the browser trusts as private: HTTPS or, in most browsers, `localhost`. Safari
  does not treat `http://localhost` as secure for `Secure` cookies, so it drops them there.
