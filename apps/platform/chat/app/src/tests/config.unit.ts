import {
  AGENT_MAX_STEPS,
  CURRENCY,
  DATA_MCP_AUTH,
  DATA_MCP_AUTHS,
  LOG_LEVEL,
  MODEL_PROVIDER,
  MODEL_PROVIDERS,
  MODEL_TIMEOUT_MS,
  OLLAMA_MODEL,
  OWNER_ID,
  PORT,
  PROMPT_MAX_LENGTH,
  RATE_LIMIT_BURST,
  RATE_LIMIT_PER_MINUTE,
  readConfig,
  readOptionalSetting,
  readSetting,
  SHUTDOWN_TIMEOUT_MS,
  TABLE_ROW_LIMIT,
  TIME_ZONE,
  type ModelProvider,
  type Setting,
} from '../config.ts';

// Every setting without a default that every provider needs, each with a valid value; the keys are those settings
const REQUIRED = {
  DATABASE_URL: 'postgres://app@db:5432/chat',
  CHAT_APP_PASSWORD_FILE: '/run/secrets/chat_wrtr_lgn',
  FIN_READER_PASSWORD_FILE: '/run/secrets/fin_rdr_lgn',
  CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE: '/run/secrets/chat_fin_orc_lgn',
  INTERNAL_CONTEXT_SECRET_FILE: '/run/secrets/internal_context',
  DATA_MCP_URL: 'http://data-mcp:3000',
};

// What each provider needs on top of REQUIRED
const OLLAMA = { OLLAMA_HOST: 'http://ollama:11434' };
const BEDROCK = { BEDROCK_MODEL_ID: 'us.anthropic.claude-haiku-5-5' };
const forProvider = (provider: ModelProvider) => (provider === 'bedrock' ? BEDROCK : OLLAMA);

// A complete, valid configuration for the default provider (ollama, checked below)
const VALID = { ...REQUIRED, ...OLLAMA };

