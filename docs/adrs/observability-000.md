# Observability Decisions

How a request is traced from the browser through the services to the model and SQL: where spans are made, how they
reach X-Ray, and what a browser or model-call span may carry.

---

## Current Decisions

| Thread | Current Effective Rule | Original | Amendments / Supersessions |
|---|---|---|---|
| Tracing and span export | Backend code makes manual spans at its chokepoints (the HTTP server, SQL, the migration run, and model calls in both model adapters) only through `platform-shared-tracing`, puts the trace ID on every log line inside an active span, and exports through `platform-shared-telemetry` as SigV4-signed OTLP straight to X-Ray with no collector: the chat and data-mcp Lambdas through an X-Ray interface endpoint, the migration Lambda not at all. The browser never talks to AWS: it posts its finished spans to the chat API, which keeps only allowlisted keys, marks each `capstone.source = browser-untrusted` and exports them with its own spans. | [0063](records/observability/0063-tracing-manual-spans-and-browser-relay.md) | Partly superseded by [0068](records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (an X-Ray interface endpoint, rejected here on cost, now serves the chat and data-mcp Lambdas); refined by [0079](records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) |
| Browser and model spans | The browser sends Web Vitals as zero-length `browser.web_vital` spans and the chat page's `chat.turn.submit` and `chat.action.submit` spans through the chat service's trace relay, made by the repository's own span builder with no OpenTelemetry web SDK, and a browser span carries only the keys in `BROWSER_SPAN_ATTRIBUTES`, which the browser library and the relay each enforce. Each model call is a `gen_ai` `client` span with no prompt, tool argument or reply text on it. | [0079](records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) | None |

---

## Records in This Topic

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0063](records/observability/0063-tracing-manual-spans-and-browser-relay.md) | Tracing: manual OpenTelemetry spans, a SigV4-signed OTLP exporter to X-Ray, and a same-origin browser relay | Accepted; partly superseded by 0068; refined by 0079 | 2026-11-11 |
| [0079](records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) | Browser Web Vitals and turn spans through the relay, and gen_ai model spans with no text | Accepted | 2026-11-13 |

---

## Terms

ADR-system terms are in the [ADR index](README.md#terms); shared repository terms are in the
[glossary](../glossary.md). Historical records' `## Terms` sections predate the current terminology rule
(`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are no longer listed.
