# tools-observability

Test tools for logging and tracing, for the unit and functional tests of libraries and apps: capture the spans the code
under test made, hand it an in-memory exporter, and read back JSON log lines.

- **Design:** spec 013 phase 2 plan, item A2: `specs/013-ci-deploy/reviews/phase-2-plan/04-claude.md` (private
  `capstone-governance-logs` archive).
- **Test code only:** Libraries and apps take it as a devDependency; none of its code ships in an app.
- **Own OpenTelemetry setup:** It imports no runtime code of the repo: it registers OpenTelemetry through the API
  itself, with its own dependencies on `@opentelemetry/api`, `sdk-trace`, `context-async-hooks` and `core`.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/2d20d2db-2150-4e94-8123-fa8227cf7207)

```mermaid
flowchart LR
  test(["a unit or functional test"]) --> capture["captureSpans()<br/>(capture-spans.ts)"]
  test --> memory["createInMemoryTracing()<br/>(capture-spans.ts)"]
  test --> exporter["createMemoryExporter()"]
  test --> lines["captureLogLines()<br/>(capture-log-lines.ts)"]
  capture --> memory
  memory --> sdk["TracerProvider + SimpleSpanProcessor +<br/>InMemorySpanExporter, AsyncLocalStorage<br/>context manager, W3C propagator"]
  capture -->|"registers through the API"| globals["@opentelemetry/api globals"]
  exporter -->|"passed to startTracing({ exporter })"| telemetry["platform-shared-telemetry"]
  lines -->|"stream for createLogger / runJob"| logger["platform-shared-logging"]
```

---

## Exports

| Export | Purpose |
|---|---|
| `captureSpans()` | registers an in-memory tracer provider, the AsyncLocalStorage context manager and the W3C propagator process-wide; returns `{ spans(), reset(), stop() }`. `stop()` shuts the provider down and removes the globals, so the next registration takes effect |
| `createInMemoryTracing()` | the same objects, not registered: `{ tracerProvider, contextManager, propagator, spans(), reset(), shutdown() }`, for a test of code that registers them itself (`registerGlobalTracing`) |
| `createMemoryExporter()` | an `InMemorySpanExporter` (`getFinishedSpans()`, `reset()`), for `startTracing({ exporter })` |
| `captureLogLines()` | `{ stream, text(), lines() }`: a `Writable` to log to, everything written, and each line parsed as a JSON object |
| `ReadableSpan`, `InMemorySpanExporter` | types, so consumers never import the SDK |

```ts
import { captureSpans, type SpanCapture } from 'tools-observability';

let capture: SpanCapture;
beforeEach(() => (capture = captureSpans()));
afterEach(() => capture.stop());

// ... run the code under test, then:
expect(capture.spans().map((span) => span.name)).toEqual(['db.query']);
```

---

## Tests

```bash
pnpm nx run tools-observability:unit
```

---

## Competencies

What this project does for items of the [competency register](../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above and the
[architecture overview](../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:** [ADR 0063](../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md)
  (tracing)

### Implemented

- **[Logging and tracing test tools and an RDS-like admin in tools projects](../../docs/competencies.md#logging-and-tracing-test-tools-and-an-rds-like-admin-in-tools-projects)**
  and **[Frameworks behind entry-point libraries; tooling in tools projects](../../docs/competencies.md#frameworks-behind-entry-point-libraries-tooling-in-tools-projects):**
  logging and tracing test tools in a tools project, so no library or app imports the test SDK. Diagram: the one above.

### Planned

- **Older log-capture copies:** the older log-capture copies (`platform-db-migrate-app` `job-logging.test.ts`,
  `platform-shared-fin-data` `logging.test.ts`, `platform-chat-app` `server.unit.ts`) move to `captureLogLines`, in a
  follow-up issue (#199).

---

## Terms

Shared repository terms are defined in the [glossary](../../docs/glossary.md).
