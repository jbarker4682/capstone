import { resolve } from 'node:path';
import { isLogLevel, type LogLevel } from 'platform-shared-logging';
import { isTenantName, TENANT_NAME_RULE } from 'platform-shared-postgres';

export type Env = Record<string, string | undefined>;

export interface Setting<T> {
  name: string;
  /** Used when the variable is unset; a setting without one is required. */
  default?: T;
  /** The value, or undefined when the raw text is invalid. */
  parse: (raw: string) => T | undefined;
  /** What a valid value looks like, for the error message. */
  expected: string;
  /** The raw value never appears in a message (a URL may carry a password by mistake). */
  hideValue?: boolean;
}

export type SettingResult<T> = { value: T } | { error: string };

export function readSetting<T>(env: Env, setting: Setting<T>): SettingResult<T> {
  const raw = env[setting.name];
  if (raw === undefined) {
    return setting.default === undefined
      ? { error: `${setting.name} is required (${setting.expected})` }
      : { value: setting.default };
  }
  const value = setting.parse(raw);
  if (value !== undefined) return { value };
  const shown = setting.hideValue === true ? '' : `, got "${raw}"`;
  return { error: `${setting.name} must be ${setting.expected}${shown}` };
}

// Connection URLs never hold a password: each login's password comes from its file in SECRETS_DIR (ADR 0043, FR-059)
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

/** Relative paths are taken from the working directory, so a local target can pass `.local/secrets`. */
export const SECRETS_DIR: Setting<string> = {
  name: 'SECRETS_DIR',
  parse: (raw) => (raw === '' ? undefined : resolve(raw)),
  expected: 'the folder holding the admin and login password files',
};

export const LOG_LEVEL: Setting<LogLevel> = {
  name: 'LOG_LEVEL',
  default: 'info',
  parse: (raw) => (isLogLevel(raw) ? raw : undefined),
  expected: 'debug, info, warn, or error',
};

export type Command = 'secrets-init' | 'bootstrap' | 'migrate' | 'install' | 'seed' | 'reset' | 'recreate';

export interface JobConfig {
  logLevel: LogLevel;
  secretsDir: string;
  /** Not read by `secrets-init`, which takes the tenant as an argument. */
  tenant?: string;
  adminUrl?: string;
  migratorUrl?: string;
}

export type ConfigResult = { ok: true; config: JobConfig } | { ok: false; errors: string[] };

type Key = Exclude<keyof JobConfig, 'logLevel'>;

const SETTINGS: Record<Key, Setting<string>> = {
  secretsDir: SECRETS_DIR,
  tenant: TENANT,
  adminUrl: ADMIN_DATABASE_URL,
  migratorUrl: MIGRATOR_DATABASE_URL,
};

// Each command reads only the settings it uses (contracts/cli.md)
const USES: Record<Command, readonly Key[]> = {
  'secrets-init': ['secretsDir'],
  bootstrap: ['adminUrl', 'tenant', 'secretsDir'],
  migrate: ['migratorUrl', 'secretsDir', 'tenant'],
  install: ['adminUrl', 'tenant', 'secretsDir'],
  // The sample data's writer login is found from the admin URL, as install finds the migrator's
  seed: ['adminUrl', 'tenant', 'secretsDir'],
  reset: ['adminUrl', 'tenant', 'secretsDir'],
  // Drops as the admin, then installs as install does
  recreate: ['adminUrl', 'tenant', 'secretsDir'],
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
  const values: Partial<Record<Key, string>> = {};
  for (const key of USES[command]) {
    const value = take(SETTINGS[key]);
    if (value !== undefined) values[key] = value;
  }
  // Every command uses SECRETS_DIR and LOG_LEVEL has a default, so a missing one has already been reported
  const { secretsDir } = values;
  if (errors.length > 0 || logLevel === undefined || secretsDir === undefined) return { ok: false, errors };
  return { ok: true, config: { ...values, logLevel, secretsDir } };
}
