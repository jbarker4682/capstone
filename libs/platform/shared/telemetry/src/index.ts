export type { ReadableSpan } from '@opentelemetry/sdk-trace';
export { relayedSpan, relayResource, type RelayedSpanInput } from './relayed-span.ts';
export { sigv4Fetch, type SignedFetch, type Sigv4FetchOptions } from './sigv4-fetch.ts';
export { SigV4OtlpTraceExporter, type SigV4OtlpTraceExporterOptions } from './sigv4-otlp-trace-exporter.ts';
export { startTracing, TRACES_ENDPOINT, type Env, type Tracing, type TracingOptions } from './start-tracing.ts';
