import { DB_MIGRATOR_BASE, loginName } from 'platform-shared-postgres';
import { readConfig } from '../config.ts';
import { ADMIN_PASSWORD_SECRET, LOGIN_PASSWORD_SECRETS } from '../login-secrets.ts';

const ADMIN = 'postgres://postgres@db.example:5432/postgres';
const MIGRATOR = `postgres://${loginName('acme', DB_MIGRATOR_BASE)}@db.example:5432/acme`;

// The secret names every command gets, from each setting's default
const DEFAULT_NAMES = {
  admin: ADMIN_PASSWORD_SECRET.default,
  logins: Object.fromEntries(Object.entries(LOGIN_PASSWORD_SECRETS).map(([base, setting]) => [base, setting.default])),
};

describe('readConfig', () => {
  it('reads only the URL each command uses, and every secret name', () => {
    const env = { ADMIN_DATABASE_URL: ADMIN, MIGRATOR_DATABASE_URL: MIGRATOR, TENANT: 'acme' };
    expect(readConfig('bootstrap', env)).toEqual({
      ok: true,
      config: { logLevel: 'info', tenant: 'acme', adminUrl: ADMIN, secretNames: DEFAULT_NAMES },
    });
    expect(readConfig('migrate', env)).toEqual({
      ok: true,
      config: { logLevel: 'info', tenant: 'acme', migratorUrl: MIGRATOR, secretNames: DEFAULT_NAMES },
    });
    for (const command of ['install', 'seed', 'reset', 'recreate'] as const) {
      expect(readConfig(command, { ...env, MIGRATOR_DATABASE_URL: undefined })).toEqual({
        ok: true,
        config: { logLevel: 'info', tenant: 'acme', adminUrl: ADMIN, secretNames: DEFAULT_NAMES },
      });
    }
  });

  it('takes each secret name from its setting when set', () => {
    const [base, setting] = Object.entries(LOGIN_PASSWORD_SECRETS)[0] ?? [];
    if (base === undefined || setting === undefined) throw new Error('no login secrets');
    const env = { ADMIN_DATABASE_URL: ADMIN, TENANT: 'acme', [ADMIN_PASSWORD_SECRET.name]: 'capstone-demo-admin', [setting.name]: 'capstone-demo-login' };
    const result = readConfig('install', env);
    expect(result.ok && result.config.secretNames.admin).toBe('capstone-demo-admin');
    expect(result.ok && result.config.secretNames.logins[base]).toBe('capstone-demo-login');
  });

  it('reports every missing or invalid setting of a command together', () => {
    const result = readConfig('install', { TENANT: 'Acme', LOG_LEVEL: 'loud', [ADMIN_PASSWORD_SECRET.name]: '' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual(['LOG_LEVEL', 'TENANT', 'ADMIN_DATABASE_URL', ADMIN_PASSWORD_SECRET.name]);
  });

  it.each([
    ['a password', 'postgres://postgres:hunter2@db.example/postgres'],
    ['no database', 'postgres://postgres@db.example'],
    ['another scheme', 'mysql://postgres@db.example/postgres'],
  ])('refuses a URL with %s and never repeats it', (_label, url) => {
    const result = readConfig('bootstrap', { ADMIN_DATABASE_URL: url, TENANT: 'acme' });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('ADMIN_DATABASE_URL must be')] });
    expect(JSON.stringify(result)).not.toContain('db.example');
  });

  it('refuses a tenant that is not a tenant name', () => {
    const result = readConfig('migrate', { MIGRATOR_DATABASE_URL: MIGRATOR, TENANT: 'pg_acme' });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('TENANT must be')] });
  });
});
