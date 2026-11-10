import { readConfig, readSetting, type Setting } from '../config.ts';

const REQUIRED = { DATABASE_URL: 'postgres://app:s3cret@db:5432/chat', OLLAMA_HOST: 'http://ollama:11434' };

describe('readConfig', () => {
  it('uses the defaults when only the required settings are set', () => {
    expect(readConfig(REQUIRED)).toEqual({
      ok: true,
      config: {
        port: 3000,
        shutdownTimeoutMs: 10_000,
        logLevel: 'info',
        databaseUrl: REQUIRED.DATABASE_URL,
        ollamaHost: REQUIRED.OLLAMA_HOST,
        ollamaModel: 'qwen3.6:27b',
        modelTimeoutMs: 120_000,
        promptMaxLength: 2000,
        tableRowLimit: 200,
        ownerId: 'local',
        currency: 'USD',
      },
    });
  });

  it('reads valid values', () => {
    const env = {
      ...REQUIRED,
      PORT: '8080',
      SHUTDOWN_TIMEOUT_MS: '0',
      LOG_LEVEL: 'debug',
      OLLAMA_MODEL: 'small',
      MODEL_TIMEOUT_MS: '5000',
      PROMPT_MAX_LENGTH: '500',
      TABLE_ROW_LIMIT: '50',
      OWNER_ID: 'ada',
      CURRENCY: 'EUR',
    };
    expect(readConfig(env)).toEqual({
      ok: true,
      config: {
        port: 8080,
        shutdownTimeoutMs: 0,
        logLevel: 'debug',
        databaseUrl: REQUIRED.DATABASE_URL,
        ollamaHost: REQUIRED.OLLAMA_HOST,
        ollamaModel: 'small',
        modelTimeoutMs: 5000,
        promptMaxLength: 500,
        tableRowLimit: 50,
        ownerId: 'ada',
        currency: 'EUR',
      },
    });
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
    ['OLLAMA_HOST', 'ftp://ollama'],
    ['OLLAMA_MODEL', ' '],
    ['MODEL_TIMEOUT_MS', '0'],
    ['PROMPT_MAX_LENGTH', 'long'],
    ['TABLE_ROW_LIMIT', '0'],
    ['OWNER_ID', ''],
    ['CURRENCY', 'usd'],
    ['CURRENCY', 'ABC'],
  ])('refuses %s=%s, naming it', (name, value) => {
    const result = readConfig({ ...REQUIRED, [name]: value });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${name} must be`)] });
  });

  it.each(['DATABASE_URL', 'OLLAMA_HOST'])('requires %s', (name) => {
    const result = readConfig({ ...REQUIRED, [name]: undefined });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${name} is required`)] });
  });

  it('never repeats the database URL in an error', () => {
    const url = 'mysql://app:s3cret@db/chat';
    const result = readConfig({ ...REQUIRED, DATABASE_URL: url });
    expect(result).toEqual({ ok: false, errors: ['DATABASE_URL must be a postgres: or postgresql: URL'] });
  });

  it('reports every invalid value together', () => {
    const result = readConfig({ PORT: 'x', SHUTDOWN_TIMEOUT_MS: '-1', LOG_LEVEL: 'loud', CURRENCY: 'usd' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual([
      'PORT',
      'SHUTDOWN_TIMEOUT_MS',
      'LOG_LEVEL',
      'DATABASE_URL',
      'OLLAMA_HOST',
      'CURRENCY',
    ]);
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
});
