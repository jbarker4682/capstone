import type { BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';
import { allowedAttributes, type SpanAttributes } from './span-attributes.ts';
import { newSpanId, newTraceId, traceparentOf } from './trace-ids.ts';

/** A started browser span: its ids and `traceparent` for the request it covers, and `end` to finish it. */
export interface StartedSpan {
  readonly traceId: string;
  readonly spanId: string;
  readonly traceparent: string;
  /** Finishes the span with any further attributes, giving it in the form the relay takes. */
  end(extra?: SpanAttributes): BrowserSpanInput;
}

// The relay's time format: nanoseconds since the epoch as a decimal string, since the value is past 2^53. The
// milliseconds are split so the whole part keeps every digit
function nowUnixNano(): string {
  const ms = performance.timeOrigin + performance.now();
  const whole = Math.trunc(ms);
  return (BigInt(whole) * 1_000_000n + BigInt(Math.round((ms - whole) * 1_000_000))).toString();
}

function spanOf(name: string, ids: { traceId: string; spanId: string }, start: string, end: string, attributes: SpanAttributes): BrowserSpanInput {
  return { traceId: ids.traceId, spanId: ids.spanId, name, startTimeUnixNano: start, endTimeUnixNano: end, attributes };
}

/** Starts a span in a new trace; its attributes are filtered to the allowlist. */
export function startSpan(name: string, attributes: SpanAttributes): StartedSpan {
  const ids = { traceId: newTraceId(), spanId: newSpanId() };
  const start = nowUnixNano();
  return {
    ...ids,
    traceparent: traceparentOf(ids),
    end: (extra = {}) => spanOf(name, ids, start, nowUnixNano(), allowedAttributes({ ...attributes, ...extra })),
  };
}

/** A zero-length span for something that happened at one moment, such as a Web Vitals report. */
export function instantSpan(name: string, attributes: SpanAttributes): BrowserSpanInput {
  const now = nowUnixNano();
  return spanOf(name, { traceId: newTraceId(), spanId: newSpanId() }, now, now, allowedAttributes(attributes));
}
