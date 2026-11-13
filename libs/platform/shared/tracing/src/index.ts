// The one entry point to the OpenTelemetry API for the repo's runtime code (spec 013 phase 2 plan, 04-claude.md A1)
export { activeTraceIds, inSpan, type SpanHandle, type SpanOptions, type TraceHeaders } from './in-span.ts';
export { disableGlobalTracing, registerGlobalTracing, type GlobalTracing } from './global-tracing.ts';
// What the SDK side (platform-shared-telemetry) needs to build spans it relays
export { SpanKind, SpanStatusCode, TraceFlags, type Attributes, type HrTime } from '@opentelemetry/api';
