import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { ExpirySource } from './account.ts';
import { isObject, jsonObject, objectField } from './json-object.ts';

// One entry per account in .agents/state/logins.json, gitignored (#288). It holds only what a LoginStatus says and
// when it was checked, so no token or key can reach it.
export interface CacheEntry {
  /** The terminal session the check ran in (terminal-key.ts) */
  readonly terminalKey: string;
  readonly checkedAt: string;
  readonly ok: boolean;
  readonly lastSuccessAt: string | null;
  readonly expiresAt: string | null;
  readonly expirySource: ExpirySource;
  readonly identity: string;
  readonly problem: string | null;
}

export type CacheEntries = Readonly<Record<string, CacheEntry>>;

export interface LoginCache {
  read(): CacheEntries;
  write(entries: CacheEntries): void;
}

const VERSION = 1;
const EXPIRY_SOURCES: ReadonlySet<string> = new Set<ExpirySource>(['reported', 'documented', 'none']);

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isEntry(entry: unknown): entry is CacheEntry {
  if (!isObject(entry)) {return false;}
  return (
    typeof entry['terminalKey'] === 'string' &&
    typeof entry['checkedAt'] === 'string' &&
    typeof entry['ok'] === 'boolean' &&
    isNullableString(entry['lastSuccessAt']) &&
    isNullableString(entry['expiresAt']) &&
    typeof entry['expirySource'] === 'string' &&
    EXPIRY_SOURCES.has(entry['expirySource']) &&
    typeof entry['identity'] === 'string' &&
    isNullableString(entry['problem'])
  );
}

function parse(text: string): CacheEntries {
  const file = jsonObject(text);
  if (file === undefined || file['version'] !== VERSION) {return {};}
  const accounts = objectField(file, 'accounts') ?? {};
  return Object.fromEntries(Object.entries(accounts).filter((pair): pair is [string, CacheEntry] => isEntry(pair[1])));
}

/** The login cache at that path; a missing, unreadable or corrupt file counts as empty */
export function loginCache(path: string): LoginCache {
  return {
    read() {
      try {
        return parse(readFileSync(path, 'utf8'));
      } catch {
        return {};
      }
    },
    write(entries) {
      mkdirSync(dirname(path), { recursive: true });
      // Written whole, then renamed, so a check running at the same time never reads half a file
      const temporary = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
      writeFileSync(temporary, `${JSON.stringify({ version: VERSION, accounts: entries }, null, 2)}\n`);
      renameSync(temporary, path);
    },
  };
}
