import { context, propagation, trace, type ContextManager, type TextMapPropagator, type TracerProvider } from '@opentelemetry/api';

export interface GlobalTracing {
  readonly tracerProvider: TracerProvider;
  /** Keeps the active span across `await`; in Node, an AsyncLocalStorage one. */
  readonly contextManager: ContextManager;
  /** Reads and writes `traceparent`; the W3C one. */
  readonly propagator: TextMapPropagator;
}

/** Removes the process-wide tracer provider, context manager, and propagator. */
export function disableGlobalTracing(): void {
  trace.disable();
  context.disable();
  propagation.disable();
}

/**
 * Makes these the process-wide tracing objects every `inSpan` uses. Whatever was registered before is removed first:
 * the OpenTelemetry API refuses to replace a registered global, so a second registration in one process would
 * otherwise keep the first (spec 013 phase 2 plan, 03-claude.md P2).
 */
export function registerGlobalTracing({ tracerProvider, contextManager, propagator }: GlobalTracing): void {
  disableGlobalTracing();
  context.setGlobalContextManager(contextManager);
  propagation.setGlobalPropagator(propagator);
  trace.setGlobalTracerProvider(tracerProvider);
}
