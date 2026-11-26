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

export const MIGRATOR_DATABASE_URL: Setting<string> = {
  name: 'MIGRATOR_DATABASE_URL',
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

export type Command = 'bootstrap' | 'migrate' | 'install' | 'seed' | 'reset' | 'recreate';

export const COMMANDS: readonly Command[] = ['bootstrap', 'migrate', 'install', 'seed', 'reset', 'recreate'];

export interface JobConfig {
  logLevel: LogLevel;
  tenant: string;
  adminUrl?: string;
  migratorUrl?: string;
  /** Where each password is in the secret source; every name has a default, so every command has them all. */
  secretNames: SecretNames;
}

export type ConfigResult = { ok: true; config: JobConfig } | { ok: false; errors: string[] };

type UrlKey = 'adminUrl' | 'migratorUrl';

const URLS: Record<UrlKey, Setting<string>> = { adminUrl: ADMIN_DATABASE_URL, migratorUrl: MIGRATOR_DATABASE_URL };

// Each command reads only the URL it uses (contracts/cli.md); the sample data's writer login and recreate's drop are
// found from the admin URL, as install finds the migrator's
const USES: Record<Command, UrlKey> = {
  bootstrap: 'adminUrl',
  migrate: 'migratorUrl',
  install: 'adminUrl',
  seed: 'adminUrl',
  reset: 'adminUrl',
  recreate: 'adminUrl',
};

// Every missing or invalid value is reported at once, so one run fixes them all
export function readConfig(command: Command, env: Env): ConfigResult {
  const errors: string[] = [];
  function take<T>(setting: Setting<T>): T | undefined {
    const result = readSetting(env, setting);
    if ('value' in result) return result.value;
    errors.push(result.error);
    return undefined;
  }
  const logLevel = take(LOG_LEVEL);
  const tenant = take(TENANT);
  const key = USES[command];
  const url = take(URLS[key]);
  const admin = take(ADMIN_PASSWORD_SECRET);
  const logins: Record<string, string> = {};
  for (const [base, setting] of Object.entries(LOGIN_PASSWORD_SECRETS)) {
    const name = take(setting);
    if (name !== undefined) logins[base] = name;
  }
  if (errors.length > 0 || logLevel === undefined || tenant === undefined || url === undefined || admin === undefined) {
    return { ok: false, errors };
  }
  return { ok: true, config: { logLevel, tenant, [key]: url, secretNames: { admin, logins } } };
}
