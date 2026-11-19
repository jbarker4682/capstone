import { randomBytes } from 'node:crypto';
import { activeTraceIds } from 'platform-shared-tracing';

/** A request's trace and span ids: its own trace when tracing runs; otherwise fresh ids, since every row records one. */
export function traceIds(): { traceId: string; spanId: string } {
  return activeTraceIds() ?? { traceId: randomBytes(16).toString('hex'), spanId: randomBytes(8).toString('hex') };
}

/** The W3C `traceparent` for those ids, sampled, as the signed MCP requests carry it. */
export const traceparentOf = (ids: { readonly traceId: string; readonly spanId: string }): string => `00-${ids.traceId}-${ids.spanId}-01`;
