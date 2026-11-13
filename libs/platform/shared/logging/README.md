# platform-shared-logging

Structured logging for platform (Node) code: one JSON object per line on stdout (spec 009 research R9).
Every platform layer may import it (`type:util`). No logger or telemetry vendor appears in its interface or
dependencies (FR-012b); choosing one (#50) changes only this library. Its one dependency is
`platform-shared-tracing`, for the active span's ids.

## Exports

| Export | Purpose |
|---|---|
| `createLogger({ name, level, stream? })` | a `Logger`; `stream` defaults to stdout (tests pass their own `Writable`) |
| `Logger` | `debug`, `info`, `warn`, `error` taking `(message, fields?)`; `child(fields)` adds fields to every line |
| `withRequestContext(id, fn)` | runs `fn` so every line written inside it, across awaits, carries `requestId` |
| `LOG_LEVELS`, `LogLevel`, `isLogLevel` | the levels in order, lowest first |

## Line format

```json
{"time":"2026-10-26T12:00:00.000Z","level":"info","name":"orders","message":"order placed","requestId":"abc","traceId":"0af7651916cd43dd8448eb211c80319c","spanId":"b7ad6b7169203331","orderId":7}
```

`time` (ISO 8601), `level`, `name`, `message`, `requestId` (inside a request context), `traceId` and `spanId`
(inside an active span, spec 013 FR-016), then the logger's `child` fields and the call's fields. Lines below the
logger's level are dropped. Without a registered tracer provider there is no valid span, and a line has neither id.

Unit tests: `pnpm nx run platform-shared-logging:unit` (spans from `tools-observability`'s `captureSpans`).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the overview in that file (this project
has no diagram of its own yet, #14); tracing decision:
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md).

- Implemented:
  - Structured logging linked to identity: Built.
  - Trace ID on every log line: Built.
- Planned:
  - A logging vendor or collector: Later, #50.

## Terms

- **Span, trace ID, tracer provider:** see [docs/glossary.md](../../../../docs/glossary.md).
