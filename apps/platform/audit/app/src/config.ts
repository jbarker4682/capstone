import { isLogLevel, type LogLevel } from 'platform-shared-logging';
import { nonEmpty, readSetting, type Env, type Setting, type SettingResult } from 'runtime-agnostic-shared-config';

// The URL never holds a password: the audit login's password comes from the secret source (ADR 0089, FR-059)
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

/** Names the audit login's password in the secret source, never holds it; the default is the local Bitwarden name. */
export const AUDIT_DATABASE_PASSWORD_SECRET: Setting<string> = {
  name: 'AUDIT_DATABASE_PASSWORD_SECRET',
  default: 'LOCAL_AUDIT_READER_PASSWORD',
  parse: nonEmpty,
  expected: 'a secret name',
};

export const LOG_LEVEL: Setting<LogLevel> = {
  name: 'LOG_LEVEL',
  default: 'info',
  parse: (raw) => (isLogLevel(raw) ? raw : undefined),
  expected: 'debug, info, warn, or error',
};

export interface ExportConfig {
  databaseUrl: string;
  passwordSecret: string;
  logLevel: LogLevel;
}

export type ConfigResult = { ok: true; config: ExportConfig } | { ok: false; errors: string[] };

const errorOf = (result: SettingResult<unknown>): string[] => ('error' in result ? [result.error] : []);

// Every missing or invalid value is reported at once, so one run fixes them all
export function readConfig(env: Env): ConfigResult {
  const databaseUrl = readSetting(env, AUDIT_DATABASE_URL);
  const passwordSecret = readSetting(env, AUDIT_DATABASE_PASSWORD_SECRET);
  const logLevel = readSetting(env, LOG_LEVEL);
  if ('error' in databaseUrl || 'error' in passwordSecret || 'error' in logLevel) {
    return { ok: false, errors: [databaseUrl, passwordSecret, logLevel].flatMap(errorOf) };
  }
  return { ok: true, config: { databaseUrl: databaseUrl.value, passwordSecret: passwordSecret.value, logLevel: logLevel.value } };
}
