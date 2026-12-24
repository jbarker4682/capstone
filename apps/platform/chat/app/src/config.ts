import { CONTEXT_SECRET_SETTING } from 'platform-shared-iam-data';
import { isLogLevel, type LogLevel } from 'platform-shared-logging';
import { DEFAULT_PROMPT_MAX_LENGTH } from 'runtime-agnostic-chat-contracts';
import { integer, nonEmpty, readSetting, urlWith, type Env, type Setting, type SettingResult } from 'runtime-agnostic-shared-config';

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

// Spec 011 research R11; passwords come only from the secret source (ADR 0089), so a URL holding one is refused
export const DATABASE_URL: Setting<string> = {
  name: 'DATABASE_URL',
  parse: (raw) => {
    const url = urlWith(raw, ['postgres:', 'postgresql:']);
    return url !== undefined && new URL(url).password === '' ? url : undefined;
  },
  expected: 'a postgres: or postgresql: URL without a password',
  hideValue: true,
};

// A secret-name setting names a secret in the secret source, never holds one (ADR 0089); only the names are checked at
// start. The defaults are the names the local Bitwarden project holds
const secretName = (name: string, defaultName: string): Setting<string> => ({ name, default: defaultName, parse: nonEmpty, expected: 'a secret name' });

// Each login's password, and the internal context secret
export const CHAT_APP_PASSWORD_SECRET = secretName('CHAT_APP_PASSWORD_SECRET', 'LOCAL_CHAT_WRITER_PASSWORD');
export const FIN_READER_PASSWORD_SECRET = secretName('FIN_READER_PASSWORD_SECRET', 'LOCAL_FIN_READER_PASSWORD');
// The chat and fin orchestrator's login, which runs a Form submit's unit of work (ADR 0070, #222 T041): the service
// writes expenses only through it, so it holds no fin writer login of its own
export const CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET = secretName('CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET', 'LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD');
export const INTERNAL_CONTEXT_CURRENT_SECRET = secretName(CONTEXT_SECRET_SETTING, 'INTERNAL_CONTEXT_SECRET_CURRENT');

export const DATA_MCP_URL: Setting<string> = {
  name: 'DATA_MCP_URL',
  parse: (raw) => urlWith(raw, ['http:', 'https:']),
  expected: 'an http: or https: URL',
};

/**
 * How requests to platform-data-mcp-app are authorized besides the signed internal context: `aws_iam` signs them with
 * SigV4 for its `AWS_IAM` Lambda Function URL (Phase 7 plan P5 step 6); `none` locally and in the e2e runs.
 */
export type DataMcpAuth = 'none' | 'aws_iam';
export const DATA_MCP_AUTHS: readonly DataMcpAuth[] = ['none', 'aws_iam'];

export const DATA_MCP_AUTH: Setting<DataMcpAuth> = {
  name: 'DATA_MCP_AUTH',
  default: 'none',
  parse: (raw) => DATA_MCP_AUTHS.find((auth) => auth === raw),
  expected: DATA_MCP_AUTHS.join(' or '),
};

export const AGENT_MAX_STEPS: Setting<number> = {
  name: 'AGENT_MAX_STEPS',
  default: 6,
  parse: (raw) => integer(raw, 1, 20),
  expected: 'an integer from 1 to 20',
};

