# 0063. Tracing: manual OpenTelemetry spans, a SigV4-signed OTLP exporter to X-Ray, and a same-origin browser relay

- Status: Accepted; partly superseded by [0068](../cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (an X-Ray
  interface endpoint, rejected here on cost, now serves the chat and data-mcp Lambdas); refined by
  [0079](0079-browser-web-vitals-and-gen-ai-spans.md)
- Date: 2026-11-11
- Source: spec 013 (FR-016, FR-017, `contracts/aws-infra-and-cli.md` 4.3, research R10); contentions `C3`, `C4`,
  `D2`, `D5` in
  `specs/013-ci-deploy/reviews/round-1-revision-contentions-gemini.md` (private `capstone-governance-logs` archive);
  the migration job's export settled 2026-11-12 (spec 013 Phase 4 plan P4); built in spec 013 Phase 2

## Terms

- **OpenTelemetry (OTel), OTLP, Span, Trace, Trace ID, `traceparent`, Exporter, Tracer provider, ADOT, X-Ray,
  X-Ray daemon, Transaction Search, SigV4, LWA, Dual-stack:** see the [glossary](../../../glossary.md).
- **Manual span:** a span our own code starts and ends around a call, instead of a library patched at load time
  (auto-instrumentation).
- **Chokepoint:** the one function every call of a kind passes through (every HTTP request, every SQL query, every
  model call), so one span there covers all of them.
- **Active tracing (Lambda):** Lambda records one X-Ray segment per invocation through its built-in X-Ray daemon,
  with no code in the function.
- **ESM bundle:** our build output, one JavaScript module file with its dependencies inlined
  (`bundleDependencies: true`), so no `node_modules` exists at run time.
- **Exec wrapper (`AWS_LAMBDA_EXEC_WRAPPER`):** the one script Lambda runs to start a function's runtime.

## Context

The demo must show one request's path from the browser through the chat API to the model and SQL, with the trace ID
on every log line, in AWS's trace tools, for about $0 a month. The chat Lambda already uses its only exec wrapper for
LWA (ADR 0062). Our Node services ship as ESM bundles. The browser holds no AWS credentials, and the migration Lambda
can only reach dual-stack AWS endpoints (ADR 0062).

## Decision

1. **Manual spans at our chokepoints**, made through `platform-shared-tracing` (the only entry point to
   `@opentelemetry/api`): the HTTP server (`createAppServer`), SQL (`createDatabase` in `platform-shared-postgres`),
   the migration run (`runMigrate`) and model calls (`createModelClient` in `ollama-lib`). Spans follow the
   OpenTelemetry semantic conventions; IDs come from OTel's default random generator.
2. **The trace ID on every log line** inside an active span (`platform-shared-logging`), and in the migration job's
   rows (`ctx.trace_id`).
3. **Export without a collector**: `platform-shared-telemetry` registers the tracer provider and sends spans as OTLP
   `http/protobuf`, signed with SigV4 by the function's role, straight to `https://xray.us-east-1.amazonaws.com/v1/traces`
   (`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`). The exporter is about 35 lines over the official pieces:
   `@opentelemetry/otlp-transformer`'s serializer, `@smithy/signature-v4` and the default AWS credential chain.
   CloudWatch Transaction Search stores the spans in `aws/spans` and indexes 1% for free.
4. **Browser spans through the same origin**: the browser posts its finished spans to `POST /api/chat/traces`; the
   chat API checks them, marks each `capstone.source = browser-untrusted` and exports them with its own spans
   (limits in ADR 0062). The browser never talks to AWS directly.
5. **The migration Lambda exports no OTLP spans.** X-Ray has no dual-stack endpoint in `us-east-1` (the AWS General
   Reference lists only `xray.us-east-1.amazonaws.com` and its FIPS name), so its spans are made but not sent. Lambda
   active tracing records each invocation, and the run's trace ID is in every log line and every `ctx.trace_id` row.
6. Active tracing on both Lambdas.

## Consequences

- T030 proved it on 2026-11-13: the smoke test's trace `46421fc5f6b1b31cfaecd86d57861f2c` appears in the chat
  Lambda's log lines (`/aws/lambda/capstone-demo-chat-api`) and in `aws/spans`, with `GET /health` from
  `platform-chat-app` and the relayed `smoke.browser` span from `capstone-browser`, marked `browser-untrusted`.
- Model and SQL spans reach X-Ray when spec 012 runs chat turns on AWS; the migration job's spans stay local until a
  route to X-Ray exists.
- A new chokepoint (a new outbound client) needs its own manual span; nothing is patched for us.
- Eight OpenTelemetry and AWS signing packages are runtime dependencies, each with a synopsis in research R10.
- Transaction Search had to be turned on once per account by the owner before the first deploy (quickstart 3.2).

## Alternatives considered

- **The ADOT Lambda layer** (`C3`, `D2`): it starts through `AWS_LAMBDA_EXEC_WRAPPER` (`/opt/otel-handler` or
  `/opt/otel-instrument`), and Lambda allows one wrapper, which LWA already uses (`/opt/bootstrap`).
- **ADOT JavaScript without a collector** (`D2`): its ESM loader hook never sees `import 'pg'` once `pg` is inlined
  into the bundle, and it has no `ollama` instrumentation; its `register.js` has a top-level CommonJS `return;` that
  cannot go into an ESM bundle; and its SigV4 span exporter is not in the package's `exports` and needs signing
  packages it lists only as dev dependencies.
- **The X-Ray daemon over UDP** (`C3`): no exporter package was named for it, no AWS page shows it reaching X-Ray from
  a VPC function with no route out, and the X-Ray SDKs and daemon entered maintenance mode on 2026-02-25.
- **An X-Ray-style trace ID with the start time in its first 8 hex digits** (`C4`): X-Ray accepts a plain W3C trace
  ID ("this is not required or validated"), so the default generator stays.
- **`xray.us-east-1.api.aws` from the migration Lambda** (`D5`): it resolves over IPv6 but no AWS page documents it.
- **An X-Ray interface VPC endpoint** (about $7.30 a month) or **a NAT gateway** (about $32 a month) for the
  migration job's spans: rejected on cost (spec 013 Phase 4 plan P4); the interface endpoint is the option to
  revisit when spec 012 moves the chat Lambda into the VPC.
