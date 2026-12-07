# platform-shared-telemetry

The OpenTelemetry SDK side for platform apps (spec 013 FR-016, FR-017, contracts/aws-infra-and-cli.md 4.2-4.3): at
startup an app calls `startTracing`, which registers a tracer provider, the AsyncLocalStorage context manager and
the W3C propagator, and, when `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set, a SigV4-signed OTLP exporter that sends
each span to X-Ray.

- **Spans:** Spans themselves are made through `platform-shared-tracing`'s `inSpan`.
- **Signed calls:** It also gives a SigV4-signing `fetch` (`sigv4Fetch`) for calls to an IAM-authorized endpoint,
  with the exporter's signing setup (spec 012 Phase 7).
- **Layer:** It is an adapter (`type:adapters`, `runtime:node`) and the only project that depends on the
  OpenTelemetry SDK and the AWS signing packages.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/296341d3-5679-4e66-ac97-8ec546984014)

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

---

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
([ADR 0068](../../../../docs/adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 3).

The chat service wraps its MCP client's `fetch` in it only when its setting `DATA_MCP_AUTH` is `aws_iam`; the HMAC
context headers are set first, so SigV4 signs them with the rest.

- `credentials` default to the AWS SDK's default chain (`defaultProvider()`), the Lambda role on AWS; `fetch`
  defaults to Node's own (tests pass a stand-in).
- Only a text body is signed (the MCP client sends JSON-RPC as text); any other body throws a `TypeError`, since it
  could not be hashed as sent.
- The signer is the same `SignatureV4` setup as `SigV4OtlpTraceExporter`.

---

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

---

## Tests

```bash
pnpm nx run platform-shared-telemetry:unit
```

`src/tests/` checks the exporter's signature and body against a stubbed `fetch` (no network), `startTracing`'s
registration and restart in one process, relayed spans, and `sigv4Fetch` against a local HTTP server standing in for
the Function URL (an `authorization` header for service `lambda` covering the headers already set, the body sent
unchanged, a non-text body refused). In-memory exporters come from `tools-observability`.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: the one above and the overview in that file.

- **Decisions:** [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [ADR 0068](../../../../docs/adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (the X-Ray
  endpoint and the signed data-mcp calls)

### Implemented

- **[Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray](../../../../docs/competencies.md#manual-opentelemetry-spans-and-a-sigv4-signed-otlp-exporter-for-x-ray):**
  the SigV4-signed OTLP exporter for X-Ray, with no collector. Diagram: "How it fits together" above
  (`startTracing`, `SigV4OtlpTraceExporter`).
- **[Browser spans relayed through the same-origin chat service](../../../../docs/competencies.md#browser-spans-relayed-through-the-same-origin-chat-service):**
  the relayed spans' shape and resource, with `platform-chat-app`. Diagram: "How it fits together"
  (`chat POST /traces`, `relayedSpan`).
- **[OpenTelemetry traces from browser to chat API to model and SQL](../../../../docs/competencies.md#opentelemetry-traces-from-browser-to-chat-api-to-model-and-sql):**
  - health and browser spans exported live to Transaction Search, seen in `aws/spans`. Diagram: "How it fits
    together" (the X-Ray OTLP endpoint).
  - model and SQL spans in the same trace on AWS (spec 012), built in code and tested hop by hop
    (`trace-correlation.test.ts` in `platform-chat-app` and in `platform-data-mcp-app` check that each hop carries
    the caller's trace on); the chat and data-mcp Lambdas that export it through the X-Ray endpoint are deployed.
    Diagram: "How it fits together".
- **[Signed internal context; prompt-injection threat model](../../../../docs/competencies.md#signed-internal-context-prompt-injection-threat-model)**
  and **[Chat in the VPC with Bedrock and X-Ray interface endpoints](../../../../docs/competencies.md#chat-in-the-vpc-with-bedrock-and-x-ray-interface-endpoints):**
  `sigv4Fetch`, so the chat service's MCP calls pass the data-mcp Function URL's `AWS_IAM` auth, unit-tested
  (spec 012, #221) and deployed. Diagram: "How it fits together" (`sigv4Fetch`).

### Planned

- **[Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray](../../../../docs/competencies.md#manual-opentelemetry-spans-and-a-sigv4-signed-otlp-exporter-for-x-ray):**
  a route to X-Ray for the IPv6-only migration job, #112 (operability). ADR 0068 adds an X-Ray interface endpoint,
  but only the chat and data-mcp services may reach it; the migration job still exports no spans (ADR 0063 item 5
  stands for it). Diagram: "How it fits together" (`platform-db-migrate-app`).

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md).
