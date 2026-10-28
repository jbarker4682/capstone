# platform-shared-logging

Structured logging for platform (Node) code: one JSON object per line on stdout (spec 009 research R9).
Every platform layer may import it (`type:util`). No logger or telemetry vendor appears in its interface or
dependencies (FR-012b); choosing one (#50) changes only this library.

## Exports

| Export | Purpose |
|---|---|
| `createLogger({ name, level, stream? })` | a `Logger`; `stream` defaults to stdout (tests pass their own `Writable`) |
| `Logger` | `debug`, `info`, `warn`, `error` taking `(message, fields?)`; `child(fields)` adds fields to every line |
| `withRequestContext(id, fn)` | runs `fn` so every line written inside it, across awaits, carries `requestId` |
| `LOG_LEVELS`, `LogLevel`, `isLogLevel` | the levels in order, lowest first |

## Line format

```json
{"time":"2026-10-26T12:00:00.000Z","level":"info","name":"orders","message":"order placed","requestId":"abc","orderId":7}
```

`time` (ISO 8601), `level`, `name`, `message`, `requestId` (inside a request context), then the logger's
`child` fields and the call's fields. Lines below the logger's level are dropped.

Unit tests: `pnpm nx run platform-shared-logging:unit`.
