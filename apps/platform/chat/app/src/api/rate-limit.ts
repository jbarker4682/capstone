export interface RateLimiter {
  /** Takes one token; false when none is left, so the request is refused. */
  take(): boolean;
}

export interface TokenBucketOptions {
  /** The most tokens held, so the largest burst. */
  readonly capacity: number;
  readonly refillPerSecond: number;
  /** Milliseconds from any fixed start; tests pass a fake clock. */
  readonly now?: () => number;
}

/**
 * A token bucket, one per process: it starts full, refills continuously, and never holds more than `capacity`
 * (spec 013 contracts/aws-infra-and-cli.md 4.3, critique R2-C21). Per process, not per client: the relay has no
 * caller identity to key on, and a Lambda instance serves one request at a time.
 */
export function createTokenBucket({ capacity, refillPerSecond, now = () => performance.now() }: TokenBucketOptions): RateLimiter {
  let tokens = capacity;
  let last = now();
  return {
    take() {
      const at = now();
      tokens = Math.min(capacity, tokens + ((at - last) / 1000) * refillPerSecond);
      last = at;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
}
