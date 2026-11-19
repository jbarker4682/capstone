import type { Server } from 'node:http';
import { Writable } from 'node:stream';
import { createLogger } from 'platform-shared-logging';
import { createAppServer } from '../../server.ts';
import { sendJson } from '../body.ts';
import { ownerFromSetting } from '../owner.ts';
import { createRateLimiter, createTokenBucket, rateLimited, type RateLimiter } from '../rate-limit.ts';
import type { Route } from '../router.ts';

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
  const OWNER = 'ada';
  let server: Server;
  let base: string;
  let handled: number;
  let keys: string[];

  beforeEach(async () => {
    handled = 0;
    keys = [];
    const inner: Route = {
      method: 'POST',
      path: '/work',
      handler: (_request, response) => {
        handled += 1;
        sendJson(response, 200, { ok: true });
      },
    };
    const refuseAfterOne: RateLimiter = {
      take: (key) => {
        keys.push(key);
        return keys.length === 1;
      },
    };
    const quiet = createLogger({ name: 'test', level: 'error', stream: new Writable({ write: (_chunk, _encoding, done) => done() }) });
    server = createAppServer({ logger: quiet, ownerOf: ownerFromSetting(OWNER), routes: [rateLimited(inner, refuseAfterOne)] });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
    base = `http://127.0.0.1:${address.port}`;
  });

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  it('answers 429 rate_limit_exceeded over the limit without running the route, keyed by the acting owner', async () => {
    const first = await fetch(`${base}/work`, { method: 'POST', body: '{}' });
    const second = await fetch(`${base}/work`, { method: 'POST', body: '{}' });

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: 'rate_limit_exceeded' });
    expect(handled).toBe(1);
    expect(keys).toEqual([OWNER, OWNER]);
  });
});
