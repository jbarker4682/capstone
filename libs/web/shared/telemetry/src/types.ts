import type { BrowserSpanAttribute, BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';

/** A browser span's attributes: only the allowlisted keys, each a string, number or boolean. */
export type SpanAttributes = Partial<Record<BrowserSpanAttribute, string | number | boolean>>;

/** W3C Trace Context trace and span identifiers for one span. */
export interface SpanIds {
  /**
   * 16-character lowercase hexadecimal W3C span identifier.
   * @example '00f067aa0ba902b7'
   */
  readonly spanId: string;

  /**
   * 32-character lowercase hexadecimal W3C trace identifier.
   * @example '4bf92f3577b34da6a3ce929d0e0e4736'
   */
  readonly traceId: string;
}

/** Structured fields assembled into one relay-ready browser span payload. */
export interface SpanInput {
  /**
   * Allowlisted attributes attached to the finished span.
   * @example { 'session.id': 's1' }
   */
  readonly attributes: SpanAttributes;

  /**
   * Span end timestamp as Unix epoch nanoseconds in decimal string form.
   * @example '1760000000000000000'
   */
  readonly endTimeUnixNano: string;

  /**
   * Trace and span identifiers for this span.
   * @example { traceId: '4bf92f3577b34da6a3ce929d0e0e4736', spanId: '00f067aa0ba902b7' }
   */
  readonly ids: SpanIds;

  /**
   * Logical span operation name.
   * @example 'chat.turn.submit'
   */
  readonly name: string;

  /**
   * Span start timestamp as Unix epoch nanoseconds in decimal string form.
   * @example '1760000000000000000'
   */
  readonly startTimeUnixNano: string;
}

/** A started browser span: its ids and `traceparent` for the request it covers, and `end` to finish it. */
export interface StartedSpan {
  /**
   * 16-character lowercase hexadecimal W3C span identifier.
   * @example '00f067aa0ba902b7'
   */
  readonly spanId: string;

  /**
   * 32-character lowercase hexadecimal W3C trace identifier.
   * @example '4bf92f3577b34da6a3ce929d0e0e4736'
   */
  readonly traceId: string;

  /**
   * W3C `traceparent` header value for outbound request correlation.
   * @example '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'
   */
  readonly traceparent: string;

  /**
   * Finishes the span with any further allowlisted attributes, returning the relay payload.
   * @example span.end({ 'http.response.status_code': 200 })
   */
  readonly end: (extra?: SpanAttributes) => BrowserSpanInput;
}

/** Sends finished browser spans to the chat service's `POST /traces` relay. */
export interface TraceRelay {
  /**
   * Sends every buffered span immediately. Never rejects.
   * @example await relay.flush()
   */
  readonly flush: () => Promise<void>;

  /**
   * Buffers a finished span; it goes out after a short pause, or when the page is hidden.
   * @example relay.send(span.end())
   */
  readonly send: (span: BrowserSpanInput) => void;
}
