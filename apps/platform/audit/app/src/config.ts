import { resolve } from 'node:path';
import { isLogLevel, type LogLevel } from 'platform-shared-logging';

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

// The URL never holds a password: the audit login's password comes from its file (ADR 0043, FR-059)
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

export const AUDIT_DATABASE_URL: Setting<string> = {
  name: 'AUDIT_DATABASE_URL',
  parse: databaseUrl,
  expected: 'a postgres:// URL with a host and a database, and no password',
  hideValue: true,
};

/** Relative paths are taken from the working directory. */
export const AUDIT_DATABASE_PASSWORD_FILE: Setting<string> = {
  name: 'AUDIT_DATABASE_PASSWORD_FILE',
  parse: (raw) => (raw === '' ? undefined : resolve(raw)),
  expected: "the path of the audit login's password file",
};

export const LOG_LEVEL: Setting<LogLevel> = {
  name: 'LOG_LEVEL',
  default: 'info',
  parse: (raw) => (isLogLevel(raw) ? raw : undefined),
  expected: 'debug, info, warn, or error',
};

export interface ExportConfig {
  databaseUrl: string;
  passwordFile: string;
  logLevel: LogLevel;
}

export type ConfigResult = { ok: true; config: ExportConfig } | { ok: false; errors: string[] };

const errorOf = (result: SettingResult<unknown>): string[] => ('error' in result ? [result.error] : []);

// Every missing or invalid value is reported at once, so one run fixes them all
export function readConfig(env: Env): ConfigResult {
  const databaseUrl = readSetting(env, AUDIT_DATABASE_URL);
  const passwordFile = readSetting(env, AUDIT_DATABASE_PASSWORD_FILE);
  const logLevel = readSetting(env, LOG_LEVEL);
  if ('error' in databaseUrl || 'error' in passwordFile || 'error' in logLevel) {
    return { ok: false, errors: [databaseUrl, passwordFile, logLevel].flatMap(errorOf) };
  }
  return { ok: true, config: { databaseUrl: databaseUrl.value, passwordFile: passwordFile.value, logLevel: logLevel.value } };
}
