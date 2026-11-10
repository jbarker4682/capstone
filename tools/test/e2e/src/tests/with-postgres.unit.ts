import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseWithPostgresArgs, WITH_POSTGRES_USAGE, withSecretsDir } from '../with-postgres.ts';

describe('parseWithPostgresArgs', () => {
  it('takes the command after --', () => {
    expect(parseWithPostgresArgs(['--', 'node', 'main.js'])).toEqual({ urlEnv: 'DATABASE_URL', command: ['node', 'main.js'] });
  });

  it('splits --setup into a shell-free command and keeps --seed', () => {
    expect(
      parseWithPostgresArgs(['--setup', 'node main.js  migrate', '--seed', 'fixtures/expenses.sql', '--', 'node', 'main.js']),
    ).toEqual({
      urlEnv: 'DATABASE_URL',
      setup: ['node', 'main.js', 'migrate'],
      seed: 'fixtures/expenses.sql',
      command: ['node', 'main.js'],
    });
  });

  it('passes options after -- to the command untouched', () => {
    expect(parseWithPostgresArgs(['--', 'node', 'main.js', '--seed', 'x'])).toEqual({
      urlEnv: 'DATABASE_URL',
      command: ['node', 'main.js', '--seed', 'x'],
    });
  });

  it.each([[[]], [['node', 'main.js']], [['--seed', 'x.sql', '--']]])('requires a command after -- (%j)', (argv) => {
    expect(() => parseWithPostgresArgs(argv)).toThrow(`with-postgres: a command after -- is required\n${WITH_POSTGRES_USAGE}`);
  });

  it('rejects unknown options and an empty --setup with the usage', () => {
    expect(() => parseWithPostgresArgs(['--port', '1', '--', 'node'])).toThrow(WITH_POSTGRES_USAGE);
    expect(() => parseWithPostgresArgs(['--setup', ' ', '--', 'node'])).toThrow(
      `with-postgres: --setup needs a command\n${WITH_POSTGRES_USAGE}`,
    );
  });
});

describe('--url-env and --secrets-dir-env', () => {
  it('names the variables that carry the URL and the secrets folder', () => {
    expect(
      parseWithPostgresArgs(['--url-env', 'ADMIN_DATABASE_URL', '--secrets-dir-env', 'SECRETS_DIR', '--', 'node']),
    ).toEqual({ urlEnv: 'ADMIN_DATABASE_URL', secretsDirEnv: 'SECRETS_DIR', command: ['node'] });
  });

  it.each([
    ['--url-env', 'admin_url'],
    ['--url-env', '1X'],
    ['--secrets-dir-env', 'SECRETS-DIR'],
  ])('refuses %s %s with the usage', (option, value) => {
    expect(() => parseWithPostgresArgs([option, value, '--', 'node'])).toThrow(WITH_POSTGRES_USAGE);
  });
});

describe('withSecretsDir', () => {
  it('holds the password in admin, readable only by its owner, and removes the folder afterwards', async () => {
    let seen = '';
    const result = await withSecretsDir('pw-value', async (dir) => {
      seen = dir;
      expect(await readFile(join(dir, 'admin'), 'utf8')).toBe('pw-value');
      expect(statSync(join(dir, 'admin')).mode & 0o777).toBe(0o600);
      return 3;
    });
    expect(result).toBe(3);
    expect(existsSync(seen)).toBe(false);
  });

  it('removes the folder when the work fails', async () => {
    let seen = '';
    await expect(
      withSecretsDir('pw-value', async (dir) => {
        seen = dir;
        throw new Error('setup failed');
      }),
    ).rejects.toThrow('setup failed');
    expect(seen).not.toBe('');
    expect(existsSync(seen)).toBe(false);
  });
});
