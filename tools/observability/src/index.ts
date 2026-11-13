export { captureLogLines, type LogLineCapture } from './capture-log-lines.ts';
export { captureSpans, createInMemoryTracing, createMemoryExporter, type InMemoryTracing, type SpanCapture } from './capture-spans.ts';
// The types tests read spans and hand exporters with, so no consumer imports the SDK (AGENTS.md section 1)
export type { InMemorySpanExporter, ReadableSpan } from '@opentelemetry/sdk-trace';
