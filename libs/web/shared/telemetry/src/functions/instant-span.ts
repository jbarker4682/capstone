import type { BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';
import type { SpanAttributes } from '../types.ts';
import { allowedAttributes } from './allowed-attributes.ts';
import { newSpanId } from './new-span-id.ts';
import { newTraceId } from './new-trace-id.ts';
import { nowUnixNano } from './now-unix-nano.ts';
import { spanOf } from './span-of.ts';

/** A zero-length span for something that happened at one moment, such as a Web Vitals report. */
export function instantSpan(name: string, attributes: SpanAttributes): BrowserSpanInput {
  const now = nowUnixNano();

  return spanOf({
    name,
    ids: { traceId: newTraceId(), spanId: newSpanId() },
    startTimeUnixNano: now,
    endTimeUnixNano: now,
    attributes: allowedAttributes(attributes),
  });
}
