# platform-shared-logging

Structured logging for platform (Node) code: one JSON object per line on stdout (spec 009 research R9).
Every platform layer may import it (`type:util`).

- **No vendor:** No logger or telemetry vendor appears in its interface or dependencies (FR-012b); choosing one (#50)
  changes only this library.
- **Dependency:** Its one dependency is `platform-shared-tracing`, for the active span's ids.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/99cc9436-63c3-483c-afae-1793ce7c0ca8)

```mermaid
flowchart LR
  APP["platform code<br/>(an app or a library)"] -- "createLogger: name, level, stream" --> LOG["Logger<br/>debug, info, warn, error<br/>child(fields)"]
  APP -- "withRequestContext(id, fn)" --> CTX["request context,<br/>kept across awaits"]
  LOG --> LVL{"at or above<br/>the logger's level?"}
  LVL -- no --> DROP["line dropped"]
  LVL -- yes --> LINE["one JSON object:<br/>time, level, name, message,<br/>then child fields and the call's fields"]
  CTX -- requestId --> LINE
  SPAN["the active span<br/>(platform-shared-tracing)"] -- "traceId, spanId" --> LINE
  LINE --> OUT["stdout, one line<br/>(or the stream a test passes)"]
```

---

## Exports

| Export | Purpose |
|---|---|
| `createLogger({ name, level, stream? })` | a `Logger`; `stream` defaults to stdout (tests pass their own `Writable`) |
| `Logger` | `debug`, `info`, `warn`, `error` taking `(message, fields?)`; `child(fields)` adds fields to every line |
| `withRequestContext(id, fn)` | runs `fn` so every line written inside it, across awaits, carries `requestId` |
| `LOG_LEVELS`, `LogLevel`, `isLogLevel` | the levels in order, lowest first |

---

## Line format

```json
{"time":"2026-10-26T12:00:00.000Z","level":"info","name":"orders","message":"order placed","requestId":"abc","traceId":"0af7651916cd43dd8448eb211c80319c","spanId":"b7ad6b7169203331","orderId":7}
```

`time` (ISO 8601), `level`, `name`, `message`, `requestId` (inside a request context), `traceId` and `spanId`
(inside an active span, spec 013 FR-016), then the logger's `child` fields and the call's fields. Lines below the
logger's level are dropped. Without a registered tracer provider there is no valid span, and a line has neither id.

Unit tests: `pnpm nx run platform-shared-logging:unit` (spans from `tools-observability`'s `captureSpans`).

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: ["How it fits together"](#how-it-fits-together) above and the overview in
that file.

- **Decisions:** [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md)
  (tracing)

### Implemented

- **[Structured logging linked to identity](../../../../docs/competencies.md#structured-logging-linked-to-identity):**
  one JSON object per line, with the request ID inside a request context. Diagram: "How it fits together" above.
- **[Trace ID on every log line](../../../../docs/competencies.md#trace-id-on-every-log-line):** `traceId` and
  `spanId` on every line written inside an active span. Diagram: "How it fits together" above.

### Planned

- **[SLOs, dashboards, collector, sampling](../../../../docs/competencies.md#slos-dashboards-collector-sampling):** a
  logging vendor or collector, #50.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md).
