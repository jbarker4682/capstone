import { hexOf } from './hex-of.ts';

// W3C Trace Context: an all-zero trace or span id is invalid, so one is drawn again
function randomId(bytes: number): string {
  for (;;) {
    const values = crypto.getRandomValues(new Uint8Array(bytes));
    if (values.some((byte) => byte !== 0)) return hexOf(values);
  }
}

/** A new trace id: 16 random bytes as 32 hex digits. */
export const newTraceId = (): string => randomId(16);

/** A new span id: 8 random bytes as 16 hex digits. */
export const newSpanId = (): string => randomId(8);

/** The W3C `traceparent` for those ids, sampled, in the form the chat service's own `traceparentOf` makes. */
export const traceparentOf = (ids: { readonly traceId: string; readonly spanId: string }): string => `00-${ids.traceId}-${ids.spanId}-01`;
