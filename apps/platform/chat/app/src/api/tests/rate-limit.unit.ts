import type { Server, ServerResponse } from 'node:http';
import { Writable } from 'node:stream';
import { createLogger } from 'platform-shared-logging';
import { meResponse } from 'runtime-agnostic-chat-contracts';
import { generate } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../tests/support/generated-data.ts';
import { createAppServer } from '../../server.ts';
import { sendJson } from '../body.ts';
import { ANONYMOUS_KEY, createRateLimiter, createTokenBucket, rateLimited, type RateLimiter } from '../rate-limit.ts';
import type { PublicRoute, Route } from '../router.ts';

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

describe('createRateLimiter', () => {
  it('gives each key its own bucket', () => {
    const limiter = createRateLimiter({ capacity: 1, refillPerSecond: 0, now: () => 0 });

    expect([limiter.take('ada'), limiter.take('ada'), limiter.take('grace'), limiter.take('grace')]).toEqual([true, false, true, false]);
  });
});

describe('rateLimited', () => {
  // A generated caller, whose user id keys a protected route's bucket
  const caller = meResponse.parse(generate(meResponse, { seed: SEEDS[0] ?? 1 }));
  let server: Server;
  let base: string;
  let handled: number;
  let keys: string[];

  beforeEach(async () => {
    handled = 0;
    keys = [];
    const work = (_request: unknown, response: ServerResponse) => {
      handled += 1;
      sendJson(response, 200, { ok: true });
    };
    const inner: Route = { method: 'POST', path: '/work', handler: work };
    const open: PublicRoute = { method: 'POST', path: '/open', public: true, handler: work };
    const refuseAfterOne: RateLimiter = {
      take: (key) => {
        keys.push(key);
        return keys.length === 1;
      },
    };
    const quiet = createLogger({ name: 'test', level: 'error', stream: new Writable({ write: (_chunk, _encoding, done) => done() }) });
    server = createAppServer({
      logger: quiet,
      resolveCaller: () => Promise.resolve({ ok: true, caller }),
      routes: [rateLimited(inner, refuseAfterOne), rateLimited(open, refuseAfterOne)],
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
    base = `http://127.0.0.1:${address.port}`;
  });

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  it.each([
    ['a protected route, keyed by the caller', '/work', () => caller.userId],
    ['a public route, keyed by the one key all its callers share', '/open', () => ANONYMOUS_KEY],
  ])('answers 429 rate_limit_exceeded over the limit without running %s', async (_case, path, key) => {
    const first = await fetch(`${base}${path}`, { method: 'POST', body: '{}' });
    const second = await fetch(`${base}${path}`, { method: 'POST', body: '{}' });

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: 'rate_limit_exceeded' });
    expect(handled).toBe(1);
    expect(keys).toEqual([key(), key()]);
  });
});
