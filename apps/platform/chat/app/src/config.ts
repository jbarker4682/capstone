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

// Spec 011 research R11
export const DATABASE_URL: Setting<string> = {
  name: 'DATABASE_URL',
  parse: (raw) => urlWith(raw, ['postgres:', 'postgresql:']),
  expected: 'a postgres: or postgresql: URL',
  secret: true,
};

export const OLLAMA_HOST: Setting<string> = {
  name: 'OLLAMA_HOST',
  parse: (raw) => urlWith(raw, ['http:', 'https:']),
  expected: 'an http: or https: URL',
};

export const OLLAMA_MODEL: Setting<string> = {
  name: 'OLLAMA_MODEL',
  default: 'qwen3.6:27b',
  parse: nonEmpty,
  expected: 'a model name',
};

export const MODEL_TIMEOUT_MS: Setting<number> = {
  name: 'MODEL_TIMEOUT_MS',
  default: 120_000,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

export const PROMPT_MAX_LENGTH: Setting<number> = {
  name: 'PROMPT_MAX_LENGTH',
  default: 2000,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

export const TABLE_ROW_LIMIT: Setting<number> = {
  name: 'TABLE_ROW_LIMIT',
  default: 200,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

export const OWNER_ID: Setting<string> = {
  name: 'OWNER_ID',
  default: 'local',
  parse: nonEmpty,
  expected: 'a non-empty owner id',
};

// The runtime's own list of ISO 4217 codes, which the browser's Intl.NumberFormat also accepts
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

export const CURRENCY: Setting<string> = {
  name: 'CURRENCY',
  default: 'USD',
  parse: (raw) => (CURRENCIES.has(raw) ? raw : undefined),
  expected: 'an ISO 4217 currency code, e.g. USD',
};

export interface AppConfig {
  port: number;
  shutdownTimeoutMs: number;
  logLevel: LogLevel;
  databaseUrl: string;
  ollamaHost: string;
  ollamaModel: string;
  modelTimeoutMs: number;
  promptMaxLength: number;
  tableRowLimit: number;
  ownerId: string;
  currency: string;
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; errors: string[] };

const errorOf = (result: SettingResult<unknown>): string[] => ('error' in result ? [result.error] : []);

// Every missing or invalid value is reported at once, so one restart fixes them all (FR-012a)
export function readConfig(env: Env): ConfigResult {
  const port = readSetting(env, PORT);
  const shutdownTimeoutMs = readSetting(env, SHUTDOWN_TIMEOUT_MS);
  const logLevel = readSetting(env, LOG_LEVEL);
  const databaseUrl = readSetting(env, DATABASE_URL);
  const ollamaHost = readSetting(env, OLLAMA_HOST);
  const ollamaModel = readSetting(env, OLLAMA_MODEL);
  const modelTimeoutMs = readSetting(env, MODEL_TIMEOUT_MS);
  const promptMaxLength = readSetting(env, PROMPT_MAX_LENGTH);
  const tableRowLimit = readSetting(env, TABLE_ROW_LIMIT);
  const ownerId = readSetting(env, OWNER_ID);
  const currency = readSetting(env, CURRENCY);
  if (
    'error' in port ||
    'error' in shutdownTimeoutMs ||
    'error' in logLevel ||
    'error' in databaseUrl ||
    'error' in ollamaHost ||
    'error' in ollamaModel ||
    'error' in modelTimeoutMs ||
    'error' in promptMaxLength ||
    'error' in tableRowLimit ||
    'error' in ownerId ||
    'error' in currency
  ) {
    const results = [port, shutdownTimeoutMs, logLevel, databaseUrl, ollamaHost, ollamaModel, modelTimeoutMs];
    return { ok: false, errors: [...results, promptMaxLength, tableRowLimit, ownerId, currency].flatMap(errorOf) };
  }
  return {
    ok: true,
    config: {
      port: port.value,
      shutdownTimeoutMs: shutdownTimeoutMs.value,
      logLevel: logLevel.value,
      databaseUrl: databaseUrl.value,
      ollamaHost: ollamaHost.value,
      ollamaModel: ollamaModel.value,
      modelTimeoutMs: modelTimeoutMs.value,
      promptMaxLength: promptMaxLength.value,
      tableRowLimit: tableRowLimit.value,
      ownerId: ownerId.value,
      currency: currency.value,
    },
  };
}
