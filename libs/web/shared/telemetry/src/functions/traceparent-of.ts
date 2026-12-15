import type { SpanIds } from '../types.ts';

/** The W3C `traceparent` for those ids, sampled, in the form the chat service's own `traceparentOf` makes. */
export function traceparentOf(ids: SpanIds): string {
  return `00-${ids.traceId}-${ids.spanId}-01`;
}
