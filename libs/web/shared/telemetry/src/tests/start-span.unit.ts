import { tracePayload } from 'runtime-agnostic-shared-telemetry-contracts';
import type { SpanAttributes } from '../span-attributes.ts';
import { startSpan } from '../start-span.ts';
import { traceparentOf } from '../trace-ids.ts';

describe('startSpan', () => {
  it("gives a traceparent made of the span's own ids, and ends with the same ids", () => {
    const span = startSpan('chat.turn.submit', { 'session.id': 's1' });
    expect(span.traceparent).toBe(traceparentOf(span));
    const ended = span.end();
    expect({ traceId: ended.traceId, spanId: ended.spanId }).toEqual({ traceId: span.traceId, spanId: span.spanId });
  });

  it('ends no earlier than it started, in the form the relay accepts', () => {
    const ended = startSpan('chat.turn.submit', {}).end({ 'chat.turn.outcome': 'answer', 'http.response.status_code': 200 });
    expect(BigInt(ended.endTimeUnixNano) >= BigInt(ended.startTimeUnixNano)).toBe(true);
    expect(tracePayload.safeParse({ spans: [ended] }).success).toBe(true);
  });

  it('records the start attributes and the ones given at the end', () => {
    const start: SpanAttributes = { 'session.id': 's1' };
    const extra: SpanAttributes = { 'chat.turn.outcome': 'answer' };
    expect(startSpan('chat.turn.submit', start).end(extra).attributes).toEqual({ ...start, ...extra });
  });
});
