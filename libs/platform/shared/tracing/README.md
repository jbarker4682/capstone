# platform-shared-tracing

The one entry point to the OpenTelemetry API for the repo's runtime code (spec 013 FR-016, FR-017). Libraries and
apps make spans and read trace ids through it; none of them imports `@opentelemetry/api` itself. It is a utility
(`type:util`, `runtime:node`), so every platform layer may use it, `platform-shared-logging` included. Its only
dependency is `@opentelemetry/api`. Which tracer provider, exporter and context manager run is decided by the app at
startup, through `platform-shared-telemetry`'s `startTracing`; without one, every span is a no-op with all-zero ids.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/c5b96966-94e3-4d1d-a898-e1b7be0f1473/version/v0.1/edit)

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

## Tests

```bash
pnpm nx run platform-shared-tracing:unit
```

`src/tests/` registers an in-memory provider from `tools-observability` (`captureSpans`, `createInMemoryTracing`)
and checks parent and child spans, the `traceparent` continued and echoed, failures, and re-registration.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decision: [ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md).

- Implemented:
  - Third-party frameworks behind one entry-point library each; tooling only through tools projects: Built.
  - Manual OpenTelemetry spans for HTTP requests, SQL and model calls: Built.
  - Trace ID on every log line (through `activeTraceIds`): Built.
  - HTTP server and browser spans seen live in Transaction Search: Built (T030, 2026-11-13).
- Planned:
  - Model and SQL spans in the same trace on AWS: 12-1, spec 012.

## Terms

- **Entry-point library, span, span kind, trace ID, tracer provider, context manager, `traceparent`, semantic
  conventions:** see [docs/glossary.md](../../../../docs/glossary.md).
- **No-op span:** the span the API hands out when no tracer provider is registered: it records nothing and its ids
  are all zeros.
