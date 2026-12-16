# web-shared-telemetry

The browser side of tracing (spec 012 T031, #210). It makes the browser spans for a chat turn or a form action, gives
each one a W3C `traceparent` for the request it covers, records Web Vitals once per page load, and posts finished
spans to the chat service's relay, `POST /api/chat/traces`.

- **Dependency:** It is the only project that depends on `web-vitals` (6.2.3).
- **Tags:** `scope:shared`, `type:data-access` (it does I/O, and both a page and an app may depend on that layer),
  `runtime:browser`.
- **Who records what:** `chat-page` makes a `chat.turn.submit` span around each `POST /turns` and a `chat.action.submit`
  span around each `POST /actions`; `host-app` calls `startWebVitals` once at boot. No other code records browser spans.
- **One module per page:** the host shares this library as a Module Federation singleton (`host-app`'s `HOST_SHARED`),
  and `chat-app` lists it under `peerDependencies`, so the host and the chat bundle use the same module: one
  `session.id` and one relay buffer for the whole page.
- **No free text on a span:** every attribute passes `allowedAttributes`, which keeps only the keys in
  `runtime-agnostic-shared-telemetry-contracts`' `BROWSER_SPAN_ATTRIBUTES` (ids, outcomes, statuses, Web Vitals fields)
  with a string, finite number or boolean value. No prompt, form value or row value can ride on a browser span.
- **Telemetry never shows an error:** a failed or refused (`429`) relay post is dropped silently.

---

## How it fits together

One turn is one trace from the click to the SQL (spec 012 SC-008). The browser span's ids become the trace id T and
the parent of the chat service's server span; the chat service passes its own span on to `platform-data-mcp-app`
both inside the signed context and in the plain `traceparent` header. Browser spans reach X-Ray only through the
relay.

Each Web Vitals report is its own one-span trace, linked to the page's turns by `session.id`. The hops are checked by
tests (see Tests); whether a live trace has been seen in CloudWatch Transaction Search is the status of the register
item [OpenTelemetry traces from browser to chat API to model and SQL](../../../../docs/competencies.md#opentelemetry-traces-from-browser-to-chat-api-to-model-and-sql).

[View in Mermaid Chart](https://mermaid.ai/d/77236c21-c674-4dbe-8f9f-b0cce2009540)

```mermaid
sequenceDiagram
  autonumber
  participant host as host-app<br/>(startWebVitals)
  participant page as chat-page<br/>(startSpan)
  participant relay as traceRelay<br/>(web-shared-telemetry)
  participant chat as platform-chat-app
  participant model as model client<br/>(platform-shared-service-providers)
  participant mcp as platform-data-mcp-app
  participant pg as PostgreSQL
  participant xray as X-Ray<br/>(Transaction Search)
  host->>relay: browser.web_vital spans, one trace each,<br/>linked by session.id
  page->>page: chat.turn.submit starts: trace T, span S
  page->>chat: POST /api/chat/turns<br/>traceparent 00-T-S-01, x-amz-content-sha256
  Note over chat: server span POST /turns:<br/>trace T, parent S, its own span C
  loop each agent step
    chat->>model: chat model span, trace T
    chat->>mcp: POST /mcp: signed context with 00-T-C-01<br/>and plain traceparent 00-T-C-01 (SigV4 on AWS)
    Note over mcp: server span POST /mcp: parent C (plain header)<br/>mcp.request: parent C (signed context)
    mcp->>pg: db.query spans in trace T, log lines carry T
  end
  chat->>pg: db spans in trace T, turns and agent_steps rows record T
  chat-->>page: SSE answer, response header traceparent 00-T-C-01
  page->>relay: chat.turn.submit ends:<br/>chat.turn.outcome, http.response.status_code
  relay->>chat: POST /api/chat/traces (keepalive, x-amz-content-sha256),<br/>at most 50 spans a request
  chat->>xray: relayed browser spans (service capstone-browser,<br/>capstone.source browser-untrusted)
  chat->>xray: its own spans (SigV4-signed OTLP)
  mcp->>xray: its own spans (SigV4-signed OTLP)
```

- The "chat model span" is named `chat <model>` with the `gen_ai.*` attributes, made by the chosen provider adapter
  in `platform-shared-service-providers` (`ollama` locally, `claude-api` for the demo, `bedrock` on AWS). The chat service writes the turn's rows in one transaction (spec 012 Phase 3).
- An action follows the same path with `chat.action.submit` and `POST /api/chat/actions`; its span records the
  action's name (`chat.action.name`) and kind (`chat.action.kind`, `submit` or `cancel`), never the values the user
  typed. Its outcome is recorded under its own key, `chat.action.outcome`, so a query for turn outcomes never counts
  a Form's Submit or Cancel.
- `x-amz-content-sha256` is the hex SHA-256 of the exact body sent. On AWS, CloudFront's origin access control signs a
  POST to the chat service's Lambda Function URL only when the client sends it (spec 013
  contracts/aws-infra-and-cli.md, [ADR 0062](../../../../docs/adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md)). `chat-page` also sends it
  on Refresh (`POST /turns/:id/refresh`); `DELETE` has no body and sends none.
- The relay (`platform-chat-app`'s `src/api/traces.ts`) checks each body with `tracePayload`, drops any attribute
  outside the allowlist (so a hand-built client cannot get past this library's filter), marks each span
  `capstone.source: browser-untrusted`, and exports it under the service name `capstone-browser` through
  `platform-shared-telemetry`.

---

## Exports

| Export | Purpose |
|---|---|
| `startSpan(name, attributes)` | starts a span in a new trace; returns a `StartedSpan` |
| `StartedSpan` | `traceId`, `spanId`, `traceparent` (for the request it covers), and `end(extra?)`, which gives the finished span in the form the relay takes |
| `traceparentOf({ traceId, spanId })` | the W3C `traceparent`, `00-<trace id>-<span id>-01`, the same form the chat service makes |
| `traceRelay(url)` | the `TraceRelay` for that URL, made once per URL for the page's lifetime |
| `TraceRelay` | `send(span)` buffers a finished span; `flush()` sends the buffer now and never rejects |
| `startWebVitals(relay)` | records LCP, INP, CLS, FCP and TTFB as `browser.web_vital` spans; a second call does nothing |
| `sessionId()` | the page load's `session.id`: 32 hex digits, made on first use |
| `allowedAttributes(attributes)` | keeps only allowlisted keys with a string, finite number or boolean value |
| `SpanAttributes` | the type of a span's attributes: allowlisted keys only, checked at compile time |
| `bodyHash(text)` | the hex SHA-256 of `text`, for the `x-amz-content-sha256` header |

How the parts behave:

- Ids come from `crypto.getRandomValues` (16 bytes for a trace id, 8 for a span id), drawn again if all zero, which
  W3C Trace Context forbids. Times are nanoseconds since the epoch as decimal strings (`performance.timeOrigin +
  performance.now()`), since the value is past what a JSON number holds exactly.
- The relay sends 1000 ms after the first buffered span, or at once when the page is hidden (`visibilitychange`), in
  requests of at most `MAX_TRACE_SPANS` (50) spans. Each is `fetch(url, { method: 'POST', keepalive: true })` with
  `content-type: application/json` and `x-amz-content-sha256`; `keepalive` lets a send started as the page is hidden
  finish after the page is gone.
- Callers with the same URL share one relay: the host's `/api/chat/traces` and `chat-page`'s `${apiUrl}/traces` are
  the same relay when the chat registry entry's `config.apiUrl` is `/api/chat`.
- `startWebVitals` uses the standard `web-vitals` build. The attribution build adds CSS selectors, which can name page
  content. Each report becomes one zero-length span with `session.id` and the fields of the OpenTelemetry browser Web
  Vitals event: `browser.web_vital.name`, `value`, `delta`, `id`, `rating`, `navigation_type`.

---

## Settings

None. The relay URL is a parameter: `host-app` passes `/api/chat/traces` (the host has no API setting of its own),
`chat-page` passes `<apiUrl>/traces` from its registry entry.

---

## Tests

```bash
pnpm nx run web-shared-telemetry:unit
```

`src/functions/tests/` checks that:

- a span's `traceparent` is made of its own ids and its end is not before its start; ids are never all zero;
- keys outside the allowlist are dropped;
- 51 spans go out as 50 and 1, each body one `tracePayload` accepts; the hash header equals the SHA-256 of the body
  actually sent;
- a failed or refused send does not reject; a hidden page sends the buffer;
- a stubbed Web Vitals metric becomes a span of that metric's fields, and a second `startWebVitals` registers nothing.

The other hops of the trace are tested where they happen, each checking its link with ids the code under test made:

- the browser hop in `chat-page`'s functional tests (`libs/web/pages/chat/tests/functional/chat-page.test.tsx`,
  "trace correlation");
- the chat hop in `apps/platform/chat/app/tests/functional/trace-correlation.test.ts`;
- the data-mcp hop in `apps/platform/data-mcp/app/tests/functional/trace-correlation.test.ts`;
- the relay in `platform-chat-app`'s `src/api/tests/traces.unit.ts`.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above and the architecture overview in docs/competencies.md.

- **Decisions:** [ADR 0063](../../../../docs/adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md)
  (manual spans and the same-origin browser relay), refined by
  [ADR 0079](../../../../docs/adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) (Web Vitals
  spans, the turn and action spans, the attribute allowlist)

### Implemented

- **[OpenTelemetry traces from browser to chat API to model and SQL](../../../../docs/competencies.md#opentelemetry-traces-from-browser-to-chat-api-to-model-and-sql):**
  - the browser part (turn and action spans, their `traceparent` on each chat `POST`, the attribute allowlist), with
    each hop tested (spec 012, #221). Diagram: the one above.
  - an action's span names its kind as well as its name (`chat.action.kind`, `submit` or `cancel`), since a Form can
    be sent or cancelled (#222), and ends with its own `chat.action.outcome` (#248). This library's filter reads the
    allowlist, so it did not change. Diagram: the one above (an action follows the turn's path).
  - one turn's trace from browser to SQL, its browser spans exported through the relay to X-Ray (CloudWatch
    Transaction Search). Diagram: the one above (the X-Ray steps).
- **[Core Web Vitals: field data through OTel, lab data from Lighthouse CI](../../../../docs/competencies.md#core-web-vitals-field-data-through-otel-lab-data-from-lighthouse-ci):**
  recorded once per page load by `host-app` and relayed, linked to turns by `session.id` (spec 012, #221). Diagram:
  the one above (step 1).
- **[Browser spans relayed through the same-origin chat service](../../../../docs/competencies.md#browser-spans-relayed-through-the-same-origin-chat-service):**
  this library is the browser side of it (spec 013, with `platform-chat-app`). Diagram: the one above (the relay
  steps).
- **[E2e through the deployed host](../../../../docs/competencies.md#e2e-through-the-deployed-host):** the browser
  side runs in `chat-e2e`'s journeys through the host on the real stack (spec 012, #246); the trace's links are
  checked by the per-hop tests above, not by that suite. Diagram: `chat-e2e`'s
  [How the stack is built](../../../../apps/web/ui/chat/e2e/README.md#how-the-stack-is-built).
- **[Decisions recorded as ADRs](../../../../docs/competencies.md#decisions-recorded-as-adrs):** the browser telemetry
  decisions, the host's dependence on the chat service for `/api/chat/traces` included:
  [ADR 0079](../../../../docs/adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) (spec 012).
  Diagram: the one above.

### Planned

Nothing open for this project.

---

## Terms

- **Web Vitals event (`browser.web_vital`):** a zero-length span recording one `web-vitals` measurement (`LCP`, `INP`,
  `CLS`, `FCP`, `TTFB`) for the page load.
- **`session.id`:** a random per-page-load identifier stamped on Web Vitals and turn spans so separate browser traces
  correlate.
- **Body hash (`x-amz-content-sha256`):** the hex SHA-256 of a `POST /traces` body required so CloudFront OAC can
  SigV4-sign the request to the Lambda Function URL.

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md).
