import { newSpanId } from '../new-span-id.ts';
import { newTraceId } from '../new-trace-id.ts';
import { traceparentOf } from '../traceparent-of.ts';

describe('traceparentOf', () => {
  it('builds a sampled W3C traceparent header from trace and span ids', () => {
    const ids = { traceId: newTraceId(), spanId: newSpanId() };
    expect(traceparentOf(ids).split('-')).toEqual(['00', ids.traceId, ids.spanId, '01']);
  });
});
