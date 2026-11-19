import { sendJson } from './body.ts';
import type { Route } from './router.ts';

export interface TokenBucket {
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

/** A token bucket: it starts full, refills continuously, and never holds more than `capacity`. */
export function createTokenBucket({ capacity, refillPerSecond, now = () => performance.now() }: TokenBucketOptions): TokenBucket {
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

export interface RateLimiter {
  /** Takes one token from `key`'s bucket; false when none is left. */
  take(key: string): boolean;
}

/**
 * One token bucket per key, each made full on its key's first request, all in this process (spec 012 FR-038; spec 013
 * contracts/aws-infra-and-cli.md 4.3). The chat routes key by the acting owner (Phase 6 Q1): with one `OWNER_ID` that
 * is one bucket per route per process, and once sign-in (#122) names the user, each user gets their own.
 */
export function createRateLimiter(options: TokenBucketOptions): RateLimiter {
  const buckets = new Map<string, TokenBucket>();
  return {
    take(key) {
      let bucket = buckets.get(key);
      if (bucket === undefined) {
        bucket = createTokenBucket(options);
        buckets.set(key, bucket);
      }
      return bucket.take();
    },
  };
}

/**
 * The route, refusing a request over its limit with `429 rate_limit_exceeded` before the handler runs: before the
 * body is read, a stream starts, or the model or a database is reached (spec 012 US4 scenario 5).
 */
export function rateLimited(route: Route, limiter: RateLimiter): Route {
  return {
    ...route,
    handler: (request, response, context) => {
      if (!limiter.take(context.ownerId)) return sendJson(response, 429, { error: 'rate_limit_exceeded' });
      return route.handler(request, response, context);
    },
  };
}
