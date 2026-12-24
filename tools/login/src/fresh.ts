import type { Account } from './account.ts';
import type { CacheEntry } from './login-cache.ts';

/** A reported expiry counts only until this long before it */
export const MARGIN_MINUTES = 10;

const MINUTE_MS = 60_000;

/**
 * Until when a cached result counts: the earlier of its TTL and its reported expiry less the margin (owner,
 * 2026-11-22: Claude's login re-checks every 24 hours or in a new terminal, before its reported expiry). Undefined
 * when it never counts: a failure, a check from another terminal, or an account checked every time.
 */
export function freshUntil(entry: CacheEntry | undefined, account: Pick<Account, 'recheckAfterMinutes'>, terminalKey: string): Date | undefined {
  if (entry === undefined || !entry.ok || entry.lastSuccessAt === null) {return undefined;}
  if (entry.terminalKey !== terminalKey || account.recheckAfterMinutes <= 0) {return undefined;}
  const ends = [Date.parse(entry.lastSuccessAt) + account.recheckAfterMinutes * MINUTE_MS];
  if (entry.expiresAt !== null) {ends.push(Date.parse(entry.expiresAt) - MARGIN_MINUTES * MINUTE_MS);}
  const until = Math.min(...ends);
  return Number.isNaN(until) ? undefined : new Date(until);
}

/** Whether a cached result still counts now, so the account is not checked again */
export function isFresh(entry: CacheEntry | undefined, account: Pick<Account, 'recheckAfterMinutes'>, now: Date, terminalKey: string): boolean {
  const until = freshUntil(entry, account, terminalKey);
  return until !== undefined && now.getTime() < until.getTime();
}
