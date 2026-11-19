# platform-shared-telemetry

The OpenTelemetry SDK side for platform apps (spec 013 FR-016, FR-017, contracts/aws-infra-and-cli.md 4.2-4.3): at
startup an app calls `startTracing`, which registers a tracer provider, the AsyncLocalStorage context manager and
the W3C propagator, and, when `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set, a SigV4-signed OTLP exporter that sends
each span to X-Ray. Spans themselves are made through `platform-shared-tracing`'s `inSpan`. It also gives a
SigV4-signing `fetch` (`sigv4Fetch`) for calls to an IAM-authorized endpoint, with the exporter's signing setup
(spec 012 Phase 7). It is an adapter
(`type:adapters`, `runtime:node`) and the only project that depends on the OpenTelemetry SDK and the AWS signing
packages.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/296341d3-5679-4e66-ac97-8ec546984014/version/v0.1/edit)

```mermaid
flowchart LR
  app(["platform-db-migrate-app,<br/>platform-chat-app,<br/>platform-data-mcp-app"]) --> start["startTracing(options)<br/>(start-tracing.ts)"]
  start -->|"endpoint and AWS_REGION set"| exporter["SigV4OtlpTraceExporter<br/>(sigv4-otlp-trace-exporter.ts)"]
  start --> provider["TracerProvider +<br/>SimpleSpanProcessor"]
  start --> register["registerGlobalTracing<br/>(platform-shared-tracing)"]
  provider --> exporter
  exporter -->|"ProtobufTraceSerializer, SignatureV4 (xray),<br/>POST application/x-protobuf"| xray[("X-Ray OTLP endpoint")]
  chat["chat POST /traces"] --> relay["relayedSpan + relayResource<br/>(relayed-span.ts)"]
  relay -->|"Tracing.exportSpans"| exporter
  mcpclient(["platform-chat-app MCP client,<br/>DATA_MCP_AUTH=aws_iam"]) --> sigv4["sigv4Fetch({ service, region })<br/>(sigv4-fetch.ts)"]
  sigv4 -->|"SignatureV4 (lambda), same setup as the exporter"| url[("data-mcp Function URL<br/>(AWS_IAM)")]
```

## Exports

| Export | Purpose |
|---|---|
| `startTracing({ serviceName, serviceVersion?, env, exporter? })` | registers tracing for the process; returns a `Tracing` |
| `Tracing` | `resource`, `exportSpans(spans)`, `forceFlush()`, `shutdown()` (flushes, stops the provider, removes the globals) |
| `TRACES_ENDPOINT` | `'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT'`, the OpenTelemetry standard variable |
| `SigV4OtlpTraceExporter` | a `SpanExporter` that serializes spans as OTLP protobuf, signs the request with SigV4 for service `xray`, and POSTs it |
| `relayedSpan(input, resource)` | a finished span made elsewhere (the browser), as the exporter takes it |
| `relayResource(serviceName)` | the resource naming the service that made relayed spans, e.g. `capstone-browser` |
| `sigv4Fetch({ service, region, credentials?, fetch? })` | a `fetch` that signs each request with SigV4 for `service` and `region` (method, host, path, query, every header already set, and the body), then sends it; see below |
| `RelayedSpanInput`, `ReadableSpan`, `Env`, `TracingOptions`, `SigV4OtlpTraceExporterOptions`, `SignedFetch`, `Sigv4FetchOptions` | types |

### `sigv4Fetch`

`platform-chat-app` uses it with service `lambda` to call the data-mcp service's Function URL, whose `AWS_IAM` auth
refuses any call not signed by a role allowed to invoke it
([ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 3). The chat
service wraps its MCP client's `fetch` in it only when its setting `DATA_MCP_AUTH` is `aws_iam`; the HMAC context
headers are set first, so SigV4 signs them with the rest.

- `credentials` default to the AWS SDK's default chain (`defaultProvider()`), the Lambda role on AWS; `fetch`
  defaults to Node's own (tests pass a stand-in).
- Only a text body is signed (the MCP client sends JSON-RPC as text); any other body throws a `TypeError`, since it
  could not be hashed as sent.
- The signer is the same `SignatureV4` setup as `SigV4OtlpTraceExporter`.

## Settings

| Variable | Rule |
|---|---|
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | unset: spans are made (ids in every log line) but sent nowhere. Set: the OTLP traces URL, e.g. `https://xray.us-east-1.amazonaws.com/v1/traces` |
| `AWS_REGION` | required when the endpoint is set; the region the request is signed for. `startTracing` throws naming both variables otherwise |

Credentials come from the AWS SDK's default chain (`defaultProvider()`): the Lambda role in AWS, a profile locally.
X-Ray needs Transaction Search turned on and the caller allowed `xray:PutTraceSegments`.

