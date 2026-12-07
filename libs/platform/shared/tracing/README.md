# platform-shared-tracing

The one entry point to the OpenTelemetry API for the repo's runtime code (spec 013 FR-016, FR-017). Libraries and
apps make spans and read trace ids through it; none of them imports `@opentelemetry/api` itself.

- **Layer:** It is a utility (`type:util`, `runtime:node`), so every platform layer may use it,
  `platform-shared-logging` included.
- **Dependency:** Its only dependency is `@opentelemetry/api`.
- **Provider:** Which tracer provider, exporter and context manager run is decided by the app at startup, through
  `platform-shared-telemetry`'s `startTracing`; without one, every span is a no-op with all-zero ids.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/c5b96966-94e3-4d1d-a898-e1b7be0f1473)

```mermaid
flowchart LR
  callers(["logging, postgres, ai-providers,<br/>db-migrate, chat"]) --> inSpan["inSpan(name, options, work)<br/>(in-span.ts)"]
  callers --> ids["activeTraceIds()<br/>(in-span.ts)"]
  inSpan -->|"parent headers"| extract["propagation.extract<br/>(W3C traceparent)"]
  inSpan -->|"tracer looked up per call"| api["@opentelemetry/api globals"]
  ids --> api
  telemetry["platform-shared-telemetry<br/>startTracing"] --> register["registerGlobalTracing /<br/>disableGlobalTracing (global-tracing.ts)"]
  register --> api
  api --> provider["the registered tracer provider"]
```

---

## Exports

| Export | Purpose |
|---|---|
| `inSpan(name, options, work)` | runs `work(span)` in a new active span and ends it after; a rejection marks it failed (`ERROR`, `error.type`) and is rethrown |
| `SpanOptions` | `kind` (`internal` default, `server`, `client`), `attributes`, `parent` (request headers whose `traceparent` is continued), `errorType(error)` (default: the error's `name`, never its message) |
| `SpanHandle` | what `work` gets: `traceId`, `spanId`, `traceparent` (undefined for a no-op span), `setAttributes`, `fail(errorType)` |
| `activeTraceIds()` | the active span's `{ traceId, spanId }`, or undefined when there is no valid span |
| `registerGlobalTracing({ tracerProvider, contextManager, propagator })` | makes these the process-wide tracing objects, removing whatever was registered before |
| `disableGlobalTracing()` | removes them |
| `SpanKind`, `SpanStatusCode`, `TraceFlags`, `Attributes`, `HrTime` | the API's enums and types `platform-shared-telemetry` builds relayed spans with |

```ts
import { inSpan } from 'platform-shared-tracing';

const rows = await inSpan('db.query', { kind: 'client', attributes: { 'db.system.name': 'postgresql' } }, () => run());
```

- `registerGlobalTracing` and `disableGlobalTracing` are this library's own functions. They wrap the API's
  `setGlobalTracerProvider`, `setGlobalContextManager`, `setGlobalPropagator` and `disable()` calls, because the
  API refuses to replace a registered global: without the `disable()` first, a second registration in one process
  (a test file, a second job run) would keep the first.
- `inSpan` looks up the tracer on each call, not once per module, so a provider registered later is used.

---

## Tests

```bash
pnpm nx run platform-shared-tracing:unit
```

`src/tests/` registers an in-memory provider from `tools-observability` (`captureSpans`, `createInMemoryTracing`)
and checks parent and child spans, the `traceparent` continued and echoed, failures, and re-registration.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: the one above and the overview in that file.

- **Decisions:** [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md)

### Implemented

- **[Frameworks behind entry-point libraries; tooling in tools projects](../../../../docs/competencies.md#frameworks-behind-entry-point-libraries-tooling-in-tools-projects):**
  the one entry point to the OpenTelemetry API. Diagram: the one above.
- **[Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray](../../../../docs/competencies.md#manual-opentelemetry-spans-and-a-sigv4-signed-otlp-exporter-for-x-ray):**
  - manual spans for HTTP requests, SQL and model calls, through `inSpan`. Diagram: the one above.
  - HTTP server and browser spans seen live in Transaction Search. Diagram: the one above.
- **[Trace ID on every log line](../../../../docs/competencies.md#trace-id-on-every-log-line):** the active span's
  ids, through `activeTraceIds`. Diagram: the one above.
- **[OpenTelemetry traces from browser to chat API to model and SQL](../../../../docs/competencies.md#opentelemetry-traces-from-browser-to-chat-api-to-model-and-sql):**
  model and SQL spans in the same trace on AWS (spec 012). Diagram: the one above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md).
