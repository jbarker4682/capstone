import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loginCache, type CacheEntry } from '../login-cache.ts';

const ENTRY: CacheEntry = {
  terminalKey: 'terminal-a',
  checkedAt: '2030-01-01T12:00:00.000Z',
  ok: true,
  lastSuccessAt: '2030-01-01T12:00:00.000Z',
  expiresAt: null,
  expirySource: 'none',
  identity: 'someone',
  problem: null,
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'login-cache-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('loginCache', () => {
  it('writes entries and reads them back, creating the folder', () => {
    const cache = loginCache(join(dir, 'state', 'logins.json'));
    cache.write({ a: ENTRY });
    expect(cache.read()).toEqual({ a: ENTRY });
  });

  it('counts a missing, corrupt or other-version file as empty, and drops malformed entries', () => {
    const path = join(dir, 'logins.json');
    expect(loginCache(path).read()).toEqual({});
    writeFileSync(path, '{ not json');
    expect(loginCache(path).read()).toEqual({});
    writeFileSync(path, JSON.stringify({ version: 2, accounts: { a: ENTRY } }));
    expect(loginCache(path).read()).toEqual({});
    writeFileSync(path, JSON.stringify({ version: 1, accounts: { a: ENTRY, b: { ...ENTRY, ok: 'yes' }, c: { ...ENTRY, expirySource: 'guessed' } } }));
    expect(loginCache(path).read()).toEqual({ a: ENTRY });
  });

  it('holds only the entry fields, so no token or key field can reach the file', () => {
    const path = join(dir, 'logins.json');
    loginCache(path).write({ a: ENTRY });
    const written: unknown = JSON.parse(readFileSync(path, 'utf8'));
    expect(written).toEqual({ version: 1, accounts: { a: ENTRY } });
    expect(Object.keys(ENTRY).sort()).toEqual(['checkedAt', 'expiresAt', 'expirySource', 'identity', 'lastSuccessAt', 'ok', 'problem', 'terminalKey']);
  });
});
