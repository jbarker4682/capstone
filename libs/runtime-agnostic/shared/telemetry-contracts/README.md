# runtime-agnostic-shared-telemetry-contracts

The contract of the chat service's trace relay, `POST /traces` (spec 013 contracts/aws-infra-and-cli.md 4.3, spec 012
T031): the request body's zod schema and the list of attribute keys a browser span may carry. Both sides use the same
code: the browser library builds what the schema accepts, the chat service checks each body with it, and the tests
parse what was sent with it. Tags: `scope:shared`, `type:contracts`, `runtime:agnostic` (plain TypeScript and zod, no
browser or Node API).

It is its own library because the chat contracts (`runtime-agnostic-chat-contracts`) are `scope:chat`, which
`host-app` (`scope:host`) and a `scope:shared` library may not import, and a browser library may not be imported by
the Node service (spec 012 Phase 7 Q3).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/12477b8d-7bf0-4e96-ab83-ebecb76e0444/diagrams/5d132a0b-ed6d-4792-9117-cd99f1c0c7af/version/v0.1/edit)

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
to 512 characters, a number or a boolean. Times are strings because a nanosecond time is past 2^53, where a JSON
number loses digits (critique R2-C28).

The allowlist: `session.id`, `chat.turn.outcome`, `chat.action.name`, `chat.action.kind` (an action's kind, `submit`
or `cancel`), `chat.action.outcome` (an action's outcome, kept apart from a turn's), `http.response.status_code`, and
the OpenTelemetry browser Web Vitals event's `browser.web_vital.name`, `value`, `delta`, `id`, `rating` and
`navigation_type`. None holds free text, so no prompt, tool argument or row value can ride on a browser span (#210,
critique R3-C14).

## Tests

```bash
pnpm nx run runtime-agnostic-shared-telemetry-contracts:unit
```

`src/tests/trace-payload.unit.ts` checks that `MAX_TRACE_SPANS` spans pass and one more fails, and that a nanosecond
time past 2^53 is read without losing digits. The allowlist is tested where it is applied: in `web-shared-telemetry`
and in `platform-chat-app`'s `src/api/tests/traces.unit.ts`.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md) (section 7, Observability); diagrams: the one above,
the browser-to-SQL trace in the [web-shared-telemetry README](../../../web/shared/telemetry/README.md#how-it-fits-together),
and the architecture overview in docs/competencies.md; decisions:
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md), refined by
[ADR 0079](../../../../docs/adr/0079-browser-web-vitals-and-gen-ai-spans.md) (the relay drops attributes outside
`BROWSER_SPAN_ATTRIBUTES`).

- Implemented:
  - Browser spans relayed through the same-origin chat service (`POST /traces`): Built (spec 013); the schema moved
    here from `platform-chat-app` in spec 012 Phase 7 (#221), on the spec branch, so the browser builds what the
    service checks. Diagram: the one above. Row: the same name in
    [7. Observability](../../../../docs/competencies.md#7-observability).
  - OpenTelemetry traces from browser to chat API to model and SQL: the attribute allowlist that keeps free text off
    browser spans: 12-1, spec 012 Phase 7 (#221), on the spec branch. Diagrams: the one above and the browser-to-SQL
    trace. Row: "OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch" in
    [7. Observability](../../../../docs/competencies.md#7-observability).
  - `chat.action.kind` on the allowlist, so a trace tells a Form's submit from its cancel; the value is one of two
    fixed words, never free text (spec 012 Phase 4a, #222); and `chat.action.outcome`, so an action's outcome is not
    counted as a turn's (Phase 9, #248): part of the same row (12-1). Diagram: the one above. Row: the same in
    [7. Observability](../../../../docs/competencies.md#7-observability).
- Planned:
  - One turn's trace seen in CloudWatch Transaction Search: 12-1, after the merge deploys spec 012 Phase 7. Diagram:
    the browser-to-SQL trace. Row: "OpenTelemetry traces from browser to chat API to model and SQL, in
    X-Ray/CloudWatch" in [7. Observability](../../../../docs/competencies.md#7-observability).

## Terms

- **Span, trace, trace ID, OpenTelemetry (OTel), Transaction Search, X-Ray, ADR:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **zod:** the TypeScript library the repo's contracts use to describe a value's shape and check data against it.
- **Relay:** the chat service route that takes finished browser spans and exports them, so the browser holds no AWS
  credentials.
- **Attribute allowlist, Web Vitals event, `session.id`:** see the
  [web-shared-telemetry README](../../../web/shared/telemetry/README.md#terms).
- **Action (A2UI), Form:** what a chat component sends when the user acts on it, and the component that sends a submit
  or a cancel; see the glossary ("Action (A2UI)").
