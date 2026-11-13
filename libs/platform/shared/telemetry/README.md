# platform-shared-telemetry

The OpenTelemetry SDK side for platform apps (spec 013 FR-016, FR-017, contracts/aws-infra-and-cli.md 4.2-4.3): at
startup an app calls `startTracing`, which registers a tracer provider, the AsyncLocalStorage context manager and
the W3C propagator, and, when `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set, a SigV4-signed OTLP exporter that sends
each span to X-Ray. Spans themselves are made through `platform-shared-tracing`'s `inSpan`. It is an adapter
(`type:adapters`, `runtime:node`) and the only project that depends on the OpenTelemetry SDK and the AWS signing
packages.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/296341d3-5679-4e66-ac97-8ec546984014/version/v0.1/edit)

```mermaid
flowchart LR
  app(["platform-db-migrate-app,<br/>platform-chat-app"]) --> start["startTracing(options)<br/>(start-tracing.ts)"]
  start -->|"endpoint and AWS_REGION set"| exporter["SigV4OtlpTraceExporter<br/>(sigv4-otlp-trace-exporter.ts)"]
  start --> provider["TracerProvider +<br/>SimpleSpanProcessor"]
  start --> register["registerGlobalTracing<br/>(platform-shared-tracing)"]
  provider --> exporter
  exporter -->|"ProtobufTraceSerializer, SignatureV4 (xray),<br/>POST application/x-protobuf"| xray[("X-Ray OTLP endpoint")]
  chat["chat POST /traces"] --> relay["relayedSpan + relayResource<br/>(relayed-span.ts)"]
  relay -->|"Tracing.exportSpans"| exporter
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
| `RelayedSpanInput`, `ReadableSpan`, `Env`, `TracingOptions`, `SigV4OtlpTraceExporterOptions` | types |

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
registration and restart in one process, and relayed spans. In-memory exporters come from `tools-observability`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decision: [ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md).

- Implemented:
  - Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray, with no collector: Built.
  - Browser spans relayed through the same-origin chat service: Built (with `platform-chat-app`).
  - Health and browser spans exported live to Transaction Search: Built; seen in `aws/spans` in T030 (2026-11-13).
- Planned:
  - Model and SQL spans in the same trace on AWS: 12-1, spec 012 (chat turns run on AWS then).
  - A route to X-Ray for the IPv6-only migration job (an X-Ray interface endpoint, about $7.30 a month): Later,
    revisited when spec 012 moves the chat API into the VPC (ADR 0063).

## Terms

- **SigV4, OTLP, exporter, X-Ray, Transaction Search, tracer provider, context manager:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Resource:** the attributes naming the service that made a span (`service.name`, `service.version`).
