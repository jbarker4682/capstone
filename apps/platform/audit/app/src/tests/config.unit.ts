import { AUDIT_DATABASE_PASSWORD_SECRET, LOG_LEVEL, readConfig } from '../config.ts';

const URL = 'postgres://acme_audit_rdr_lgn@db:5432/acme';

describe('readConfig', () => {
  it('reads the URL, and defaults the secret name and the log level', () => {
    expect(readConfig({ AUDIT_DATABASE_URL: URL })).toEqual({
      ok: true,
      config: { databaseUrl: URL, passwordSecret: AUDIT_DATABASE_PASSWORD_SECRET.default, logLevel: LOG_LEVEL.default },
    });
  });

  it('reads the secret name when it is set', () => {
    const result = readConfig({ AUDIT_DATABASE_URL: URL, [AUDIT_DATABASE_PASSWORD_SECRET.name]: 'capstone-demo-audit-reader' });
    expect(result.ok && result.config.passwordSecret).toBe('capstone-demo-audit-reader');
  });

  it('reports every missing or invalid value together', () => {
    const result = readConfig({ LOG_LEVEL: 'loud', [AUDIT_DATABASE_PASSWORD_SECRET.name]: '' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual(['AUDIT_DATABASE_URL', AUDIT_DATABASE_PASSWORD_SECRET.name, 'LOG_LEVEL']);
  });

  it.each([
    ['a URL holding a password', 'postgres://acme_audit_rdr_lgn:hunter2@db:5432/acme'],
    ['a URL without a database', 'postgres://acme_audit_rdr_lgn@db:5432'],
    ['another scheme', 'mysql://acme_audit_rdr_lgn@db:5432/acme'],
    ['text that is not a URL', 'hunter2'],
  ])('refuses %s without showing it', (_what, value) => {
    const result = readConfig({ AUDIT_DATABASE_URL: value });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('AUDIT_DATABASE_URL must be')] });
    expect(JSON.stringify(result)).not.toContain(value);
  });
});