export const MODEL_TIMEOUT_MS: Setting<number> = {
  name: 'MODEL_TIMEOUT_MS',
  default: 120_000,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

export const PROMPT_MAX_LENGTH: Setting<number> = {
  name: 'PROMPT_MAX_LENGTH',
  default: DEFAULT_PROMPT_MAX_LENGTH,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

export const TABLE_ROW_LIMIT: Setting<number> = {
  name: 'TABLE_ROW_LIMIT',
  default: 200,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

// Each limited route's bucket (spec 012 FR-038): the defaults are the "60 a minute with bursts of 10" POST /traces has
// had since spec 013 (contracts/aws-infra-and-cli.md 4.3). Per minute, so a slow rate is still a whole number
export const RATE_LIMIT_BURST: Setting<number> = {
  name: 'RATE_LIMIT_BURST',
  default: 10,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

export const RATE_LIMIT_PER_MINUTE: Setting<number> = {
  name: 'RATE_LIMIT_PER_MINUTE',
  default: 60,
  parse: (raw) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
};

// The daily model-call cap per signed-in user (#164, ADR 0093). A live setting, read on each turn through the parameter
// source (Parameter Store on AWS, ADR 0094), so it is not in readConfig: a new value takes effect without a deploy
export const MODEL_CALLS_PER_DAY = {
  name: 'MODEL_CALLS_PER_DAY',
  default: 200,
  parse: (raw: string) => integer(raw, 1, Number.MAX_SAFE_INTEGER),
  expected: 'a positive integer',
} satisfies Setting<number> & { default: number };

// The runtime's own list of ISO 4217 codes, which the browser's Intl.NumberFormat also accepts
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

export const CURRENCY: Setting<string> = {
  name: 'CURRENCY',
  default: 'USD',
  parse: (raw) => (CURRENCIES.has(raw) ? raw : undefined),
  expected: 'an ISO 4217 currency code, e.g. USD',
};

function timeZoneOf(raw: string): string | undefined {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: raw });
    return raw;
  } catch {
    return undefined;
  }
}

// What "today" means for the "not after today" rule on an expense date; the default is spec 011's choice (its tasks.md,
// the expense commands), since fin-data's CommandOptions has none
export const TIME_ZONE: Setting<string> = {
  name: 'TIME_ZONE',
  default: 'America/New_York',
  parse: timeZoneOf,
  expected: 'an IANA time zone name, e.g. America/New_York',
};

export interface AppConfig {
  port: number;
  shutdownTimeoutMs: number;
  logLevel: LogLevel;
  databaseUrl: string;
  /** The names of the secrets, read from the secret source on first use. */
  chatAppPasswordSecret: string;
  finReaderPasswordSecret: string;
  chatFinOrchestratorPasswordSecret: string;
  contextSecret: string;
  dataMcpUrl: string;
  dataMcpAuth: DataMcpAuth;
  /** Also the turn's deadline, so it stays a setting of its own. */
  modelTimeoutMs: number;
  agentMaxSteps: number;
  promptMaxLength: number;
  tableRowLimit: number;
  rateLimitBurst: number;
  rateLimitPerMinute: number;
  currency: string;
  timeZone: string;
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
    chatAppPasswordSecret: readSetting(env, CHAT_APP_PASSWORD_SECRET),
    finReaderPasswordSecret: readSetting(env, FIN_READER_PASSWORD_SECRET),
    chatFinOrchestratorPasswordSecret: readSetting(env, CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET),
    contextSecret: readSetting(env, INTERNAL_CONTEXT_CURRENT_SECRET),
    dataMcpUrl: readSetting(env, DATA_MCP_URL),
    dataMcpAuth: readSetting(env, DATA_MCP_AUTH),
    modelTimeoutMs: readSetting(env, MODEL_TIMEOUT_MS),
    agentMaxSteps: readSetting(env, AGENT_MAX_STEPS),
    promptMaxLength: readSetting(env, PROMPT_MAX_LENGTH),
    tableRowLimit: readSetting(env, TABLE_ROW_LIMIT),
    rateLimitBurst: readSetting(env, RATE_LIMIT_BURST),
    rateLimitPerMinute: readSetting(env, RATE_LIMIT_PER_MINUTE),
    currency: readSetting(env, CURRENCY),
    timeZone: readSetting(env, TIME_ZONE),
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
      chatAppPasswordSecret: valueOf(read.chatAppPasswordSecret),
      finReaderPasswordSecret: valueOf(read.finReaderPasswordSecret),
      chatFinOrchestratorPasswordSecret: valueOf(read.chatFinOrchestratorPasswordSecret),
      contextSecret: valueOf(read.contextSecret),
      dataMcpUrl: valueOf(read.dataMcpUrl),
      dataMcpAuth: valueOf(read.dataMcpAuth),
      modelTimeoutMs: valueOf(read.modelTimeoutMs),
      agentMaxSteps: valueOf(read.agentMaxSteps),
      promptMaxLength: valueOf(read.promptMaxLength),
      tableRowLimit: valueOf(read.tableRowLimit),
      rateLimitBurst: valueOf(read.rateLimitBurst),
      rateLimitPerMinute: valueOf(read.rateLimitPerMinute),
      currency: valueOf(read.currency),
      timeZone: valueOf(read.timeZone),
    },
  };
}
