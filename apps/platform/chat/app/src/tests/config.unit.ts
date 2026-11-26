import {
  AGENT_MAX_STEPS,
  CHAT_APP_PASSWORD_SECRET,
  CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET,
  CURRENCY,
  DATA_MCP_AUTH,
  DATA_MCP_AUTHS,
  FIN_READER_PASSWORD_SECRET,
  INTERNAL_CONTEXT_CURRENT_SECRET,
  LOG_LEVEL,
  MODEL_TIMEOUT_MS,
  PORT,
  PROMPT_MAX_LENGTH,
  RATE_LIMIT_BURST,
  RATE_LIMIT_PER_MINUTE,
  readConfig,
  SHUTDOWN_TIMEOUT_MS,
  TABLE_ROW_LIMIT,
  TIME_ZONE,
} from '../config.ts';

// Every setting without a default, each with a valid value; the keys are those settings.
// The model settings belong to platform-shared-ai and the provider adapters (ADR 0088)
const VALID = {
  DATABASE_URL: 'postgres://app@db:5432/chat',
  DATA_MCP_URL: 'http://data-mcp:3000',
};

describe('readConfig', () => {
  it('uses each setting default when only the required settings are set', () => {
    expect(readConfig(VALID)).toEqual({
      ok: true,
      config: {
        port: PORT.default,
        shutdownTimeoutMs: SHUTDOWN_TIMEOUT_MS.default,
        logLevel: LOG_LEVEL.default,
        databaseUrl: VALID.DATABASE_URL,
        chatAppPasswordSecret: CHAT_APP_PASSWORD_SECRET.default,
        finReaderPasswordSecret: FIN_READER_PASSWORD_SECRET.default,
        chatFinOrchestratorPasswordSecret: CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET.default,
        contextSecret: INTERNAL_CONTEXT_CURRENT_SECRET.default,
        dataMcpUrl: VALID.DATA_MCP_URL,
        dataMcpAuth: DATA_MCP_AUTH.default,
        modelTimeoutMs: MODEL_TIMEOUT_MS.default,
        agentMaxSteps: AGENT_MAX_STEPS.default,
        promptMaxLength: PROMPT_MAX_LENGTH.default,
        tableRowLimit: TABLE_ROW_LIMIT.default,
        rateLimitBurst: RATE_LIMIT_BURST.default,
        rateLimitPerMinute: RATE_LIMIT_PER_MINUTE.default,
        currency: CURRENCY.default,
        timeZone: TIME_ZONE.default,
      },
    });
  });

  it('reads valid values', () => {
    const env = {
      ...VALID,
      PORT: '8080',
      SHUTDOWN_TIMEOUT_MS: '0',
      LOG_LEVEL: 'debug',
      MODEL_TIMEOUT_MS: '5000',
      AGENT_MAX_STEPS: '20',
      PROMPT_MAX_LENGTH: '500',
      TABLE_ROW_LIMIT: '50',
      RATE_LIMIT_BURST: '3',
      RATE_LIMIT_PER_MINUTE: '6',
      CURRENCY: 'EUR',
      TIME_ZONE: 'Europe/Berlin',
      [CHAT_APP_PASSWORD_SECRET.name]: 'capstone-demo-chat-writer',
      [FIN_READER_PASSWORD_SECRET.name]: 'capstone-demo-fin-reader',
      [CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET.name]: 'capstone-demo-chat-fin-orchestrator',
      [INTERNAL_CONTEXT_CURRENT_SECRET.name]: 'capstone-demo-context-current',
    };
    expect(readConfig(env)).toMatchObject({
      ok: true,
      config: {
        port: 8080,
        shutdownTimeoutMs: 0,
        logLevel: 'debug',
        modelTimeoutMs: 5000,
        agentMaxSteps: 20,
        promptMaxLength: 500,
        tableRowLimit: 50,
        rateLimitBurst: 3,
        rateLimitPerMinute: 6,
        currency: 'EUR',
        timeZone: 'Europe/Berlin',
        chatAppPasswordSecret: 'capstone-demo-chat-writer',
        finReaderPasswordSecret: 'capstone-demo-fin-reader',
        chatFinOrchestratorPasswordSecret: 'capstone-demo-chat-fin-orchestrator',
        contextSecret: 'capstone-demo-context-current',
      },
    });
  });

  it.each(DATA_MCP_AUTHS)('reads DATA_MCP_AUTH=%s', (auth) => {
    expect(readConfig({ ...VALID, DATA_MCP_AUTH: auth })).toMatchObject({ ok: true, config: { dataMcpAuth: auth } });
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
    [CHAT_APP_PASSWORD_SECRET.name, ' '],
    [INTERNAL_CONTEXT_CURRENT_SECRET.name, ' '],
    ['DATA_MCP_URL', 'ftp://data-mcp'],
    ['DATA_MCP_AUTH', 'basic'],
    ['MODEL_TIMEOUT_MS', '0'],
    ['AGENT_MAX_STEPS', '0'],
    ['AGENT_MAX_STEPS', '21'],
    ['PROMPT_MAX_LENGTH', 'long'],
    ['TABLE_ROW_LIMIT', '0'],
    ['RATE_LIMIT_BURST', '0'],
    ['RATE_LIMIT_BURST', 'many'],
    ['RATE_LIMIT_PER_MINUTE', '0'],
    ['RATE_LIMIT_PER_MINUTE', '0.5'],
    ['CURRENCY', 'usd'],
    ['CURRENCY', 'ABC'],
    ['TIME_ZONE', 'Mars/Olympus'],
  ])('refuses %s=%s, naming it', (name, value) => {
    const result = readConfig({ ...VALID, [name]: value });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${name} must be`)] });
  });

  it.each(Object.keys(VALID))('requires %s', (name) => {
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
    expect(named.sort()).toEqual([...Object.keys(invalid), ...Object.keys(VALID)].sort());
  });
});
