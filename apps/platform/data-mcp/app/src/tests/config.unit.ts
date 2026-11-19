import { readConfig, readSetting, type Setting } from '../config.ts';

// The settings without a default; every case below starts from these
const REQUIRED = {
  DATABASE_URL: 'postgres://reader@db.example:5432/demo',
  FIN_READER_PASSWORD_FILE: '/run/secrets/fin_rdr_lgn',
  INTERNAL_CONTEXT_SECRET_FILE: '/run/secrets/internal_context',
};

const READ_REQUIRED = {
  databaseUrl: REQUIRED.DATABASE_URL,
  finReaderPasswordFile: REQUIRED.FIN_READER_PASSWORD_FILE,
  internalContextSecretFile: REQUIRED.INTERNAL_CONTEXT_SECRET_FILE,
};

describe('readConfig', () => {
  it('uses the defaults for everything else', () => {
    expect(readConfig(REQUIRED)).toEqual({
      ok: true,
      config: { port: 3000, shutdownTimeoutMs: 10_000, logLevel: 'info', tableRowLimit: 200, ...READ_REQUIRED },
    });
  });

  it('reads valid values', () => {
    expect(readConfig({ ...REQUIRED, PORT: '8080', SHUTDOWN_TIMEOUT_MS: '0', LOG_LEVEL: 'debug', TABLE_ROW_LIMIT: '50' })).toEqual({
      ok: true,
      config: { port: 8080, shutdownTimeoutMs: 0, logLevel: 'debug', tableRowLimit: 50, ...READ_REQUIRED },
    });
  });

  it('reads the previous context secret file when it is set (rotation), and leaves it undefined when not', () => {
    const previous = '/tmp/secrets/context/previous';
    const read = readConfig({ ...REQUIRED, INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE: previous });
    expect(read.ok && read.config.internalContextPreviousSecretFile).toBe(previous);
    const unset = readConfig(REQUIRED);
    expect(unset.ok && unset.config.internalContextPreviousSecretFile).toBeUndefined();
  });

  it.each([
    ['PORT', 'x'],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '80.5'],
    ['SHUTDOWN_TIMEOUT_MS', '-1'],
    ['SHUTDOWN_TIMEOUT_MS', 'soon'],
    ['LOG_LEVEL', 'trace'],
    ['TABLE_ROW_LIMIT', '0'],
    ['DATABASE_URL', 'mysql://db.example/demo'],
    ['FIN_READER_PASSWORD_FILE', ' '],
  ])('refuses %s=%s, naming it', (name, value) => {
    const result = readConfig({ ...REQUIRED, [name]: value });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining(`${name} must be`)] });
  });

  it('refuses a database URL with a password, without repeating it', () => {
    const result = readConfig({ ...REQUIRED, DATABASE_URL: 'postgres://reader:hunter2@db.example/demo' });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });

  it('reports every missing and invalid value together', () => {
    const result = readConfig({ PORT: 'x', SHUTDOWN_TIMEOUT_MS: '-1', LOG_LEVEL: 'loud' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual([
      'PORT',
      'SHUTDOWN_TIMEOUT_MS',
      'LOG_LEVEL',
      'DATABASE_URL',
      'FIN_READER_PASSWORD_FILE',
      'INTERNAL_CONTEXT_SECRET_FILE',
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
