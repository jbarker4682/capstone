import { randomBytes } from 'node:crypto';
import type { Account, LoginStatus, Probe } from '../account.ts';
import { checkLogins } from '../check-logins.ts';
import type { CacheEntries, LoginCache } from '../login-cache.ts';

// Generated accounts with counting checks: the runner for any registry, not the real one
const NOW = new Date('2030-01-01T12:00:00.000Z');
const KEY = 'terminal-a';
const PROBE: Probe = {
  run: () => Promise.reject(new Error('not used')),
  get: () => Promise.reject(new Error('not used')),
  readFile: () => Promise.reject(new Error('not used')),
  env: {},
};

function counting(status: LoginStatus | Error, recheckAfterMinutes = 30): Account & { calls: number } {
  const account = {
    title: 'generated',
    fix: { say: 'fix it' },
    recheckAfterMinutes,
    calls: 0,
    check(): Promise<LoginStatus> {
      account.calls++;
      return status instanceof Error ? Promise.reject(status) : Promise.resolve(status);
    },
  };
  return account;
}

function memoryCache(start: CacheEntries = {}): LoginCache & { writes: CacheEntries[] } {
  let stored = start;
  const writes: CacheEntries[] = [];
  return {
    writes,
    read: () => stored,
    write(entries) {
      writes.push(entries);
      stored = entries;
    },
  };
}

// What the matcher hands the runner: each key with no inline assignments
const needs = <K extends string>(...keys: K[]): { key: K; env: Record<string, string> }[] => keys.map((key) => ({ key, env: {} }));

const PASS: LoginStatus = { ok: true, identity: 'someone', expirySource: 'none' };
const FAIL: LoginStatus = { ok: false, identity: '', expirySource: 'none', problem: 'expired' };

