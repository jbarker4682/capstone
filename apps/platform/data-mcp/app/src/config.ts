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
  /** The error message never repeats the value (e.g. a URL with a password). */
  secret?: true;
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
  return { error: setting.secret ? `${setting.name} must be ${setting.expected}` : `${setting.name} must be ${setting.expected}, got "${raw}"` };
}

function integer(raw: string, min: number, max: number): number | undefined {
  if (!/^\d+$/.test(raw)) return undefined;
  const value = Number(raw);
  return value >= min && value <= max ? value : undefined;
}

// Spec 009 data model "Platform app configuration"
export const PORT: Setting<number> = {
  name: 'PORT',
  default: 3000,
  parse: (raw) => integer(raw, 1, 65_535),
  expected: 'an integer from 1 to 65535',
};

export const SHUTDOWN_TIMEOUT_MS: Setting<number> = {
  name: 'SHUTDOWN_TIMEOUT_MS',
  default: 10_000,
  parse: (raw) => integer(raw, 0, Number.MAX_SAFE_INTEGER),
  expected: 'a non-negative integer',
};

export const LOG_LEVEL: Setting<LogLevel> = {
  name: 'LOG_LEVEL',
  default: 'info',
  parse: (raw) => (isLogLevel(raw) ? raw : undefined),
  expected: 'debug, info, warn, or error',
};

function urlWith(raw: string, protocols: string[]): string | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  return protocols.includes(url.protocol) && url.hostname !== '' ? raw : undefined;
}

const nonEmpty = (raw: string): string | undefined => (raw.trim() === '' ? undefined : raw);

// Passwords come only from files (ADR 0043), so a URL holding one is refused; the same rule as platform-chat-app's
export const DATABASE_URL: Setting<string> = {
  name: 'DATABASE_URL',
  parse: (raw) => {
    const url = urlWith(raw, ['postgres:', 'postgresql:']);
    return url !== undefined && new URL(url).password === '' ? url : undefined;
  },
  expected: 'a postgres: or postgresql: URL without a password',
  secret: true,
};

const filePath = (name: string): Setting<string> => ({ name, parse: nonEmpty, expected: 'a file path' });

// The read-only login's password and the internal context secret, as files; only the paths are checked at start
export const FIN_READER_PASSWORD_FILE = filePath('FIN_READER_PASSWORD_FILE');
export const INTERNAL_CONTEXT_SECRET_FILE = filePath('INTERNAL_CONTEXT_SECRET_FILE');
/** The secret before the last rotation, also accepted while both services move to the new one; unset locally. */
export const INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE = filePath('INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE');

/** A setting that may be left unset: its value is then undefined, and a set value is checked as `readSetting` does. */
export function readOptionalSetting<T>(env: Env, setting: Setting<T>): SettingResult<T | undefined> {
  return env[setting.name] === undefined ? { value: undefined } : readSetting(env, setting);
}

/** The most rows one query_dataset call returns; a larger page asked for is cut to this (spec 012 FR-019). */
export const TABLE_ROW_LIMIT: Setting<number> = {
  name: 'TABLE_ROW_LIMIT',
  default: 200,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

export interface AppConfig {
  port: number;
  shutdownTimeoutMs: number;
  logLevel: LogLevel;
  databaseUrl: string;
  finReaderPasswordFile: string;
  internalContextSecretFile: string;
  internalContextPreviousSecretFile: string | undefined;
  tableRowLimit: number;
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; errors: string[] };

const errorOf = (result: SettingResult<unknown>): string[] => ('error' in result ? [result.error] : []);

// readConfig returns every error before it reads a value, so this throws only on a programming error
function valueOf<T>(result: SettingResult<T>): T {
  if ('error' in result) throw new Error(result.error);
  return result.value;
}

// Every missing or invalid value is reported at once, so one restart fixes them all (FR-012a)
export function readConfig(env: Env): ConfigResult {
  const read = {
    port: readSetting(env, PORT),
    shutdownTimeoutMs: readSetting(env, SHUTDOWN_TIMEOUT_MS),
    logLevel: readSetting(env, LOG_LEVEL),
    databaseUrl: readSetting(env, DATABASE_URL),
    finReaderPasswordFile: readSetting(env, FIN_READER_PASSWORD_FILE),
    internalContextSecretFile: readSetting(env, INTERNAL_CONTEXT_SECRET_FILE),
    internalContextPreviousSecretFile: readOptionalSetting(env, INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE),
    tableRowLimit: readSetting(env, TABLE_ROW_LIMIT),
  };
  const errors = Object.values(read).flatMap(errorOf);
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    config: {
      port: valueOf(read.port),
      shutdownTimeoutMs: valueOf(read.shutdownTimeoutMs),
      logLevel: valueOf(read.logLevel),
      databaseUrl: valueOf(read.databaseUrl),
      finReaderPasswordFile: valueOf(read.finReaderPasswordFile),
      internalContextSecretFile: valueOf(read.internalContextSecretFile),
      internalContextPreviousSecretFile: valueOf(read.internalContextPreviousSecretFile),
      tableRowLimit: valueOf(read.tableRowLimit),
    },
  };
}
