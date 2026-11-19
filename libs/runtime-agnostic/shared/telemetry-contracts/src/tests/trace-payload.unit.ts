import { MAX_TRACE_SPANS, tracePayload, type BrowserSpanInput } from '../trace-payload.ts';

const span: BrowserSpanInput = {
  traceId: '0af7651916cd43dd8448eb211c80319c',
  spanId: 'b7ad6b7169203331',
  name: 'chat.turn.submit',
  startTimeUnixNano: '1794787738000000000',
  endTimeUnixNano: '1794787738500000000',
};

describe('tracePayload', () => {
  it(`takes up to MAX_TRACE_SPANS spans and refuses one more`, () => {
    expect(tracePayload.safeParse({ spans: Array.from({ length: MAX_TRACE_SPANS }, () => span) }).success).toBe(true);
    expect(tracePayload.safeParse({ spans: Array.from({ length: MAX_TRACE_SPANS + 1 }, () => span) }).success).toBe(false);
  });

  it('reads nanosecond times past 2^53 without losing digits', () => {
    const parsed = tracePayload.parse({ spans: [span] });
    expect(parsed.spans[0]?.endTimeUnixNano).toBe(BigInt(span.endTimeUnixNano));
  });
});
