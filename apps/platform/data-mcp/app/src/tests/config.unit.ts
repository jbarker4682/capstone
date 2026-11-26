import {
  FIN_READER_PASSWORD_SECRET,
  INTERNAL_CONTEXT_CURRENT_SECRET,
  INTERNAL_CONTEXT_PREVIOUS_SECRET,
  LOG_LEVEL,
  PORT,
  readConfig,
  SHUTDOWN_TIMEOUT_MS,
  TABLE_ROW_LIMIT,
} from '../config.ts';

// The one setting without a default; every case below starts from it
const REQUIRED = { DATABASE_URL: 'postgres://reader@db.example:5432/demo' };

describe('readConfig', () => {
  it('uses the defaults for everything else, the secret names included', () => {
    expect(readConfig(REQUIRED)).toEqual({
      ok: true,
      config: {
        port: PORT.default,
        shutdownTimeoutMs: SHUTDOWN_TIMEOUT_MS.default,
        logLevel: LOG_LEVEL.default,
        tableRowLimit: TABLE_ROW_LIMIT.default,
        databaseUrl: REQUIRED.DATABASE_URL,
        finReaderPasswordSecret: FIN_READER_PASSWORD_SECRET.default,
        contextSecret: INTERNAL_CONTEXT_CURRENT_SECRET.default,
        contextPreviousSecret: undefined,
      },
    });
  });

  it('reads valid values, the secret names included', () => {
    const env = {
      ...REQUIRED,
      PORT: '8080',
      SHUTDOWN_TIMEOUT_MS: '0',
      LOG_LEVEL: 'debug',
      TABLE_ROW_LIMIT: '50',
      [FIN_READER_PASSWORD_SECRET.name]: 'capstone-demo-fin-reader',
      [INTERNAL_CONTEXT_CURRENT_SECRET.name]: 'capstone-demo-context-current',
    };
    expect(readConfig(env)).toEqual({
      ok: true,
      config: {
        port: 8080,
        shutdownTimeoutMs: 0,
        logLevel: 'debug',
        tableRowLimit: 50,
        databaseUrl: REQUIRED.DATABASE_URL,
        finReaderPasswordSecret: 'capstone-demo-fin-reader',
        contextSecret: 'capstone-demo-context-current',
        contextPreviousSecret: undefined,
      },
    });
  });

  it('reads the previous context secret name when it is set (rotation), and leaves it undefined when not', () => {
    const previous = 'capstone-demo-context-previous';
    const read = readConfig({ ...REQUIRED, [INTERNAL_CONTEXT_PREVIOUS_SECRET.name]: previous });
    expect(read.ok && read.config.contextPreviousSecret).toBe(previous);
    const unset = readConfig(REQUIRED);
    expect(unset.ok && unset.config.contextPreviousSecret).toBeUndefined();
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
    [FIN_READER_PASSWORD_SECRET.name, ' '],
    [INTERNAL_CONTEXT_CURRENT_SECRET.name, ' '],
    [INTERNAL_CONTEXT_PREVIOUS_SECRET.name, ' '],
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
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual(['PORT', 'SHUTDOWN_TIMEOUT_MS', 'LOG_LEVEL', 'DATABASE_URL']);
  });
});
