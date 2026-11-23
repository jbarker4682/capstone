import { freshUntil, isFresh, MARGIN_MINUTES } from '../fresh.ts';
import type { CacheEntry } from '../login-cache.ts';

// Generated entries and clocks: the skip rule for any account, not a real one
const MINUTE = 60_000;
const NOW = new Date('2030-01-01T12:00:00.000Z');
const KEY = 'terminal-a';
const TTL = 30;

function entry(overrides: Partial<CacheEntry> = {}): CacheEntry {
  return {
    terminalKey: KEY,
    checkedAt: NOW.toISOString(),
    ok: true,
    lastSuccessAt: NOW.toISOString(),
    expiresAt: null,
    expirySource: 'none',
    identity: 'someone',
    problem: null,
    ...overrides,
  };
}

const at = (minutes: number): Date => new Date(NOW.getTime() + minutes * MINUTE);
const account = { recheckAfterMinutes: TTL };

describe('isFresh', () => {
  it('counts a passing entry inside its TTL and not after it', () => {
    expect(isFresh(entry(), account, at(TTL - 1), KEY)).toBe(true);
    expect(isFresh(entry(), account, at(TTL), KEY)).toBe(false);
  });

  it('ends at the reported expiry less the margin when that comes first', () => {
    const expiring = entry({ expiresAt: at(TTL - 5).toISOString(), expirySource: 'reported' });
    expect(isFresh(expiring, account, at(TTL - 5 - MARGIN_MINUTES - 1), KEY)).toBe(true);
    expect(isFresh(expiring, account, at(TTL - 5 - MARGIN_MINUTES), KEY)).toBe(false);
  });

  it('ends at the TTL when that comes before the reported expiry', () => {
    const later = entry({ expiresAt: at(TTL * 100).toISOString(), expirySource: 'reported' });
    expect(freshUntil(later, account, KEY)).toEqual(at(TTL));
  });

  it('never counts a failed entry, one from another terminal, a missing one, or an account checked every time', () => {
    expect(isFresh(entry({ ok: false }), account, NOW, KEY)).toBe(false);
    expect(isFresh(entry(), account, NOW, 'terminal-b')).toBe(false);
    expect(isFresh(undefined, account, NOW, KEY)).toBe(false);
    expect(isFresh(entry(), { recheckAfterMinutes: 0 }, NOW, KEY)).toBe(false);
  });
});
