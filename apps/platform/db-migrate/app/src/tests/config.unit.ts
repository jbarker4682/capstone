import { readConfig, requiredUrl } from '../config.ts';
import { ADMIN_PASSWORD_SECRET, LOGIN_PASSWORD_SECRETS } from '../login-secrets.ts';

const ADMIN = 'postgres://postgres@db.example:5432/postgres';
// The routine commands' base URL: no login, which each command puts in itself (ADR 0098)
const BASE = 'postgres://db.example:5432/acme';

// The secret names every command gets, from each setting's default
const DEFAULT_NAMES = {
  admin: ADMIN_PASSWORD_SECRET.default,
  logins: Object.fromEntries(Object.entries(LOGIN_PASSWORD_SECRETS).map(([base, setting]) => [base, setting.default])),
};

describe('readConfig', () => {
  it('reads only the URL the command uses, and every secret name', () => {
    const env = { ADMIN_DATABASE_URL: ADMIN, DATABASE_URL: BASE, TENANT: 'acme' };
    expect(readConfig('adminUrl', env)).toEqual({
      ok: true,
      config: { logLevel: 'info', tenant: 'acme', adminUrl: ADMIN, secretNames: DEFAULT_NAMES },
    });
    expect(readConfig('databaseUrl', env)).toEqual({
      ok: true,
      config: { logLevel: 'info', tenant: 'acme', databaseUrl: BASE, secretNames: DEFAULT_NAMES },
    });
    expect(readConfig('adminUrl', { ...env, DATABASE_URL: undefined })).toEqual({
      ok: true,
      config: { logLevel: 'info', tenant: 'acme', adminUrl: ADMIN, secretNames: DEFAULT_NAMES },
    });
  });

  it('needs no admin URL for a command that reads the base URL (ADR 0098)', () => {
    const result = readConfig('databaseUrl', { DATABASE_URL: BASE, TENANT: 'acme' });
    if (!result.ok) {throw new Error(result.errors.join('\n'));}
    expect(requiredUrl(result.config, 'databaseUrl')).toBe(BASE);
    expect(() => requiredUrl(result.config, 'adminUrl')).toThrow('ADMIN_DATABASE_URL was not read for this command');
  });

  it('hands a command the URL it read, and names the setting when asked for the other', () => {
    const result = readConfig('adminUrl', { ADMIN_DATABASE_URL: ADMIN, TENANT: 'acme' });
    if (!result.ok) {throw new Error(result.errors.join('\n'));}
    expect(requiredUrl(result.config, 'adminUrl')).toBe(ADMIN);
    expect(() => requiredUrl(result.config, 'databaseUrl')).toThrow('DATABASE_URL was not read for this command');
  });

  it('takes each secret name from its setting when set', () => {
    const [base, setting] = Object.entries(LOGIN_PASSWORD_SECRETS)[0] ?? [];
    if (base === undefined || setting === undefined) {throw new Error('no login secrets');}
    const env = { ADMIN_DATABASE_URL: ADMIN, TENANT: 'acme', [ADMIN_PASSWORD_SECRET.name]: 'capstone-demo-admin', [setting.name]: 'capstone-demo-login' };
    const result = readConfig('adminUrl', env);
    expect(result.ok && result.config.secretNames.admin).toBe('capstone-demo-admin');
    expect(result.ok && result.config.secretNames.logins[base]).toBe('capstone-demo-login');
  });

  it('reports every missing or invalid setting of a command together', () => {
    const result = readConfig('adminUrl', { TENANT: 'Acme', LOG_LEVEL: 'loud', [ADMIN_PASSWORD_SECRET.name]: '' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual(['LOG_LEVEL', 'TENANT', 'ADMIN_DATABASE_URL', ADMIN_PASSWORD_SECRET.name]);
  });

  it.each([
    ['a password', 'postgres://postgres:hunter2@db.example/postgres'],
    ['no database', 'postgres://postgres@db.example'],
    ['another scheme', 'mysql://postgres@db.example/postgres'],
  ])('refuses a URL with %s and never repeats it', (_label, url) => {
    const result = readConfig('adminUrl', { ADMIN_DATABASE_URL: url, TENANT: 'acme' });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('ADMIN_DATABASE_URL must be')] });
    expect(JSON.stringify(result)).not.toContain('db.example');
  });

  it('refuses a tenant that is not a tenant name', () => {
    const result = readConfig('databaseUrl', { DATABASE_URL: BASE, TENANT: 'pg_acme' });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('TENANT must be')] });
  });
});
