import { resolve } from 'node:path';
import { DB_MIGRATOR_BASE, loginName } from 'platform-shared-postgres';
import { readConfig, readSetting, type Setting } from '../config.ts';

const ADMIN = 'postgres://postgres@db.example:5432/postgres';
const MIGRATOR = `postgres://${loginName('acme', DB_MIGRATOR_BASE)}@db.example:5432/acme`;

describe('readConfig', () => {
  it('reads only the settings each command uses', () => {
    const env = { ADMIN_DATABASE_URL: ADMIN, MIGRATOR_DATABASE_URL: MIGRATOR, TENANT: 'acme', SECRETS_DIR: '/run/secrets/capstone' };
    expect(readConfig('secrets-init', env)).toEqual({ ok: true, config: { logLevel: 'info', secretsDir: '/run/secrets/capstone' } });
    expect(readConfig('bootstrap', env)).toEqual({
      ok: true,
      config: { logLevel: 'info', secretsDir: '/run/secrets/capstone', tenant: 'acme', adminUrl: ADMIN },
    });
    expect(readConfig('migrate', env)).toEqual({
      ok: true,
      config: { logLevel: 'info', secretsDir: '/run/secrets/capstone', tenant: 'acme', migratorUrl: MIGRATOR },
    });
    expect(readConfig('install', { ...env, MIGRATOR_DATABASE_URL: undefined }).ok).toBe(true);
    for (const command of ['seed', 'reset', 'recreate'] as const) {
      expect(readConfig(command, { ...env, MIGRATOR_DATABASE_URL: undefined })).toEqual({
        ok: true,
        config: { logLevel: 'info', secretsDir: '/run/secrets/capstone', tenant: 'acme', adminUrl: ADMIN },
      });
    }
  });

  it('takes a relative SECRETS_DIR from the working directory', () => {
    const result = readConfig('secrets-init', { SECRETS_DIR: '.local/secrets' });
    expect(result.ok && result.config.secretsDir).toBe(resolve('.local/secrets'));
  });

  it('reports every missing or invalid setting of a command together', () => {
    const result = readConfig('install', { TENANT: 'Acme', LOG_LEVEL: 'loud' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.split(' ')[0])).toEqual([
      'LOG_LEVEL',
      'ADMIN_DATABASE_URL',
      'TENANT',
      'SECRETS_DIR',
    ]);
  });

  it.each([
    ['a password', 'postgres://postgres:hunter2@db.example/postgres'],
    ['no database', 'postgres://postgres@db.example'],
    ['another scheme', 'mysql://postgres@db.example/postgres'],
  ])('refuses a URL with %s and never repeats it', (_label, url) => {
    const result = readConfig('bootstrap', { ADMIN_DATABASE_URL: url, TENANT: 'acme', SECRETS_DIR: '/s' });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('ADMIN_DATABASE_URL must be')] });
    expect(JSON.stringify(result)).not.toContain('db.example');
  });

  it('refuses a tenant that is not a tenant name', () => {
    const result = readConfig('migrate', { MIGRATOR_DATABASE_URL: MIGRATOR, TENANT: 'pg_acme', SECRETS_DIR: '/s' });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('TENANT must be')] });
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
