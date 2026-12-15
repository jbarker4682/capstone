import type { BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';
import type { SpanInput } from '../types.ts';

export function spanOf({ attributes, endTimeUnixNano, ids, name, startTimeUnixNano }: SpanInput): BrowserSpanInput {
  return {
    traceId: ids.traceId,
    spanId: ids.spanId,
    name,
    startTimeUnixNano,
    endTimeUnixNano,
    attributes,
  };
}
