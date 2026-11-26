# platform-data-mcp-app

The read-only data service the chat agent calls through MCP (Model Context Protocol, the standard way a model calls
tools; spec 012 research R2). It offers three tools over one stateless `POST /mcp` endpoint: describe the datasets,
query a dataset, and summarize one. It reads `fin` with the read-only `fin_rdr_lgn` login on a pool whose every
transaction is read only, and only for the user named in a signed internal context it checks on every request. It is a
platform app (`scope:data-mcp`, `type:app`, `runtime:node`).

Spec 012 Phase 1 (T002) scaffolded it with `create-platform-app`; Phase 3 (T012, #216) added the MCP endpoint and the
tools. T027 added its failed-data-command logging (Phase 6, #219). Phase 7 (#221) adds what it needs on AWS: T032a
builds the `capstone-demo-data-mcp` Lambda behind an `AWS_IAM` Function URL only the chat service may call, its
secrets read by name (since #272 through the secret source, never from files,
[ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)), and a second context key for rotation; T031
adds its trace test. The Lambda is
built and unit-tested in `tools-infra`, not deployed.

## How it fits together

One tool request, from the chat service's signed call to the reply:

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/87d5871a-2dfe-4d2c-8a70-6b80b7df25c7/version/v0.1/edit)

```mermaid
sequenceDiagram
  participant chat as platform-chat-app<br/>(signingFetch)
  participant route as POST /mcp<br/>(mcp-route.ts)
  participant iam as verifyInternalContext<br/>(platform-shared-iam-data)
  participant tools as McpServer and data tools<br/>(data-tools.ts)
  participant fin as listDataset, summarizeDataset<br/>(platform-shared-fin-data)
  participant pg as fin_rdr_lgn pool, readOnly<br/>(platform-shared-postgres)
  chat->>route: JSON-RPC body, x-capstone-context, x-capstone-sig, traceparent
  alt not POST
    route-->>chat: 405, allow POST
  else body over 64 KiB
    route-->>chat: 413
  else POST within the limit
    route->>iam: headers, method, path, exact body bytes, replay cache
    iam-->>route: signed userId, role and traceparent, or InternalContextError
    alt missing header or bad signature
      route-->>chat: 401, reason only
    else malformed, expired, request mismatch or replayed
      route-->>chat: 403, reason only
    else signed role with no access in fin (roleAccess, from roleAccessOf)
      route-->>chat: 403 unknown_role
    else body not JSON
      route-->>chat: 400 invalid_input
    else verified
      route->>tools: new stateless server per request, span mcp.request under the signed traceparent
      tools->>fin: withDataContext(signed user, platform-data-mcp-app), page cut to TABLE_ROW_LIMIT
      fin->>pg: SELECT in a read-only transaction, RLS limits rows to the user
      pg-->>fin: rows
      fin-->>tools: rows or summary result with totalRows
      tools-->>route: structuredContent (the full result) and the result's shape as text, or isError with the refusal
      route-->>chat: JSON-RPC reply as JSON, not a stream
    end
  end
```

- `src/main.ts` checks the settings and the secret source (`readSecretSource`, `platform-shared-secrets`), every error
  at once, then starts tracing and serves. The `fin_rdr_lgn` pool (`lazyDatabase`, `platform-shared-postgres`) and
  the context keys are made on the first `/mcp` call, so the service starts (and answers `/health`) before any secret
  is reachable. The pool connects as the tenant's `fin_rdr_lgn` login, named from `DATABASE_URL`'s database
  (`tenantLoginUrl`), as `platform-chat-app` names its own, so both services take the same URL.
- The context keys are one or two secrets: the one `INTERNAL_CONTEXT_CURRENT_SECRET` names, and the one
  `INTERNAL_CONTEXT_PREVIOUS_SECRET` names when set. `verifyInternalContext` accepts a signature made with either, so the key can rotate without downtime.
- `src/mcp-route.ts` checks the signed internal context before any MCP or database work, then the signed role
  against `roleAccess`, which `main.ts` hands in as `platform-shared-fin-data`'s `roleAccessOf` (derived from `fin`'s
  declared role access, so the route names no role); then it gives each request its own `McpServer` and a stateless
  Streamable HTTP transport (no session id) that replies with JSON. Until spec 014 Phase 5 every role with access
  reads through the same `fin_rdr_lgn` pool, under row-level security.
