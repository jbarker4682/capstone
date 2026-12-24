import { CONTEXT_SECRET_SETTING } from 'platform-shared-iam-data';
import { isLogLevel, type LogLevel } from 'platform-shared-logging';
import {
  integer,
  nonEmpty,
  readOptionalSetting,
  readSetting,
  urlWith,
  type Env,
  type Setting,
  type SettingResult,
} from 'runtime-agnostic-shared-config';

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

// Passwords come only from the secret source (ADR 0089), so a URL holding one is refused; the same rule as
// platform-chat-app's
export const DATABASE_URL: Setting<string> = {
  name: 'DATABASE_URL',
  parse: (raw) => {
    const url = urlWith(raw, ['postgres:', 'postgresql:']);
    return url !== undefined && new URL(url).password === '' ? url : undefined;
  },
  expected: 'a postgres: or postgresql: URL without a password',
  hideValue: true,
};

// A secret-name setting names a secret in the secret source, never holds one (ADR 0089). The defaults are the names
// the local Bitwarden project holds
const secretName = (name: string, defaultName?: string): Setting<string> => ({
  name,
  ...(defaultName !== undefined && { default: defaultName }),
  parse: nonEmpty,
  expected: 'a secret name',
});

export const FIN_READER_PASSWORD_SECRET = secretName('FIN_READER_PASSWORD_SECRET', 'LOCAL_FIN_READER_PASSWORD');
export const INTERNAL_CONTEXT_CURRENT_SECRET = secretName(CONTEXT_SECRET_SETTING, 'INTERNAL_CONTEXT_SECRET_CURRENT');
/** The key before the last rotation, also accepted while both services move to the new one; unset locally. */
export const INTERNAL_CONTEXT_PREVIOUS_SECRET = secretName('INTERNAL_CONTEXT_PREVIOUS_SECRET');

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
  /** The names of the secrets, read from the secret source on first use. */
  finReaderPasswordSecret: string;
  contextSecret: string;
  contextPreviousSecret: string | undefined;
  tableRowLimit: number;
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; errors: string[] };

const errorOf = (result: SettingResult<unknown>): string[] => ('error' in result ? [result.error] : []);

// readConfig returns every error before it reads a value, so this throws only on a programming error
function valueOf<T>(result: SettingResult<T>): T {
  if ('error' in result) {throw new Error(result.error);}
  return result.value;
}

// Every missing or invalid value is reported at once, so one restart fixes them all (FR-012a)
export function readConfig(env: Env): ConfigResult {
  const read = {
    port: readSetting(env, PORT),
    shutdownTimeoutMs: readSetting(env, SHUTDOWN_TIMEOUT_MS),
    logLevel: readSetting(env, LOG_LEVEL),
    databaseUrl: readSetting(env, DATABASE_URL),
    finReaderPasswordSecret: readSetting(env, FIN_READER_PASSWORD_SECRET),
    contextSecret: readSetting(env, INTERNAL_CONTEXT_CURRENT_SECRET),
    contextPreviousSecret: readOptionalSetting(env, INTERNAL_CONTEXT_PREVIOUS_SECRET),
    tableRowLimit: readSetting(env, TABLE_ROW_LIMIT),
  };
  const errors = Object.values(read).flatMap(errorOf);
  if (errors.length > 0) {return { ok: false, errors };}
  return {
    ok: true,
    config: {
      port: valueOf(read.port),
      shutdownTimeoutMs: valueOf(read.shutdownTimeoutMs),
      logLevel: valueOf(read.logLevel),
      databaseUrl: valueOf(read.databaseUrl),
      finReaderPasswordSecret: valueOf(read.finReaderPasswordSecret),
      contextSecret: valueOf(read.contextSecret),
      contextPreviousSecret: valueOf(read.contextPreviousSecret),
      tableRowLimit: valueOf(read.tableRowLimit),
    },
  };
}
