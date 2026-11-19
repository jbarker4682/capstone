import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { isLogLevel, type LogLevel } from 'platform-shared-logging';
import { DEFAULT_PROMPT_MAX_LENGTH } from 'runtime-agnostic-chat-contracts';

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

/** A setting that may be left unset: its value is then undefined, and a set value is checked as `readSetting` does. */
export function readOptionalSetting<T>(env: Env, setting: Setting<T>): SettingResult<T | undefined> {
  return env[setting.name] === undefined ? { value: undefined } : readSetting(env, setting);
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

// Spec 011 research R11; passwords come only from files (011-T026, ADR 0043), so a URL holding one is refused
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

// Each login's password, and the internal context secret, as files; only the paths are checked at start
export const CHAT_APP_PASSWORD_FILE = filePath('CHAT_APP_PASSWORD_FILE');
export const FIN_READER_PASSWORD_FILE = filePath('FIN_READER_PASSWORD_FILE');
// The chat and fin orchestrator's login, which runs a Form submit's unit of work (ADR 0070, #222 T041): the service
// writes expenses only through it, so it holds no fin writer login of its own
export const CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE = filePath('CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE');
export const INTERNAL_CONTEXT_SECRET_FILE = filePath('INTERNAL_CONTEXT_SECRET_FILE');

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

/** Which model adapter runs; `fake` is the ollama adapter pointed at a fake server, recorded as its own provider. */
export type ModelProvider = 'ollama' | 'fake' | 'bedrock';
export const MODEL_PROVIDERS: readonly ModelProvider[] = ['ollama', 'fake', 'bedrock'];

export const MODEL_PROVIDER: Setting<ModelProvider> = {
  name: 'MODEL_PROVIDER',
  default: 'ollama',
  parse: (raw) => MODEL_PROVIDERS.find((provider) => provider === raw),
  expected: MODEL_PROVIDERS.join(' or '),
};

// Required only when MODEL_PROVIDER is bedrock (readConfig)
export const BEDROCK_MODEL_ID: Setting<string> = {
  name: 'BEDROCK_MODEL_ID',
  parse: nonEmpty,
  expected: 'a model id',
};

export const AGENT_MAX_STEPS: Setting<number> = {
  name: 'AGENT_MAX_STEPS',
  default: 6,
  parse: (raw) => integer(raw, 1, 20),
  expected: 'an integer from 1 to 20',
};

// Required only when MODEL_PROVIDER is ollama or fake (readConfig)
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

// The rule withDataContext applies to a user id, so the owner can be an owner_user_id as it is (011-T028)
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const OWNER_ID: Setting<string> = {
  name: 'OWNER_ID',
  default: LOCAL_USER_ID,
  parse: (raw) => (USER_ID.test(raw) ? raw : undefined),
  expected: 'a lowercase uuid',
};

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

interface ModelSettingsBase {
  timeoutMs: number;
}

export interface OllamaModelSettings extends ModelSettingsBase {
  provider: 'ollama' | 'fake';
  host: string;
  name: string;
}

export interface BedrockModelSettings extends ModelSettingsBase {
  provider: 'bedrock';
  modelId: string;
}

/** The chosen provider with only the settings it uses, so no reader checks for a field another provider needs. */
export type ModelSettings = OllamaModelSettings | BedrockModelSettings;

export interface AppConfig {
  port: number;
  shutdownTimeoutMs: number;
  logLevel: LogLevel;
  databaseUrl: string;
  chatAppPasswordFile: string;
  finReaderPasswordFile: string;
  chatFinOrchestratorPasswordFile: string;
  internalContextSecretFile: string;
  dataMcpUrl: string;
  dataMcpAuth: DataMcpAuth;
  model: ModelSettings;
  /** Also the turn's deadline, so it stays a setting of its own. */
  modelTimeoutMs: number;
  agentMaxSteps: number;
  promptMaxLength: number;
  tableRowLimit: number;
  rateLimitBurst: number;
  rateLimitPerMinute: number;
  ownerId: string;
  currency: string;
  timeZone: string;
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; errors: string[] };

const errorOf = (result: SettingResult<unknown>): string[] => ('error' in result ? [result.error] : []);

// readConfig returns every error before it reads a value, so this throws only on a programming error
function valueOf<T>(result: SettingResult<T>): T {
  if ('error' in result) throw new Error(result.error);
  return result.value;
}

interface ModelReads {
  modelProvider: SettingResult<ModelProvider>;
  ollamaHost: SettingResult<string | undefined>;
  ollamaModel: SettingResult<string>;
  bedrockModelId: SettingResult<string | undefined>;
  modelTimeoutMs: SettingResult<number>;
}

const requiredFor = (setting: Setting<string>, provider: ModelProvider): string =>
  `${setting.name} is required when ${MODEL_PROVIDER.name} is ${provider} (${setting.expected})`;

// Each provider requires only its own settings (spec 012 T030). Undefined when a setting it needs is invalid, since that
// setting reports its own error; a missing one is checked first, so it is reported alongside any invalid one
function modelOf({ modelProvider, ollamaHost, ollamaModel, bedrockModelId, modelTimeoutMs }: ModelReads): SettingResult<ModelSettings> | undefined {
  if ('error' in modelProvider) return undefined;
  const provider = modelProvider.value;
  if (provider === 'bedrock') {
    if ('error' in bedrockModelId) return undefined;
    if (bedrockModelId.value === undefined) return { error: requiredFor(BEDROCK_MODEL_ID, provider) };
    if ('error' in modelTimeoutMs) return undefined;
    return { value: { provider, modelId: bedrockModelId.value, timeoutMs: modelTimeoutMs.value } };
  }
  if ('error' in ollamaHost) return undefined;
  if (ollamaHost.value === undefined) return { error: requiredFor(OLLAMA_HOST, provider) };
  if ('error' in ollamaModel || 'error' in modelTimeoutMs) return undefined;
  return { value: { provider, host: ollamaHost.value, name: ollamaModel.value, timeoutMs: modelTimeoutMs.value } };
}

// Every missing or invalid value is reported at once, so one restart fixes them all (FR-012a)
export function readConfig(env: Env): ConfigResult {
  const read = {
    port: readSetting(env, PORT),
    shutdownTimeoutMs: readSetting(env, SHUTDOWN_TIMEOUT_MS),
    logLevel: readSetting(env, LOG_LEVEL),
    databaseUrl: readSetting(env, DATABASE_URL),
    chatAppPasswordFile: readSetting(env, CHAT_APP_PASSWORD_FILE),
    finReaderPasswordFile: readSetting(env, FIN_READER_PASSWORD_FILE),
    chatFinOrchestratorPasswordFile: readSetting(env, CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE),
    internalContextSecretFile: readSetting(env, INTERNAL_CONTEXT_SECRET_FILE),
    dataMcpUrl: readSetting(env, DATA_MCP_URL),
    dataMcpAuth: readSetting(env, DATA_MCP_AUTH),
    modelProvider: readSetting(env, MODEL_PROVIDER),
    ollamaHost: readOptionalSetting(env, OLLAMA_HOST),
    ollamaModel: readSetting(env, OLLAMA_MODEL),
    bedrockModelId: readOptionalSetting(env, BEDROCK_MODEL_ID),
    modelTimeoutMs: readSetting(env, MODEL_TIMEOUT_MS),
    agentMaxSteps: readSetting(env, AGENT_MAX_STEPS),
    promptMaxLength: readSetting(env, PROMPT_MAX_LENGTH),
    tableRowLimit: readSetting(env, TABLE_ROW_LIMIT),
    rateLimitBurst: readSetting(env, RATE_LIMIT_BURST),
    rateLimitPerMinute: readSetting(env, RATE_LIMIT_PER_MINUTE),
    ownerId: readSetting(env, OWNER_ID),
    currency: readSetting(env, CURRENCY),
    timeZone: readSetting(env, TIME_ZONE),
  };
  const model = modelOf(read);
  const errors = [...Object.values(read).flatMap(errorOf), ...(model === undefined ? [] : errorOf(model))];
  // model is undefined only when a setting it needs has an error, which is in the list
  if (errors.length > 0 || model === undefined) return { ok: false, errors };
  return {
    ok: true,
    config: {
      port: valueOf(read.port),
      shutdownTimeoutMs: valueOf(read.shutdownTimeoutMs),
      logLevel: valueOf(read.logLevel),
      databaseUrl: valueOf(read.databaseUrl),
      chatAppPasswordFile: valueOf(read.chatAppPasswordFile),
      finReaderPasswordFile: valueOf(read.finReaderPasswordFile),
      chatFinOrchestratorPasswordFile: valueOf(read.chatFinOrchestratorPasswordFile),
      internalContextSecretFile: valueOf(read.internalContextSecretFile),
      dataMcpUrl: valueOf(read.dataMcpUrl),
      dataMcpAuth: valueOf(read.dataMcpAuth),
      model: valueOf(model),
      modelTimeoutMs: valueOf(read.modelTimeoutMs),
      agentMaxSteps: valueOf(read.agentMaxSteps),
      promptMaxLength: valueOf(read.promptMaxLength),
      tableRowLimit: valueOf(read.tableRowLimit),
      rateLimitBurst: valueOf(read.rateLimitBurst),
      rateLimitPerMinute: valueOf(read.rateLimitPerMinute),
      ownerId: valueOf(read.ownerId),
      currency: valueOf(read.currency),
      timeZone: valueOf(read.timeZone),
    },
  };
}