describe('readConfig', () => {
  it('uses each setting default when only the required settings are set', () => {
    expect(readConfig(VALID)).toEqual({
      ok: true,
      config: {
        port: PORT.default,
        shutdownTimeoutMs: SHUTDOWN_TIMEOUT_MS.default,
        logLevel: LOG_LEVEL.default,
        databaseUrl: REQUIRED.DATABASE_URL,
        chatAppPasswordFile: REQUIRED.CHAT_APP_PASSWORD_FILE,
        finReaderPasswordFile: REQUIRED.FIN_READER_PASSWORD_FILE,
        chatFinOrchestratorPasswordFile: REQUIRED.CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE,
        internalContextSecretFile: REQUIRED.INTERNAL_CONTEXT_SECRET_FILE,
        dataMcpUrl: REQUIRED.DATA_MCP_URL,
        dataMcpAuth: DATA_MCP_AUTH.default,
        model: { provider: MODEL_PROVIDER.default, host: VALID.OLLAMA_HOST, name: OLLAMA_MODEL.default, timeoutMs: MODEL_TIMEOUT_MS.default },
        modelTimeoutMs: MODEL_TIMEOUT_MS.default,
        agentMaxSteps: AGENT_MAX_STEPS.default,
        promptMaxLength: PROMPT_MAX_LENGTH.default,
        tableRowLimit: TABLE_ROW_LIMIT.default,
        rateLimitBurst: RATE_LIMIT_BURST.default,
        rateLimitPerMinute: RATE_LIMIT_PER_MINUTE.default,
        ownerId: OWNER_ID.default,
        currency: CURRENCY.default,
        timeZone: TIME_ZONE.default,
      },
    });
  });

  it('reads valid values', () => {
    const owner = '00000000-0000-4000-8000-0000000000b2';
    const env = {
      ...VALID,
      PORT: '8080',
      SHUTDOWN_TIMEOUT_MS: '0',
      LOG_LEVEL: 'debug',
      OLLAMA_MODEL: 'small',
      MODEL_TIMEOUT_MS: '5000',
      AGENT_MAX_STEPS: '20',
      PROMPT_MAX_LENGTH: '500',
      TABLE_ROW_LIMIT: '50',
      RATE_LIMIT_BURST: '3',
      RATE_LIMIT_PER_MINUTE: '6',
      OWNER_ID: owner,
      CURRENCY: 'EUR',
      TIME_ZONE: 'Europe/Berlin',
    };
    expect(readConfig(env)).toMatchObject({
      ok: true,
      config: {
        port: 8080,
        shutdownTimeoutMs: 0,
        logLevel: 'debug',
        model: { provider: 'ollama', host: env.OLLAMA_HOST, name: env.OLLAMA_MODEL, timeoutMs: 5000 },
        modelTimeoutMs: 5000,
        agentMaxSteps: 20,
        promptMaxLength: 500,
        tableRowLimit: 50,
        rateLimitBurst: 3,
        rateLimitPerMinute: 6,
        ownerId: owner,
        currency: 'EUR',
        timeZone: 'Europe/Berlin',
      },
    });
  });

  it.each(MODEL_PROVIDERS)('takes MODEL_PROVIDER=%s with only its own model settings', (provider) => {
    expect(readConfig({ ...REQUIRED, ...forProvider(provider), MODEL_PROVIDER: provider })).toMatchObject({
      ok: true,
      config: { model: { provider } },
    });
  });

  it.each(DATA_MCP_AUTHS)('reads DATA_MCP_AUTH=%s', (auth) => {
    expect(readConfig({ ...VALID, DATA_MCP_AUTH: auth })).toMatchObject({ ok: true, config: { dataMcpAuth: auth } });
  });

  it('reads the Bedrock model id into the model settings', () => {
    expect(readConfig({ ...REQUIRED, ...BEDROCK, MODEL_PROVIDER: 'bedrock' })).toMatchObject({
      ok: true,
      config: { model: { provider: 'bedrock', modelId: BEDROCK.BEDROCK_MODEL_ID, timeoutMs: MODEL_TIMEOUT_MS.default } },
    });
  });

  it.each(MODEL_PROVIDERS)("refuses MODEL_PROVIDER=%s without the model setting it needs, naming it", (provider) => {
    const [needed] = Object.keys(forProvider(provider));
    const result = readConfig({ ...REQUIRED, MODEL_PROVIDER: provider });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${needed} is required when ${MODEL_PROVIDER.name} is ${provider}`)] });
  });

  it.each([
    ['PORT', 'x'],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '80.5'],
    ['SHUTDOWN_TIMEOUT_MS', '-1'],
    ['SHUTDOWN_TIMEOUT_MS', 'soon'],
    ['LOG_LEVEL', 'trace'],
    ['DATABASE_URL', 'mysql://db/chat'],
    ['DATABASE_URL', 'not a url'],
    ['CHAT_APP_PASSWORD_FILE', ' '],
    ['DATA_MCP_URL', 'ftp://data-mcp'],
    ['DATA_MCP_AUTH', 'basic'],
    ['MODEL_PROVIDER', 'openai'],
    ['OLLAMA_HOST', 'ftp://ollama'],
    ['OLLAMA_MODEL', ' '],
    ['BEDROCK_MODEL_ID', ' '],
    ['MODEL_TIMEOUT_MS', '0'],
    ['AGENT_MAX_STEPS', '0'],
    ['AGENT_MAX_STEPS', '21'],
    ['PROMPT_MAX_LENGTH', 'long'],
    ['TABLE_ROW_LIMIT', '0'],
    ['RATE_LIMIT_BURST', '0'],
    ['RATE_LIMIT_BURST', 'many'],
    ['RATE_LIMIT_PER_MINUTE', '0'],
    ['RATE_LIMIT_PER_MINUTE', '0.5'],
    ['OWNER_ID', 'local'],
    ['OWNER_ID', '00000000-0000-4000-8000-0000000000B2'],
    ['CURRENCY', 'usd'],
    ['CURRENCY', 'ABC'],
    ['TIME_ZONE', 'Mars/Olympus'],
  ])('refuses %s=%s, naming it', (name, value) => {
    const result = readConfig({ ...VALID, [name]: value });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${name} must be`)] });
  });

  it.each(Object.keys(REQUIRED))('requires %s', (name) => {
    const result = readConfig({ ...VALID, [name]: undefined });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${name} is required`)] });
  });

  it('refuses a database URL with a password, and never repeats the URL in an error', () => {
    for (const url of ['postgres://app:s3cret@db/chat', 'mysql://app:s3cret@db/chat']) {
      const result = readConfig({ ...VALID, DATABASE_URL: url });
      expect(result).toEqual({ ok: false, errors: [expect.stringContaining('DATABASE_URL must be')] });
      expect(JSON.stringify(result)).not.toContain('s3cret');
    }
  });

  it('reports every invalid and missing value together', () => {
    const invalid = { PORT: 'x', SHUTDOWN_TIMEOUT_MS: '-1', LOG_LEVEL: 'loud', CURRENCY: 'usd' };
    const result = readConfig(invalid);
    const named = result.ok ? [] : result.errors.map((error) => error.split(' ')[0]);
    // The default provider's own setting is missing too
    expect(named.sort()).toEqual([...Object.keys(invalid), ...Object.keys(REQUIRED), ...Object.keys(OLLAMA)].sort());
  });
});

describe('readSetting', () => {
  const API_KEY: Setting<string> = { name: 'API_KEY', parse: (raw) => raw || undefined, expected: 'a non-empty key' };

  it('reports a missing required setting (no default)', () => {
    expect(readSetting({}, API_KEY)).toEqual({ error: 'API_KEY is required (a non-empty key)' });
  });

  it('reads a required setting that is set', () => {
    expect(readSetting({ API_KEY: 'k' }, API_KEY)).toEqual({ value: 'k' });
  });

  it('reads an optional setting as undefined when unset, and checks it when set', () => {
    expect(readOptionalSetting({}, API_KEY)).toEqual({ value: undefined });
    expect(readOptionalSetting({ API_KEY: 'k' }, API_KEY)).toEqual({ value: 'k' });
    expect(readOptionalSetting({ API_KEY: '' }, API_KEY)).toEqual({ error: 'API_KEY must be a non-empty key, got ""' });
  });
});
