# 0079. Browser Web Vitals and turn spans through the relay, and gen_ai model spans with no text

- Status: Accepted (2026-11-19: built in spec 012, Phase 7; the action span's own outcome key in Phase 9)
- Date: 2026-11-13
- Source: spec 012 research R5 (`specs/012-agent-chat-mcp/research.md` 66-76) and R1 25; FR-041, SC-008; `plan.md`
  117; `tasks.md` T031; built in Phase 7 (`fa248e2` to `d1b02f5`, `d1b02f5` with the relay's allowlist); the owner's
  decision Q2 (`reviews/phase-9-plan/01-claude.md` 296-306, 391); refines
  [ADR 0063](0063-tracing-manual-spans-and-browser-relay.md)

## Terms

- **OpenTelemetry (OTel), span, span kind, trace, `traceparent`, semantic conventions, `session.id`, Web Vitals
  event, attribute allowlist (browser spans), Lighthouse CI, X-Ray, micro-frontend:** see the
  [glossary](../../../glossary.md).
- **SDK (software development kit):** a vendor's client library.
- **LCP, INP, CLS, FCP, TTFB:** largest contentful paint (when the main content shows), interaction to next paint (how
  fast the page answers a click or key), cumulative layout shift (how much the layout jumps), first contentful paint
  (when anything shows), time to first byte (when the server's first byte arrives).
- **Zero-length span:** a span whose start and end are the same moment, for something that happened at one time.
- **Trace relay:** the chat service's `POST /traces`, which takes the browser's finished spans and exports them with
  its own (ADR 0063 item 4).
- **`gen_ai` attributes:** OpenTelemetry's standard names for a model call (`gen_ai.operation.name`,
  `gen_ai.provider.name`, `gen_ai.request.model`, token counts).
- **`PerformanceObserver`:** the browser API that reports performance entries; `web-vitals` is built on it.
- **bfcache (back/forward cache):** the browser keeping a whole page in memory to show it again on back or forward.
- **Field data, lab data:** measures from real users' browsers, and from a scripted test run.

## Context

ADR 0063 relays browser spans through the same origin and makes model calls a chokepoint with its own span. Spec 012
must show one turn's path from the browser through the chat service, the model, the data service and SQL (SC-008),
put real users' page measures in the trace backend (FR-041; Lighthouse CI gives lab data only, research R5 75), and
put no prompt, tool argument or row value on any span (research R1 25). The browser is untrusted, and the chat page is
a micro-frontend that should stay small (research R5 74).

## Decision

1. **Web Vitals as zero-length spans.** `web-vitals` 6.2.3 (`pnpm-workspace.yaml` 88) reports LCP, INP, CLS, FCP and
   TTFB. `startWebVitals` (`libs/web/shared/telemetry/src/start-web-vitals.ts` 22-31), started once by the host page
   (`apps/web/ui/host/app/src/main.tsx` 21), sends each report as one `browser.web_vital` span in its own trace, with
   the OpenTelemetry browser event's fields and `session.id` (10-20). They belong to the page, not to a turn;
   `session.id` links them to the page's turn spans (research R5 68).
2. **Browser turn and action spans.** The chat page starts `chat.turn.submit` for a prompt and `chat.action.submit`
   for a Form's Submit or Cancel, the latter with `chat.action.name` and `chat.action.kind`, and sends the span's
   `traceparent` on that request (`libs/web/pages/chat/src/ChatPage.tsx` 163-165, 212-220). Each span ends with its
   outcome under its own key, `chat.turn.outcome` or `chat.action.outcome` (owner, Q2), and
   `http.response.status_code` when a response came (49-53, 166, 242). The chat service continues the trace in its
   server, model and SQL spans and in the signed MCP requests (`platform-chat-app` and `platform-data-mcp-app`
   `tests/functional/trace-correlation.test.ts`).
3. **Our own small span builder, no OpenTelemetry web SDK.** `startSpan` and `instantSpan`
   (`libs/web/shared/telemetry/src/start-span.ts` 26-41) make W3C ids and the relay's JSON shape. `traceRelay`
   (`trace-relay.ts` 12-72) keeps one buffer per URL, sends after a 1 s pause or when the page is hidden, at most 50
   spans a request (`MAX_TRACE_SPANS`), and drops a failed send.
4. **One allowlist, checked on both sides.** `BROWSER_SPAN_ATTRIBUTES`
   (`libs/runtime-agnostic/shared/telemetry-contracts/src/browser-span-attributes.ts` 6-21) lists the only keys a
   browser span may carry: the session id, an action's name and kind, outcomes, a status code and the Web Vitals
   fields, none free text. The browser library drops any other key
   (`libs/web/shared/telemetry/src/span-attributes.ts` 14-21); the relay drops it again and marks each span
   `capstone.source = browser-untrusted` (`apps/platform/chat/app/src/api/traces.ts` 6-20).
5. **Model calls as `gen_ai` client spans with no text.** Each call is a `client` span `chat <model>` with
   `gen_ai.operation.name` `chat`, `gen_ai.provider.name` `ollama` (`libs/ollama/src/client.ts` 116) or `aws.bedrock`
   (`libs/platform/shared/bedrock/src/create-bedrock-model-client.ts` 147), and `gen_ai.request.model`. The Bedrock
   span adds input and output token counts and the finish reason (184-186). No prompt, tool argument or reply text is
   put on a span.

## Consequences

- Refines ADR 0063: item 1's model-call chokepoint covers both adapters, and item 4's relay keeps only allowlisted
  keys rather than dropping only `capstone.*` ones ([ADR 0062](../cloud-and-delivery/0062-aws-demo-hosting.md) item 3).
- A new browser attribute is one allowlist entry, read by both sides; a key not listed never reaches the backend.
- A query for turn outcomes counts turns only, since a Form action records its outcome under its own key.
- Web Vitals spans are separate traces: a query joins them to turns by `session.id`, not by trace id.
- Only the turn and action requests carry `traceparent`; research R5 68 named every `/api/chat/*` request. The
  version is 6.2.3, where research R5 71 named `4.x` / `5.x`.
- The host has no API of its own, so its Web Vitals depend on the chat service: they go to the fixed same-origin path
  `/api/chat/traces` (`apps/web/ui/host/app/src/main.tsx` 21), and when that service is down or refuses them (`429`)
  the relay drops them without a sign on the page (decision 3).
- None of this has reached X-Ray from spec 012 yet: the stack is not deployed, and Bedrock's token counts wait on live
  Bedrock calls, which wait on AWS verifying the account.

## Alternatives considered

From research R5 68 and 73-76 (and `plan.md` 117):

- **Web Vitals as child spans of `chat.turn.submit`:** set aside for page-level spans linked by `session.id`.
- **A hand-rolled `PerformanceObserver`:** no dependency, but it misses bfcache, visibility-change clipping and INP's
  grouping of events by interaction.
- **`@opentelemetry/sdk-trace-web` with `@opentelemetry/instrumentation-fetch`:** instruments `fetch` for us, but adds
  about 40 KB or more to a micro-frontend that needs only a `traceparent` and JSON spans for `POST /traces`.
- **Lighthouse CI only:** already in `host-e2e`, but lab data only, with no field Web Vitals in X-Ray.
