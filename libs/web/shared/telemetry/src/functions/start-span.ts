import type { SpanAttributes, StartedSpan } from '../types.ts';
import { allowedAttributes } from './allowed-attributes.ts';
import { newSpanId } from './new-span-id.ts';
import { newTraceId } from './new-trace-id.ts';
import { nowUnixNano } from './now-unix-nano.ts';
import { spanOf } from './span-of.ts';
import { traceparentOf } from './traceparent-of.ts';

/** Starts a span in a new trace; its attributes are filtered to the allowlist. */
export function startSpan(name: string, attributes: SpanAttributes): StartedSpan {
  const ids = { traceId: newTraceId(), spanId: newSpanId() };
  const startTimeUnixNano = nowUnixNano();

  return {
    ...ids,
    traceparent: traceparentOf(ids),
    end: (extra = {}) =>
      spanOf({
        name,
        ids,
        startTimeUnixNano,
        endTimeUnixNano: nowUnixNano(),
        attributes: allowedAttributes({ ...attributes, ...extra }),
      }),
  };
}
