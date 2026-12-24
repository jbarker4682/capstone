import type { Account, LoginStatus, Probe } from './account.ts';
import { freshUntil, isFresh } from './fresh.ts';
import type { CacheEntries, CacheEntry, LoginCache } from './login-cache.ts';
import type { Need } from './match-accounts.ts';

export interface CheckDeps<K extends string> {
  readonly accounts: Readonly<Record<K, Account>>;
  readonly probe: Probe;
  readonly cache: LoginCache;
  readonly now: () => Date;
  readonly terminalKey: string;
}

export interface CheckedLogin {
  readonly key: string;
  readonly account: Account;
  readonly status: LoginStatus;
  /** True when the cached result was used and the account was not checked again */
  readonly fromCache: boolean;
  /** Until when this result counts, when it is cached */
  readonly cachedUntil?: Date;
}

function statusOf(entry: CacheEntry): LoginStatus {
  return {
    ok: entry.ok,
    identity: entry.identity,
    expirySource: entry.expirySource,
    ...(entry.expiresAt === null ? {} : { expiresAt: entry.expiresAt }),
    ...(entry.problem === null ? {} : { problem: entry.problem }),
  };
}

function entryOf(status: LoginStatus, previous: CacheEntry | undefined, now: Date, terminalKey: string): CacheEntry {
  return {
    terminalKey,
    checkedAt: now.toISOString(),
    ok: status.ok,
    // A failure keeps when the login last passed, for the owner's report
    lastSuccessAt: status.ok ? now.toISOString() : (previous?.lastSuccessAt ?? null),
    expiresAt: status.expiresAt ?? null,
    expirySource: status.expirySource,
    identity: status.identity,
    problem: status.ok ? null : (status.problem ?? 'check failed'),
  };
}

// An option that throws is reported as an invalid login, so one broken option never stops the others
async function checkOne(account: Account, probe: Probe): Promise<LoginStatus> {
  try {
    return await account.check(probe);
  } catch (error) {
    return { ok: false, identity: '', expirySource: 'none', problem: error instanceof Error ? error.message : String(error) };
  }
}

// A command's inline assignments change what its check talks to, so a result made with or without them never stands
// in for the other (#297)
function hasInlineEnv<K extends string>(need: Need<K>): boolean {
  return Object.keys(need.env).length > 0;
}

/**
 * Each needed account's login: the cached result while it is fresh, else the option's check (all in parallel), then
 * one cache write. A need with inline assignments is checked with them over the probe's environment and is neither
 * read from nor written to the cache. An account checked every time (recheckAfterMinutes 0) is never written.
 */
export async function checkLogins<K extends string>(needs: readonly Need<K>[], deps: CheckDeps<K>): Promise<CheckedLogin[]> {
  const entries: CacheEntries = deps.cache.read();
  const now = deps.now();
  const results = await Promise.all(
    needs.map(async (need): Promise<CheckedLogin> => {
      const { key } = need;
      const account = deps.accounts[key];
      const entry = hasInlineEnv(need) ? undefined : entries[key];
      if (entry !== undefined && isFresh(entry, account, now, deps.terminalKey)) {
        const until = freshUntil(entry, account, deps.terminalKey);
        return { key, account, status: statusOf(entry), fromCache: true, ...(until === undefined ? {} : { cachedUntil: until }) };
      }
      // The option reads the same environment its child processes get. A call that names its own environment (bws gets
      // only its token, PATH and HOME) keeps exactly that: the option built it from this env, inline assignments
      // included
      const env = { ...deps.probe.env, ...need.env };
      const probe: Probe = { ...deps.probe, env, run: (command, args, options) => deps.probe.run(command, args, { ...options, env: options.env ?? env }) };
      return { key, account, status: await checkOne(account, probe), fromCache: false };
    }),
  );
  const cacheable = new Set<string>(needs.filter((need) => !hasInlineEnv(need)).map((need) => need.key));
  const checked = results.filter((result) => !result.fromCache && result.account.recheckAfterMinutes > 0 && cacheable.has(result.key));
  if (checked.length === 0) {return results;}
  const updated: Record<string, CacheEntry> = { ...entries };
  for (const result of checked) {updated[result.key] = entryOf(result.status, entries[result.key], now, deps.terminalKey);}
  deps.cache.write(updated);
  const written = new Set(checked.map((result) => result.key));
  return results.map((result) => {
    const entry = updated[result.key];
    const until = written.has(result.key) && entry !== undefined ? freshUntil(entry, result.account, deps.terminalKey) : result.cachedUntil;
    return { ...result, ...(until === undefined ? {} : { cachedUntil: until }) };
  });
}