describe('checkLogins', () => {
  it('checks a stale account, writes once, and reuses the result on the next call', async () => {
    const accounts = { a: counting(PASS), b: counting(PASS) };
    const cache = memoryCache();
    const deps = { accounts, probe: PROBE, cache, now: () => NOW, terminalKey: KEY };
    const first = await checkLogins(needs('a', 'b'), deps);
    expect(first.map((result) => result.fromCache)).toEqual([false, false]);
    expect(cache.writes).toHaveLength(1);
    const second = await checkLogins(needs('a', 'b'), deps);
    expect(second.map((result) => result.fromCache)).toEqual([true, true]);
    expect([accounts.a.calls, accounts.b.calls]).toEqual([1, 1]);
    expect(cache.writes).toHaveLength(1);
  });

  it('re-checks in another terminal', async () => {
    const accounts = { a: counting(PASS) };
    const cache = memoryCache();
    await checkLogins(needs('a'), { accounts, probe: PROBE, cache, now: () => NOW, terminalKey: KEY });
    await checkLogins(needs('a'), { accounts, probe: PROBE, cache, now: () => NOW, terminalKey: 'terminal-b' });
    expect(accounts.a.calls).toBe(2);
  });

  it('records a failure, which is checked again next time, and keeps the last success', async () => {
    const cache = memoryCache({
      a: { terminalKey: KEY, checkedAt: 'x', ok: true, lastSuccessAt: '2029-12-31T00:00:00.000Z', expiresAt: null, expirySource: 'none', identity: 'someone', problem: null },
    });
    const accounts = { a: counting(FAIL, 1) };
    const [result] = await checkLogins(needs('a'), { accounts, probe: PROBE, cache, now: () => NOW, terminalKey: KEY });
    expect(result?.status.ok).toBe(false);
    expect(cache.read()['a']).toMatchObject({ ok: false, problem: 'expired', lastSuccessAt: '2029-12-31T00:00:00.000Z' });
    await checkLogins(needs('a'), { accounts, probe: PROBE, cache, now: () => NOW, terminalKey: KEY });
    expect(accounts.a.calls).toBe(2);
  });

  it('reports a throwing check as invalid and never caches an account checked every time', async () => {
    const accounts = { broken: counting(new Error('boom')), live: counting(PASS, 0) };
    const cache = memoryCache();
    const results = await checkLogins(needs('broken', 'live'), { accounts, probe: PROBE, cache, now: () => NOW, terminalKey: KEY });
    expect(results[0]?.status).toMatchObject({ ok: false, problem: 'boom' });
    expect(Object.keys(cache.read())).toEqual(['broken']);
  });

  it('checks a need with inline assignments with them, never from or into the cache (#297)', async () => {
    const seen: (string | undefined)[] = [];
    const account = {
      title: 'generated',
      fix: { say: 'fix it' },
      recheckAfterMinutes: 30,
      check(probe: Probe): Promise<LoginStatus> {
        seen.push(probe.env['HOST_X']);
        return Promise.resolve(PASS);
      },
    };
    const cache = memoryCache({
      a: { terminalKey: KEY, checkedAt: 'x', ok: true, lastSuccessAt: NOW.toISOString(), expiresAt: null, expirySource: 'none', identity: 'someone', problem: null },
    });
    const probe: Probe = { ...PROBE, env: { HOST_X: 'from-hook', OTHER: 'kept' } };
    const [result] = await checkLogins([{ key: 'a', env: { HOST_X: 'from-command' } }], { accounts: { a: account }, probe, cache, now: () => NOW, terminalKey: KEY });
    expect(seen).toEqual(['from-command']);
    expect(result).toMatchObject({ fromCache: false });
    expect(result?.cachedUntil).toBeUndefined();
    expect(cache.writes).toHaveLength(0);
  });

  it('starts a check child process with the inline assignments too (#297)', async () => {
    const childEnv: (string | undefined)[] = [];
    const probe: Probe = {
      ...PROBE,
      env: { HOST_X: 'from-hook' },
      run: (_command, _args, options) => {
        childEnv.push(options.env?.['HOST_X']);
        return Promise.resolve({ code: 0, stdout: '', stderr: '' });
      },
    };
    const account = {
      title: 'generated',
      fix: { say: 'fix it' },
      recheckAfterMinutes: 30,
      async check(given: Probe): Promise<LoginStatus> {
        await given.run('tool-x', ['status'], { timeoutMs: 1 });
        return PASS;
      },
    };
    const deps = { accounts: { a: account }, probe, cache: memoryCache(), now: () => NOW, terminalKey: KEY };
    await checkLogins([{ key: 'a', env: { HOST_X: 'from-command' } }], deps);
    await checkLogins(needs('a'), { ...deps, cache: memoryCache() });
    expect(childEnv).toEqual(['from-command', 'from-hook']);
  });

  it("keeps a call's own environment exactly, and gives a call that names none the merged one", async () => {
    const name = (prefix: string) => `${prefix}_${randomBytes(4).toString('hex').toUpperCase()}`;
    const [hookName, commandName, ownName] = [name('HOOK'), name('COMMAND'), name('OWN')];
    const own = { [ownName]: randomBytes(8).toString('hex') };
    const seen: (Probe['env'] | undefined)[] = [];
    const probe: Probe = {
      ...PROBE,
      env: { [hookName]: 'from-hook' },
      run: (_command, _args, options) => {
        seen.push(options.env);
        return Promise.resolve({ code: 0, stdout: '', stderr: '' });
      },
    };
    const account = {
      title: 'generated',
      fix: { say: 'fix it' },
      recheckAfterMinutes: 30,
      async check(given: Probe): Promise<LoginStatus> {
        await given.run('tool-x', ['own'], { timeoutMs: 1, env: own });
        await given.run('tool-x', ['shared'], { timeoutMs: 1 });
        return PASS;
      },
    };
    await checkLogins([{ key: 'a', env: { [commandName]: 'from-command' } }], { accounts: { a: account }, probe, cache: memoryCache(), now: () => NOW, terminalKey: KEY });
    expect(seen).toEqual([own, { [hookName]: 'from-hook', [commandName]: 'from-command' }]);
  });
});
