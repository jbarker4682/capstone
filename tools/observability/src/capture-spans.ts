import { context, propagation, trace, type ContextManager, type TextMapPropagator, type TracerProvider as ApiTracerProvider } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider, type ReadableSpan } from '@opentelemetry/sdk-trace';

interface SpanReader {
  /** Every span ended since the start or the last reset, oldest first. */
  spans(): ReadableSpan[];
  reset(): void;
}

/** What a running app registers, with an in-memory provider, not yet registered. */
export interface InMemoryTracing extends SpanReader {
  readonly tracerProvider: ApiTracerProvider;
  readonly contextManager: ContextManager;
  readonly propagator: TextMapPropagator;
  shutdown(): Promise<void>;
}

export interface SpanCapture extends SpanReader {
  /** Stops the provider and removes the globals, so the next registration in this process takes effect. */
  stop(): Promise<void>;
}

/** An in-memory span exporter, for a test that hands its own exporter to the code under test. */
export function createMemoryExporter(): InMemorySpanExporter {
  return new InMemorySpanExporter();
}

/**
 * The AsyncLocalStorage context manager, the W3C propagator, and a tracer provider that keeps its spans in memory,
 * for a test of code that registers them itself.
 */
export function createInMemoryTracing(): InMemoryTracing {
  const exporter = createMemoryExporter();
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
  return {
    tracerProvider: provider,
    contextManager: new AsyncLocalStorageContextManager().enable(),
    propagator: new W3CTraceContextPropagator(),
    spans: () => exporter.getFinishedSpans(),
    reset: () => exporter.reset(),
    shutdown: () => provider.shutdown(),
  };
}

// The OpenTelemetry API refuses to replace a registered global, so each registration clears them first
function clearGlobals(): void {
  trace.disable();
  context.disable();
  propagation.disable();
}

/**
 * Registers `createInMemoryTracing()` process-wide, so a test reads the spans the code under test made. Registers
 * through the OpenTelemetry API itself: a tools project never imports the repo's runtime code.
 */
export function captureSpans(): SpanCapture {
  const tracing = createInMemoryTracing();
  clearGlobals();
  context.setGlobalContextManager(tracing.contextManager);
  propagation.setGlobalPropagator(tracing.propagator);
  trace.setGlobalTracerProvider(tracing.tracerProvider);
  return {
    spans: tracing.spans,
    reset: tracing.reset,
    stop: async () => {
      try {
        await tracing.shutdown();
      } finally {
        clearGlobals();
      }
    },
  };
}