- Each ended span is sent at once (`SimpleSpanProcessor`), not batched: a Lambda instance may freeze before a batch
  timer fires (critique R2-C26). Apps call `forceFlush()` after each request and `shutdown()` before exit.
- A non-2xx answer or a network failure fails that export (`the OTLP endpoint answered HTTP <status>`); the app's
  work is not affected.

## Tests

```bash
pnpm nx run platform-shared-telemetry:unit
```

`src/tests/` checks the exporter's signature and body against a stubbed `fetch` (no network), `startTracing`'s
registration and restart in one process, relayed spans, and `sigv4Fetch` against a local HTTP server standing in for
the Function URL (an `authorization` header for service `lambda` covering the headers already set, the body sent
unchanged, a non-text body refused). In-memory exporters come from `tools-observability`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md),
[ADR 0068](../../../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (the X-Ray endpoint and
the signed data-mcp calls).

- Implemented:
  - Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray, with no collector: Built. Diagram: "How it
    fits together" above (`startTracing`, `SigV4OtlpTraceExporter`). Row: "Manual OpenTelemetry spans (HTTP server,
    SQL, model) and a SigV4-signed OTLP exporter for X-Ray, no collector" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (Built).
  - Browser spans relayed through the same-origin chat service: Built (with `platform-chat-app`). Diagram: "How it
    fits together" (`chat POST /traces`, `relayedSpan`). Row: "Browser spans relayed through the same-origin chat
    service (`POST /traces`)" in [7. Observability](../../../../docs/competencies.md#7-observability) (Built).
  - Health and browser spans exported live to Transaction Search: Built; seen in `aws/spans` in T030 (2026-11-13).
    Diagram: "How it fits together" (the X-Ray OTLP endpoint). Row: "OpenTelemetry traces from browser to chat API to
    model and SQL, in X-Ray/CloudWatch" in [7. Observability](../../../../docs/competencies.md#7-observability)
    (12-1, for the model and SQL spans below).
  - `sigv4Fetch`, so the chat service's MCP calls pass the data-mcp Function URL's `AWS_IAM` auth: built and
    unit-tested in spec 012 Phase 7 (#221); not yet deployed. Diagram: "How it fits together" (`sigv4Fetch`). Rows:
    "Signed internal context; prompt-injection threat model" in
    [8. Security](../../../../docs/competencies.md#8-security) and "Chat in the VPC with Bedrock and X-Ray interface
    endpoints, a data-mcp Lambda only chat may call, secrets by name and a rotatable context key" in
    [5. Cloud, CI and CD](../../../../docs/competencies.md#5-cloud-ci-and-cd) (both 12-1).
- Planned:
  - Model and SQL spans in the same trace on AWS: 12-1, spec 012. Built in code and tested hop by hop (spec 012
    Phase 7: `trace-correlation.test.ts` in `platform-chat-app` and in `platform-data-mcp-app` check that each hop
    carries the caller's trace on); the chat and data-mcp Lambdas that export it through the X-Ray endpoint are synthesized in the
    CDK stack but not deployed, so no such trace has been seen in Transaction Search yet. Diagram: "How it fits
    together". Row: "OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (12-1).
  - A route to X-Ray for the IPv6-only migration job: Later, #112 (operability). ADR 0068 adds an X-Ray interface
    endpoint, but only the chat and data-mcp services may reach it; the migration job still exports no spans (ADR 0063
    item 5 stands for it). Diagram: "How it fits together" (`platform-db-migrate-app`). Row: "Manual OpenTelemetry
    spans (HTTP server, SQL, model) and a SigV4-signed OTLP exporter for X-Ray, no collector" in
    [7. Observability](../../../../docs/competencies.md#7-observability) (Built).

## Terms

- **SigV4, OTLP, exporter, X-Ray, Transaction Search, tracer provider, context manager, Lambda Function URL,
  Interface VPC endpoint, credential chain, MCP, JSON-RPC, signed internal context:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **`AWS_IAM` auth (Function URL):** every call must be SigV4-signed by a role allowed to invoke the function; any
  other call is refused before the function runs.
- **Signing name (service):** the AWS service a SigV4 signature is made for, such as `xray` or `lambda`.
- **Resource:** the attributes naming the service that made a span (`service.name`, `service.version`).
- **OpenTelemetry, span, Amazon Bedrock, VPC, indirect prompt injection:** see the glossary.
- **Collector (OpenTelemetry):** a separate process that receives spans and forwards them; this library sends them
  straight to X-Ray instead.
- **CloudWatch:** AWS's logs, metrics and alarms; Transaction Search is part of it.
- **Prompt-injection threat model:** spec 012's list of ways text the model reads could try to steer it, with the
  check for each.
