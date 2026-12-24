import { context, isSpanContextValid, propagation, SpanKind, SpanStatusCode, trace, type Attributes } from '@opentelemetry/api';

/** Incoming request headers; a W3C `traceparent` among them is continued. */
export type TraceHeaders = Readonly<Record<string, string | readonly string[] | undefined>>;

export interface SpanOptions {
  /** `internal` by default; `server` for a request handled, `client` for a call made (database, model). */
  readonly kind?: 'internal' | 'server' | 'client';
  readonly attributes?: Attributes;
  /** Headers whose `traceparent` the span continues; otherwise its parent is the active span, if any. */
  readonly parent?: TraceHeaders;
  /** What a failure is called in `error.type` (e.g. a SQLSTATE); the error's `name` by default. Never a message. */
  readonly errorType?: (error: unknown) => string;
}

/** What `inSpan` gives its callback. */
export interface SpanHandle {
  readonly traceId: string;
  readonly spanId: string;
  /** This span as a W3C `traceparent` header value, e.g. for a response to echo; undefined for a no-op span. */
  readonly traceparent: string | undefined;
  setAttributes(attributes: Attributes): void;
  /** Marks the span failed without throwing, for a caller that handles the error itself. */
  fail(errorType: string): void;
}

// One instrumentation scope for the repo's spans; the span name says what ran
const TRACER_NAME = 'capstone';

const KINDS = { internal: SpanKind.INTERNAL, server: SpanKind.SERVER, client: SpanKind.CLIENT } as const;

function nameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

/**
 * Runs `work` in a new active span and ends it after; a rejection marks it failed and is rethrown (spec 013 FR-017).
 * The tracer is looked up on each call, not once per module: a module-level tracer would keep a provider that a later
 * registration replaced. With no provider registered, the span is a no-op with all-zero ids.
 */
export function inSpan<T>(name: string, options: SpanOptions, work: (span: SpanHandle) => Promise<T>): Promise<T> {
  const parent = options.parent === undefined ? context.active() : propagation.extract(context.active(), options.parent);
  const spanOptions = { kind: KINDS[options.kind ?? 'internal'], ...(options.attributes === undefined ? {} : { attributes: options.attributes }) };
  return trace.getTracer(TRACER_NAME).startActiveSpan(name, spanOptions, parent, async (span) => {
    const spanContext = span.spanContext();
    const { traceId, spanId, traceFlags } = spanContext;
    const fail = (errorType: string) => {
      span.setStatus({ code: SpanStatusCode.ERROR });
      span.setAttribute('error.type', errorType);
    };
    const handle: SpanHandle = {
      traceId,
      spanId,
      traceparent: isSpanContextValid(spanContext) ? `00-${traceId}-${spanId}-${traceFlags.toString(16).padStart(2, '0')}` : undefined,
      setAttributes: (attributes) => span.setAttributes(attributes),
      fail,
    };
    try {
      return await work(handle);
    } catch (error) {
      fail(options.errorType?.(error) ?? nameOf(error));
      throw error;
    } finally {
      span.end();
    }
  });
}

/** The active span's ids, when there is a valid one (for log lines, spec 013 FR-016). */
export function activeTraceIds(): { traceId: string; spanId: string } | undefined {
  const spanContext = trace.getActiveSpan()?.spanContext();
  if (spanContext === undefined || !isSpanContextValid(spanContext)) {return undefined;}
  return { traceId: spanContext.traceId, spanId: spanContext.spanId };
}
