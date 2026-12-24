import { defaultProvider } from '@aws-sdk/credential-provider-node';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { ExportResultCode, W3CTraceContextPropagator } from '@opentelemetry/core';
import { resourceFromAttributes, type Resource } from '@opentelemetry/resources';
import { SimpleSpanProcessor, TracerProvider, type ReadableSpan, type SpanExporter } from '@opentelemetry/sdk-trace';
import { disableGlobalTracing, registerGlobalTracing } from 'platform-shared-tracing';
import { SigV4OtlpTraceExporter } from './sigv4-otlp-trace-exporter.ts';

export type Env = Record<string, string | undefined>;

/** The OpenTelemetry standard variable naming the OTLP traces URL; unset means spans are made but not sent. */
export const TRACES_ENDPOINT = 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT';

export interface TracingOptions {
  readonly serviceName: string;
  /** Left out of the resource when unknown (e.g. no package.json beside a test's main.js). */
  readonly serviceVersion?: string;
  /** Reads `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `AWS_REGION`. */
  readonly env: Env;
  /** Used instead of the SigV4 exporter, whether or not the endpoint is set; tests pass an in-memory one. */
  readonly exporter?: SpanExporter;
}

export interface Tracing {
  /** This service's resource, for spans made elsewhere and relayed (`relayedSpan`). */
  readonly resource: Resource;
  /** Sends already-finished spans through this service's exporter; does nothing when there is none. */
  exportSpans(spans: readonly ReadableSpan[]): Promise<void>;
  /** Waits until every ended span has been sent. */
  forceFlush(): Promise<void>;
  /** Flushes, stops the provider, and removes the globals, so a later `startTracing` in this process takes effect. */
  shutdown(): Promise<void>;
}

function exporterFor(options: TracingOptions): SpanExporter | undefined {
  if (options.exporter !== undefined) {return options.exporter;}
  const endpoint = options.env[TRACES_ENDPOINT];
  if (endpoint === undefined || endpoint === '') {return undefined;}
  const region = options.env['AWS_REGION'];
  if (region === undefined || region === '') {
    throw new Error(`${TRACES_ENDPOINT} is set but AWS_REGION is not; the exporter signs requests for one region`);
  }
  return new SigV4OtlpTraceExporter({ endpoint, region, credentials: defaultProvider() });
}

function exportWith(exporter: SpanExporter, spans: ReadableSpan[]): Promise<void> {
  return new Promise((resolve, reject) => {
    exporter.export(spans, (result) => {
      if (result.code === ExportResultCode.SUCCESS) {resolve();}
      else {reject(result.error ?? new Error('exporting spans failed'));}
    });
  });
}

/**
 * Registers OpenTelemetry for this process: the AsyncLocalStorage context manager (the active span survives
 * `await`), the W3C `traceparent` propagator, and a tracer provider with random W3C ids (spec 013 C4). Each ended span
 * is sent at once (no batching: a Lambda may freeze before a batch timer fires, critique R2-C26).
 */
export function startTracing(options: TracingOptions): Tracing {
  const exporter = exporterFor(options);
  const resource = resourceFromAttributes({
    'service.name': options.serviceName,
    ...(options.serviceVersion === undefined ? {} : { 'service.version': options.serviceVersion }),
  });
  const provider = new TracerProvider({
    resource,
    spanProcessors: exporter === undefined ? [] : [new SimpleSpanProcessor({ exporter })],
  });
  // Spans are made through platform-shared-tracing's inSpan, which uses what is registered here
  registerGlobalTracing({
    tracerProvider: provider,
    contextManager: new AsyncLocalStorageContextManager().enable(),
    propagator: new W3CTraceContextPropagator(),
  });
  return {
    resource,
    exportSpans: (spans) => (exporter === undefined || spans.length === 0 ? Promise.resolve() : exportWith(exporter, [...spans])),
    forceFlush: () => provider.forceFlush(),
    shutdown: async () => {
      try {
        await provider.shutdown();
      } finally {
        disableGlobalTracing();
      }
    },
  };
}
