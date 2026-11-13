import { createTokenBucket } from '../rate-limit.ts';

describe('createTokenBucket', () => {
  it('lets a burst of capacity through, refuses the next, and has one token back after a second', () => {
    let now = 0;
    const bucket = createTokenBucket({ capacity: 10, refillPerSecond: 1, now: () => now });

    expect(Array.from({ length: 10 }, () => bucket.take())).toEqual(Array.from({ length: 10 }, () => true));
    expect(bucket.take()).toBe(false);

    now = 1000;
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
  });

  it('never holds more than its capacity', () => {
    let now = 0;
    const bucket = createTokenBucket({ capacity: 2, refillPerSecond: 1, now: () => now });
    now = 60_000;

    expect([bucket.take(), bucket.take(), bucket.take()]).toEqual([true, true, false]);
  });
});
