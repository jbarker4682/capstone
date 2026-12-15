import { newSpanId } from '../new-span-id.ts';
import { newTraceId } from '../new-trace-id.ts';
import { traceparentOf } from '../traceparent-of.ts';

describe('trace ids', () => {
  afterEach(() => vi.restoreAllMocks());

  it('makes 32- and 16-digit hex ids and a traceparent built from them', () => {
    const ids = { traceId: newTraceId(), spanId: newSpanId() };
    expect(ids.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(ids.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(traceparentOf(ids).split('-')).toEqual(['00', ids.traceId, ids.spanId, '01']);
  });

  it('draws again when the random bytes are all zero, which W3C Trace Context forbids', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementationOnce((array) => array);
    expect(newSpanId()).not.toBe('0'.repeat(16));
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
