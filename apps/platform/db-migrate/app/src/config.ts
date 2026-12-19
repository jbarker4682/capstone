import { isLogLevel, type LogLevel } from 'platform-shared-logging';
import { isTenantName, TENANT_NAME_RULE } from 'platform-shared-postgres';
import { readSetting, type Env, type Setting } from 'runtime-agnostic-shared-config';
import { ADMIN_PASSWORD_SECRET, LOGIN_PASSWORD_SECRETS, type SecretNames } from './login-secrets.ts';

// Connection URLs never hold a password: each login's password comes from the secret source (ADR 0089, FR-059)
function databaseUrl(raw: string): string | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  const scheme = url.protocol === 'postgres:' || url.protocol === 'postgresql:';
  return scheme && url.hostname !== '' && url.pathname.length > 1 && url.password === '' ? url.href : undefined;
}

const URL_EXPECTED = 'a postgres:// URL with a host and a database, and no password';

export const ADMIN_DATABASE_URL: Setting<string> = {
  name: 'ADMIN_DATABASE_URL',
  parse: databaseUrl,
  expected: URL_EXPECTED,
  hideValue: true,
};

/**
 * The routine commands' base URL, with no login: each puts its own login and the tenant's database in it, so the
 * function that runs them never holds the admin's URL or password (ADR 0098).
 */
export const DATABASE_URL: Setting<string> = {
  name: 'DATABASE_URL',
  parse: databaseUrl,
  expected: URL_EXPECTED,
  hideValue: true,
};

export const TENANT: Setting<string> = {
  name: 'TENANT',
  parse: (raw) => (isTenantName(raw) ? raw : undefined),
  expected: TENANT_NAME_RULE,
};

export const LOG_LEVEL: Setting<LogLevel> = {
  name: 'LOG_LEVEL',
  default: 'info',
  parse: (raw) => (isLogLevel(raw) ? raw : undefined),
  expected: 'debug, info, warn, or error',
};

export interface JobConfig {
  logLevel: LogLevel;
  tenant: string;
  adminUrl?: string;
  databaseUrl?: string;
  /** Where each password is in the secret source; every name has a default, so every command has them all. */
  secretNames: SecretNames;
}

export type ConfigResult = { ok: true; config: JobConfig } | { ok: false; errors: string[] };

/**
 * The job's two connection URLs: the admin's, and the routine commands' base with no login. Each command reads the one
 * it names (`JobCommand.uses`), and each Lambda function runs only the commands that use its URL (ADR 0098).
 */
export type UrlKey = 'adminUrl' | 'databaseUrl';

const URLS: Record<UrlKey, Setting<string>> = { adminUrl: ADMIN_DATABASE_URL, databaseUrl: DATABASE_URL };

/** The URL `readConfig` read for the command; a missing one is a programming error, since it reads the one used. */
export function requiredUrl(config: JobConfig, key: UrlKey): string {
  const url = config[key];
  if (url === undefined) {throw new Error(`${URLS[key].name} was not read for this command`);}
  return url;
}

// Every missing or invalid value is reported at once, so one run fixes them all
export function readConfig(key: UrlKey, env: Env): ConfigResult {
  const errors: string[] = [];
  function take<T>(setting: Setting<T>): T | undefined {
    const result = readSetting(env, setting);
    if ('value' in result) {return result.value;}
    errors.push(result.error);
    return undefined;
  }
  const logLevel = take(LOG_LEVEL);
  const tenant = take(TENANT);
  const url = take(URLS[key]);
  const admin = take(ADMIN_PASSWORD_SECRET);
  const logins: Record<string, string> = {};
  for (const [base, setting] of Object.entries(LOGIN_PASSWORD_SECRETS)) {
    const name = take(setting);
    if (name !== undefined) {logins[base] = name;}
  }
  if (errors.length > 0 || logLevel === undefined || tenant === undefined || url === undefined || admin === undefined) {
    return { ok: false, errors };
  }
  return { ok: true, config: { logLevel, tenant, [key]: url, secretNames: { admin, logins } } };
}
