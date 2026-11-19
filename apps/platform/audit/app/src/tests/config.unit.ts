import { resolve } from 'node:path';
import { readConfig, readSetting, type Setting } from '../config.ts';

const URL = 'postgres://acme_audit_rdr_lgn@db:5432/acme';

describe('readConfig', () => {
  it('reads valid values, the password file resolved, the log level defaulted', () => {
    expect(readConfig({ AUDIT_DATABASE_URL: URL, AUDIT_DATABASE_PASSWORD_FILE: 'secrets/acme/audit_rdr_lgn' })).toEqual({
      ok: true,
      config: { databaseUrl: URL, passwordFile: resolve('secrets/acme/audit_rdr_lgn'), logLevel: 'info' },
    });
  });

  it('reports every missing or invalid value together', () => {
    const result = readConfig({ LOG_LEVEL: 'loud' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual([
      'AUDIT_DATABASE_URL',
      'AUDIT_DATABASE_PASSWORD_FILE',
      'LOG_LEVEL',
    ]);
  });

  it.each([
    ['a URL holding a password', 'postgres://acme_audit_rdr_lgn:hunter2@db:5432/acme'],
    ['a URL without a database', 'postgres://acme_audit_rdr_lgn@db:5432'],
    ['another scheme', 'mysql://acme_audit_rdr_lgn@db:5432/acme'],
    ['text that is not a URL', 'hunter2'],
  ])('refuses %s without showing it', (_what, value) => {
    const result = readConfig({ AUDIT_DATABASE_URL: value, AUDIT_DATABASE_PASSWORD_FILE: 'pw' });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('AUDIT_DATABASE_URL must be')] });
    expect(JSON.stringify(result)).not.toContain(value);
  });

  it('refuses an empty password file path', () => {
    expect(readConfig({ AUDIT_DATABASE_URL: URL, AUDIT_DATABASE_PASSWORD_FILE: '' })).toEqual({
      ok: false,
      errors: [expect.stringContaining('AUDIT_DATABASE_PASSWORD_FILE must be')],
    });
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
