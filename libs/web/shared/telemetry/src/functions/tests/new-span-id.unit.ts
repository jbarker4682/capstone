import { newSpanId } from '../new-span-id.ts';

describe('newSpanId', () => {
  afterEach(() => vi.restoreAllMocks());

  it('makes a 16-digit lowercase hex span id', () => {
    expect(newSpanId()).toMatch(/^[0-9a-f]{16}$/);
  });

  it('draws again when the random bytes are all zero, which W3C Trace Context forbids', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementationOnce((array) => array);
    expect(newSpanId()).not.toBe('0'.repeat(16));
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
