import { MAX_TRACE_SPANS, tracePayload } from '../../index.ts';
import { SAMPLE_SPAN } from './mocks/span.mock.ts';

describe('tracePayload', () => {
  it('takes up to MAX_TRACE_SPANS spans and refuses one more', () => {
    expect(tracePayload.safeParse({ spans: Array.from({ length: MAX_TRACE_SPANS }, () => SAMPLE_SPAN) }).success).toBe(true);
    expect(tracePayload.safeParse({ spans: Array.from({ length: MAX_TRACE_SPANS + 1 }, () => SAMPLE_SPAN) }).success).toBe(false);
  });

  it('reads nanosecond times past 2^53 without losing digits', () => {
    const parsed = tracePayload.parse({ spans: [SAMPLE_SPAN] });
    expect(parsed.spans[0]?.endTimeUnixNano).toBe(BigInt(SAMPLE_SPAN.endTimeUnixNano));
  });
});