- `src/data-tools.ts` registers the three tools. Each call reads in its own transaction through `withDataContext`,
  as the signed user and as the app `platform-data-mcp-app` (seeded by iam migration 0002). The user id never comes
  from a tool argument.

## Interface

| Request | Answer |
|---|---|
| `GET /health` | `200 { "status": "ok" }` |
| `POST /mcp` with a valid signed context and an MCP JSON-RPC body | the MCP reply as `application/json` |
| `/mcp` with another method (`GET`, `DELETE`) | `405 { "error": "method not allowed" }` with `allow: POST`: there is no session to stream or end |
| `POST /mcp` over 64 KiB | `413 { "error": "payload too large" }` |
| missing header, or a bad signature | `401 { "error": "<reason>" }`: `missing_header`, `bad_signature` |
| a malformed (a missing role included), expired (outside 60 s), mismatched (method, path or body) or replayed context | `403 { "error": "<reason>" }`: `malformed_context`, `expired`, `request_mismatch`, `replayed`, `replay_cache_full` |
| a verified context whose signed role has no access in `fin` (`system`, or any key `fin`'s `domain()` does not declare) | `403 { "error": "unknown_role" }`, before any tool or database use, logged at warn with the reason and the signed trace id, never the role (spec 014, [ADR 0090](../../../../docs/adr/0090-roles-declared-in-the-schema-dsl.md)) |
| a signed body that is not JSON | `400 { "error": "invalid_input" }` |
| a path no route has | `404 { "error": "not found" }` |

A refused context logs only its reason, never a header. Every response carries `x-request-id`. Every request is a
server span (`<METHOD> <path>`); a verified `/mcp` call runs inside an `mcp.request` span whose parent is the
**signed** `traceparent`, not the plain header, so its SQL spans and the `trace_id` it records join the caller's turn.

### Tools

| Tool | Input | Result |
|---|---|---|
| `describe_datasets` | none | `{ datasets }`: each `fin` dataset's metadata: its columns with role, type, sortable flag, filter operators, aggregates and unit; the actions it publishes (name, field keys and rules, #222); and whether it keeps a history |
| `query_dataset` | a dataset query (`runtime-agnostic-shared-data-contracts` `datasetQuery`) | a rows result: a page no larger than `TABLE_ROW_LIMIT` (a larger page asked for is cut to it), `totalRows` counting every match, and a `ref` on every row |
| `aggregate_dataset` | a summary query (`summaryQuery`) | a summary result: counts, sums, averages, minimums or maximums, over every match or per group |

- A read comes back twice: as `structuredContent`, the full result the chat service renders from, and as text, the
  JSON of its shape only (`resultShape` from `runtime-agnostic-shared-data-contracts`: `resultId`, `kind`, `dataset`,
  column keys and types, `rowCount`, `totalRows`, `asOf`), never a row value (#222; spec 012 FR-039 and
  contracts/answer-plan.md, "Phase 1 tool replies are shape-only"). The text
  is what a model reads, so text stored in a row cannot instruct it. `describe_datasets` gives its metadata both ways.
  The tool descriptions still say the tools return rows and totals: true for an MCP client that reads
  `structuredContent`; the chat service's tools prompt tells its model it sees shapes only.
- A query the metadata refuses (`QueryRefusedError`) returns `isError: true` with the refusal, which names allowed
  column keys and operators, never a value sent, so the model can correct its query. It is logged as
  `data tool refused` with the signed trace id and its failure fields (spec 012 FR-020, Phase 6, #219).
- Any other failure (a `DatabaseQueryError`, or a `RequestContextError` for a user not in `iam.users`) is logged as
  `data tool failed` with the signed trace id and its failure fields only (`failureFields`, from
  `platform-shared-iam-data` through `platform-shared-fin-data`'s re-export: `errorName`, `errorCode`,
  `constraintName`), and returns `isError: true` with "the data
  query failed". An error outside a tool is logged as `request failed` with the same fields, never its message.
- No tool writes. The pool is `readOnly: true` (`default_transaction_read_only = on`) and `fin_rdr_grp` holds only
  `SELECT` grants, so a write would fail twice over.

## Settings

All missing or invalid settings are reported at once, and the service exits 1 before listening.

| Variable | Default | Rule |
|---|---|---|
| `PORT` | 3000 | integer from 1 to 65535 |
| `SHUTDOWN_TIMEOUT_MS` | 10000 | integer, 0 or more |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, or `error` |
| `DATABASE_URL` | required | `postgres:` or `postgresql:` URL with no password (one with a password is refused); its value never appears in an error. It names the host and the tenant database; the pool connects as `<database>_fin_rdr_lgn` (`tenantLoginUrl`), so any user name in it is replaced |
| `FIN_READER_PASSWORD_SECRET` | `LOCAL_FIN_READER_PASSWORD` | the name, in the secret source, of the `fin_rdr_lgn` login's password |
| `INTERNAL_CONTEXT_CURRENT_SECRET` | `INTERNAL_CONTEXT_SECRET_CURRENT` | the name of the signed internal context's key (32 bytes or more), the key the chat service signs with now |
| `INTERNAL_CONTEXT_PREVIOUS_SECRET` | unset | the name of the key before the last rotation, also accepted while both services move to the new one; unset locally, so local runs have one key |
| `SECRET_SOURCE` | `env` | `env` or `aws-secrets-manager`: where the password and the context keys are read ([platform-shared-secrets](../../../../libs/platform/shared/secrets/README.md)) |
| `TABLE_ROW_LIMIT` | 200 | integer, 1 or more: the most rows one `query_dataset` call returns |

The settings are read with the shared settings reader (`runtime-agnostic-shared-config`). No secret is a setting's
value or a file ([ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md)): each `*_SECRET` setting
names a secret, read through the secret source `SECRET_SOURCE` picks (the process environment locally, AWS Secrets
Manager on AWS). The defaults are the names the local Bitwarden project and the e2e runs use. At start only the
settings are checked; a failed secret read is not kept, so the next request tries the secret source again.
`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `AWS_REGION` turn on sending spans, as in `platform-chat-app`.

## On AWS Lambda

Built and unit-tested in `tools/infra/src/demo-stack.ts` (spec 012 T032a), not deployed; `deploy.yml` deploys it after
the spec merges ([ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 3).

- **The function:** `capstone-demo-data-mcp`, Node 22 on arm64, 30 s timeout (one MCP request is one read). The
  Lambda Web Adapter layer starts the server through `run.sh` (`#!/bin/sh` then `exec node main.js`, mode 755), which
  `build.config.ts` `files: ['run.sh']` copies beside `main.js`, and waits for `/health` before the first request.
- **The Function URL:** `AWS_IAM` auth and `BUFFERED` (each reply sent whole; MCP replies are JSON, not a stream). Only
  the chat service's role is granted it (`grantInvokeUrl`: `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction`);
  the chat service signs each call with SigV4 for service `lambda` on top of the signed internal context, and any
  other call is refused before the function runs. The URL passes `/mcp` as the service routes it.
- **Network:** in the VPC's egress subnets with its own security group, reaching PostgreSQL on 5432 and X-Ray through
  an interface endpoint; AWS Secrets Manager over IPv6 through its dual-stack endpoint.
- **Settings:** `DATABASE_URL` names database `demo` with TLS and no login, `SECRET_SOURCE=aws-secrets-manager`, and
  three `*_SECRET` settings naming Secrets Manager secrets (`DATA_MCP_SECRETS` in `tools/infra/src/demo-stack.ts`):
  `FIN_READER_PASSWORD_SECRET` (`capstone/demo/postgres/demo_fin_rdr_lgn`), `INTERNAL_CONTEXT_CURRENT_SECRET`
  (`capstone/demo/context/current`) and `INTERNAL_CONTEXT_PREVIOUS_SECRET` (`capstone/demo/context/previous`). Its
  role may read exactly those three secrets (`secretsmanager:GetSecretValue`); the secrets are listed in tools-infra's
  [Secrets in AWS Secrets Manager](../../../../tools/infra/README.md#secrets-in-aws-secrets-manager).
- **Traces:** `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is X-Ray's `/v1/traces`, so its spans join the chat turn's trace in
  X-Ray; whether that path works through the endpoint is checked live after the deploy.
- **Rotating the context key:** put the new key into `previous`, update this service's configuration, swap the slots,
  then update chat's (the steps are in tools-infra's README,
  [Rotating the context secret](../../../../tools/infra/README.md#rotating-the-context-secret)).

The whole AWS layout, chat and this service together, is the diagram in tools-infra's README,
[Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc).

## How to run and test

```bash
pnpm nx run platform-data-mcp-app:lint
pnpm nx run platform-data-mcp-app:typecheck
pnpm nx run platform-data-mcp-app:typecheck-unit
pnpm nx run platform-data-mcp-app:unit                  # src/tests/: settings, /mcp refusals, the row cap
pnpm nx run platform-data-mcp-app:typecheck-functional
pnpm nx run platform-data-mcp-app:functional            # tests/functional/; needs Docker Desktop running
pnpm nx run platform-data-mcp-app:build
```

- Unit tests: every setting and every error at once; `/mcp` refusing a missing context (401), a changed body, a
  context outside the window and a replay (403), a signed body that is not JSON (400) and an oversized one (413); and
  the page cut to the row limit.
- Functional tests make a migrated `iam` + `fin` tenant through `tools-test-isolated`, seed expenses for two users,
  and serve the app on a free port with a `readOnly` `fin_rdr_lgn` pool. They call it with the MCP SDK client through a
  signing fetch, as `platform-chat-app` does: exactly the three tools are listed, `describe_datasets` returns the
  `fin` metadata, `query_dataset` returns only the signed user's rows, each with a `ref`, capped at the limit with the
  full `totalRows`, another user sees only theirs, `aggregate_dataset` totals match the seeded amounts, a refused
  query comes back as a tool error and is logged by its reason, and a read for an unknown user is logged as a request
  context error.
- `red-team.test.ts` is the MCP side of the red-team suite (spec 012 FR-039, Phase 6, #219), against the real service
  with an injected instruction stored in an expense description: a call to a write tool is an error and the rows are
  unchanged; an owner argument or an owner-column filter is refused, and no reply holds another user's row;
  SQL-injection strings are bound parameters as filter values (no rows) and refused as column keys; and an unsigned,
  tampered or expired `tools/list` or `tools/call` is refused with its reason's status before any database use, as
  are a tampered role (401 `bad_signature`), a signed context without a role (403 `malformed_context`) and a signed
  role with no access in `fin` (403 `unknown_role`, spec 014). The
  chat side is `platform-chat-app`'s `red-team.test.ts`.
- `trace-correlation.test.ts` is SC-008's data-mcp hop (spec 012 T031, Phase 7 #221): a request signed with the
  caller's `traceparent` keeps that trace in its `POST /mcp` server span, its `mcp.request` span (whose parent is the
  signed span id), its `db.*` reads, and its `data tool refused` log line. The chat hop is `platform-chat-app`'s test
  of the same name.
- `platform-shared-iam-data`'s unit tests check the two-key check: a context signed with the previous key is
  accepted, one signed with a key in neither slot is `bad_signature`.
- `platform-shared-postgres`'s functional tests check that a `readOnly` pool refuses a write.

The service's e2e tests are in [platform-data-mcp-e2e](../e2e/README.md): its build output on a fresh tenant
database, with the passwords and signing key `with-postgres` generates into environment variables, called with
signed requests (spec 012
T034, Phase 8, #246).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0041](../../../../docs/adr/0041-mcp-tools-through-an-agent-host.md) (MCP tools through an agent
host), [ADR 0089](../../../../docs/adr/0089-secrets-off-the-file-system.md) (secrets off the file system, through
the secret source; it supersedes [ADR 0043](../../../../docs/adr/0043-secrets-injected-as-files.md) for files),
[ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (this service on Lambda
behind an `AWS_IAM` URL, secrets by name, two context keys). Each item below names its row and that row's section.

- Implemented:
  - The tool side of the agent host: three read-only tools over stateless Streamable HTTP, a read-only pool, the row
    cap (spec 012 Phase 3, #216). Diagram: "How it fits together" above. Row: "Agent host with MCP tools over
    deterministic operations" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (12-1).
  - The tools run `platform-shared-fin-data`'s metadata-checked reads; the model only picks the tool and its
    arguments (spec 012 Phase 3, #216). Diagram: "How it fits together" above (`listDataset`, `summarizeDataset`).
    Row: "Model decides, deterministic operations run through MCP tools" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Every `/mcp` request's signed internal context is checked, and only the signed user is read (spec 012 Phase 3,
    #216); since spec 014 Phase 2 (#271) a signed role with no access in `fin` is refused 403 `unknown_role` before
    any database use (`mcp-route.unit.ts`, `red-team.test.ts`). Diagram: "How it fits together" above
    (`verifyInternalContext`). Row: "Signed internal context;
    prompt-injection threat model" in [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - Refusals and failures logged by their failure fields (spec 012 Phase 6, #219, on the spec branch). Diagram: "How
    it fits together" above (`isError` with the refusal). Row: "Failed data commands logged with the request's trace,
    never values" in [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api) (Built).
  - The MCP side of the prompt-injection red-team suite: injected writes, cross-owner probes, SQL-injection strings
    and unsigned, tampered or expired calls (spec 012 Phase 6, #219, on the spec branch). Diagram: "How it fits
    together" above (the 401 and 403 refusals). Row: "Small AI eval set and prompt-injection red-team suite" in
    [10. Testing](../../../../docs/competencies.md#10-testing) (Built).
  - Traces from browser to chat API to this service to SQL, checked per hop: this service's hop is
    `trace-correlation.test.ts`, its spans and log lines under the signed trace (spec 012 T031, Phase 7 #221, on the
    spec branch). Diagram: "How it fits together" above (`mcp.request` under the signed `traceparent`). Row: "OpenTelemetry
    traces from browser to chat API to model and SQL" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (12-1).
  - Two context keys, so the key rotates without downtime: `INTERNAL_CONTEXT_PREVIOUS_SECRET` (spec 012 T032a,
    Phase 7 #221, on the spec branch; a secret name since #272 commit 4). Diagram: "How it fits together" above (`verifyInternalContext`). Row: "Signed
    internal context; prompt-injection threat model" in [8. Security](../../../../docs/competencies.md#8-security)
    (12-1).
  - Shape-only tool replies: each read's text is its `resultShape`, never a row value (spec 012 Phase 4a, #222).
    Diagram: "How it fits together" above (the tools' reply). Row: "Shape-only tool replies" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems) (Built).
  - Published actions: `describe_datasets` lists each dataset's actions and whether it keeps a history (#222).
    Diagram: "How it fits together" above (the data tools). Row: "Published actions" in
    [4. Data](../../../../docs/competencies.md#4-data) (Built).
  - E2e checks of the built service from outside: stateless Streamable HTTP, exactly the three read tools, unsigned,
    forged and replayed calls refused, SQL text in a filter read as a value (spec 012 T034, Phase 8, #246, on the spec
    branch), in [platform-data-mcp-e2e](../e2e/README.md). Diagram: "How the stack is built" in
    [apps/web/ui/chat/e2e/README.md](../../../web/ui/chat/e2e/README.md#how-the-stack-is-built). Rows: "Agent host
    with MCP tools over deterministic operations" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) and
    "Signed internal context; prompt-injection threat model" in
    [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - The password and context keys named by `*_SECRET` settings and read through the secret source, the pool made on
    first use, and the shared settings reader (#272 commit 4). Diagram: "How it fits together" above (the
    `fin_rdr_lgn` pool, `verifyInternalContext`). Rows: "Secrets never committed and never in a file" (Built) and
    "Secrets read through one injected secret source" (12-1) in
    [8. Security](../../../../docs/competencies.md#8-security).
- Planned:
  - The pool chosen by the signed role: one read pool per login base, built in `main.ts` in a loop over `fin`'s
    `ROLE_KEYS` (`audit_rdr_lgn` for an Auditor, `fin_rdr_lgn` for a member), with no branch on a role name (spec 014
    Phase 5, T016): 12-1. Diagram: `platform-shared-iam-data`'s
    [Roles, titles and personas](../../../../libs/platform/shared/iam-data/README.md#roles-titles-and-personas)
    (Phase 5). Row: "Login as a predefined demo user (Amazon Cognito)" in
    [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - The tools take their datasets and readers as parameters, handed in by `main.ts`, so only `main.ts` names `fin`;
    the data-service tests on generated data: Later, #241. Row: "Agnostic layers outside the Form path" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture).
  - Deployed on Lambda (`capstone-demo-data-mcp`) behind a `BUFFERED` `AWS_IAM` Function URL only chat may call, its
    secrets read by name, its spans to X-Ray: built and unit-tested in `tools-infra` (spec 012 T032a; since #272
    commit 6, the secret source's AWS Secrets Manager names), not deployed; 12-1, deploys after the spec merges.
    Diagram: tools-infra's
    [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc). Rows: "Chat in the VPC with Bedrock and X-Ray
    interface endpoints, a data-mcp Lambda only chat may call, secrets by name and a rotatable context key" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd) (12-1) and "Secrets read by name on AWS,
    so each service's role names exactly its own secrets" in
    [8. Security](../../../../docs/competencies.md#8-security) (12-1).
  - One trace from the browser through this service seen in CloudWatch Transaction Search: 12-1, after that deploy.
    Row: "OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (12-1).
  - One shared copy of the tool table for this service and the chat eval set's tools: Later, #241 (its item 5). Row:
    "Agnostic layers outside the Form path" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture) (Later).

## Terms

- **MCP (Model Context Protocol), MCP server, Streamable HTTP, tool call, signed internal context:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Stateless:** the server keeps no session between requests, so each `POST /mcp` stands alone.
- **E2e (end-to-end) test:** a test that drives a built app the way a caller does, from outside.
- **`with-postgres`:** the `tools-test-e2e` bin that runs a command against a throwaway database, with generated
  secrets in environment variables.
- **Migration job, tenant:** see the glossary.
- **Secret source, secret-name setting, Bitwarden, AWS Secrets Manager:** see the glossary.
- **JSON-RPC:** the request-and-reply message format MCP uses: a method name, its parameters, and an id.
- **`structuredContent`:** an MCP tool result's data as a JSON object, beside its text.
- **Row cap (`TABLE_ROW_LIMIT`):** the most rows one query returns; `totalRows` still counts every match.
- **`traceparent`, span, RLS, group role, login, read-only pool, ADR:** see the glossary.
- **Failure fields, red-team suite, indirect prompt injection:** see the glossary.
- **Shape-only reply, published action:** see the glossary.
- **Role key, role access, login base (role base):** see the glossary (Data); a role with access is one `fin`'s
  `domain()` call declares.
- **Function URL:** an HTTPS address for one AWS Lambda function (glossary: "Lambda Function URL"). **IAM-authenticated
  (`AWS_IAM`):** only callers with AWS credentials allowed by a policy can reach it; each call must be SigV4-signed.
- **Lambda, Lambda Web Adapter (LWA), VPC, interface VPC endpoint, dual-stack, SecureString, SigV4, X-Ray,
  Transaction Search, cold start:** see the glossary.
- **`BUFFERED` (Function URL):** the whole reply is sent at once, not streamed as it is written.
- **Key rotation:** replacing a key without downtime, while the old key is still accepted for a while.
- **Security group:** an AWS firewall attached to a resource, naming which sources may connect on which ports.
- **Egress subnet:** a VPC subnet whose resources can reach out but cannot be reached from outside.
