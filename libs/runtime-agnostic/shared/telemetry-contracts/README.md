# runtime-agnostic-shared-telemetry-contracts

The contract of the chat service's trace relay, `POST /traces` (spec 013 contracts/aws-infra-and-cli.md 4.3, spec 012
T031): the request body's zod schema and the list of attribute keys a browser span may carry. Both sides use the same
code: the browser library builds what the schema accepts, the chat service checks each body with it, and the tests
parse what was sent with it.

- **Tags:** `scope:shared`, `type:contracts`, `runtime:agnostic` (plain TypeScript and zod, no browser or Node API).

It is its own library because the chat contracts (`runtime-agnostic-chat-contracts`) are `scope:chat`, which
`host-app` (`scope:host`) and a `scope:shared` library may not import, and a browser library may not be imported by
the Node service (spec 012 Phase 7 Q3).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/5d132a0b-ed6d-4792-9117-cd99f1c0c7af)

```mermaid
flowchart LR
  contracts["runtime-agnostic-shared-telemetry-contracts<br/>tracePayload, MAX_TRACE_SPANS,<br/>BROWSER_SPAN_ATTRIBUTES"]
  web["web-shared-telemetry<br/>(allowedAttributes, startSpan, traceRelay)"] -->|"allowlist keys, BrowserSpanInput,<br/>batches of MAX_TRACE_SPANS"| contracts
  chat["platform-chat-app<br/>(api/traces.ts, POST /traces)"] -->|"tracePayload checks each body,<br/>allowlist keys kept"| contracts
  tests["chat-page functional tests,<br/>web-shared-telemetry unit tests"] -->|"tracePayload.parse on what was sent"| contracts
  web -->|"POST /api/chat/traces"| chat
```

- `web-shared-telemetry` drops every attribute key outside `BROWSER_SPAN_ATTRIBUTES` before a span leaves the page,
  and splits its posts at `MAX_TRACE_SPANS`.
- `platform-chat-app` (`src/api/traces.ts`) reads the body with `tracePayload` and refuses one that fails it
  (`invalid_trace_payload`, or `payload_too_large` with `413`), then drops every attribute key outside
  `BROWSER_SPAN_ATTRIBUTES` (a `capstone.*` key among them) and marks each span `capstone.source: browser-untrusted`.
- `chat-page` has this library as a dev dependency only, for its tests.

---

## Exports

| Export | Purpose |
|---|---|
| `tracePayload` | zod schema of the body: `{ spans }`, 1 to `MAX_TRACE_SPANS` spans |
| `MAX_TRACE_SPANS` | `50`, the most spans one request may carry |
| `BrowserSpanInput` | a span as the browser sends it: times as nanosecond decimal strings |
| `BrowserSpan` | a span as the relay reads it: times as `bigint` nanoseconds |
| `BROWSER_SPAN_ATTRIBUTES` | the only attribute keys a browser span may carry |
| `BrowserSpanAttribute` | one of those keys, as a type |

A span has `traceId` (32 lowercase hex digits), `spanId` (16), an optional `parentSpanId` (16), a `name` (1 to 128
characters), `startTimeUnixNano` and `endTimeUnixNano` (decimal strings of up to 20 digits, at most 2^64 - 1, the end
not before the start), and optional `attributes`: at most 64, each key up to 64 characters, each value a string of up
to 512 characters, a number or a boolean.

Times are strings because a nanosecond time is past 2^53, where a JSON number loses digits (critique R2-C28).

The allowlist: `session.id`, `chat.turn.outcome`, `chat.action.name`, `chat.action.kind` (an action's kind, `submit`
or `cancel`), `chat.action.outcome` (an action's outcome, kept apart from a turn's), `http.response.status_code`, and
the OpenTelemetry browser Web Vitals event's `browser.web_vital.name`, `value`, `delta`, `id`, `rating` and
`navigation_type`.

None holds free text, so no prompt, tool argument or row value can ride on a browser span (#210, critique R3-C14).

---

## Tests

```bash
pnpm nx run runtime-agnostic-shared-telemetry-contracts:unit
```

`src/zod-schemas/tests/trace-payload.unit.ts` checks that `MAX_TRACE_SPANS` spans pass and one more fails, and that a nanosecond
time past 2^53 is read without losing digits. The allowlist is tested where it is applied: in `web-shared-telemetry`
and in `platform-chat-app`'s `src/api/tests/traces.unit.ts`.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above, the browser-to-SQL trace in the
[web-shared-telemetry README](../../../web/shared/telemetry/README.md#how-it-fits-together) and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:** [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md),
  refined by [ADR 0079](../../../../docs/adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) (the
  relay drops attributes outside `BROWSER_SPAN_ATTRIBUTES`)

### Implemented

- **[Browser spans relayed through the same-origin chat service](../../../../docs/competencies.md#browser-spans-relayed-through-the-same-origin-chat-service):**
  the body schema of `POST /traces` (spec 013), moved here from `platform-chat-app` in spec 012 (#221) so the browser
  builds what the service checks. Diagram: the one above.
- **[OpenTelemetry traces from browser to chat API to model and SQL](../../../../docs/competencies.md#opentelemetry-traces-from-browser-to-chat-api-to-model-and-sql):**
  - the attribute allowlist that keeps free text off browser spans, spec 012 (#221). Diagrams: the one above and the
    browser-to-SQL trace.
  - `chat.action.kind` on the allowlist, so a trace tells a Form's submit from its cancel; the value is one of two
    fixed words, never free text (spec 012, #222); and `chat.action.outcome`, so an action's outcome is not counted as
    a turn's (#248). Diagram: the one above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and the
[web-shared-telemetry README](../../../web/shared/telemetry/README.md#terms).
