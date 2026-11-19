import { randomUUID } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseWithPostgresArgs, WITH_POSTGRES_USAGE, withSecretsDir } from '../with-postgres.ts';

// A generated relative path, two levels deep like <tenant>/<file>
const secretName = () => join(`t${randomUUID().slice(0, 4)}`, `s_${randomUUID().slice(0, 8)}`);

describe('parseWithPostgresArgs', () => {
  it('takes the command after --', () => {
    expect(parseWithPostgresArgs(['--', 'node', 'main.js'])).toEqual({ urlEnv: 'DATABASE_URL', command: ['node', 'main.js'] });
  });

  it('splits --setup into a shell-free command and keeps --seed', () => {
    expect(
      parseWithPostgresArgs(['--setup', 'node main.js  migrate', '--seed', 'fixtures/expenses.sql', '--', 'node', 'main.js']),
    ).toEqual({
      urlEnv: 'DATABASE_URL',
      setup: [['node', 'main.js', 'migrate']],
      seed: 'fixtures/expenses.sql',
      command: ['node', 'main.js'],
    });
  });

  it('keeps each --setup as its own command, in the order given', () => {
    const steps = [randomUUID(), randomUUID(), randomUUID()].map((id) => ['node', `${id}.js`, id]);
    const argv = steps.flatMap((step) => ['--setup', step.join(' ')]);
    expect(parseWithPostgresArgs([...argv, '--', 'node'])).toMatchObject({ setup: steps });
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

describe('--secret', () => {
  it('names files inside the secrets folder', () => {
    const secrets = [secretName(), secretName()];
    const argv = secrets.flatMap((secret) => ['--secret', secret]);
    expect(parseWithPostgresArgs(['--secrets-dir-env', 'SECRETS_DIR', ...argv, '--', 'node'])).toMatchObject({ secrets });
  });

  it('needs --secrets-dir-env', () => {
    expect(() => parseWithPostgresArgs(['--secret', secretName(), '--', 'node'])).toThrow(
      `with-postgres: --secret needs --secrets-dir-env\n${WITH_POSTGRES_USAGE}`,
    );
  });

  it.each([
    ['absolute', () => join('/', secretName())],
    ['above the folder', () => join('..', secretName())],
    ['the folder itself', () => '.'],
  ])('refuses a path %s', (_kind, path) => {
    const secret = path();
    expect(() => parseWithPostgresArgs(['--secrets-dir-env', 'SECRETS_DIR', '--secret', secret, '--', 'node'])).toThrow(
      `with-postgres: --secret ${secret} must be a path inside the secrets folder\n${WITH_POSTGRES_USAGE}`,
    );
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

  it('writes a new random secret in each named file, readable only by its owner, and removes them afterwards', async () => {
    const secrets = [secretName(), secretName()];
    let seen = '';
    const values = await withSecretsDir(
      randomUUID(),
      async (dir) => {
        seen = dir;
        return Promise.all(
          secrets.map(async (secret) => {
            const file = join(dir, secret);
            expect(statSync(file).mode & 0o777).toBe(0o600);
            expect(statSync(dirname(file)).mode & 0o777).toBe(0o700);
            return readFile(file, 'utf8');
          }),
        );
      },
      secrets,
    );
    // Each holds at least the 32 bytes a signing key needs, and no two are the same
    for (const value of values) expect(Buffer.from(value, 'base64url').length).toBeGreaterThanOrEqual(32);
    expect(new Set(values).size).toBe(secrets.length);
    expect(existsSync(seen)).toBe(false);
  });

  it('refuses a secret named twice rather than replacing it', async () => {
    const secret = secretName();
    await expect(withSecretsDir(randomUUID(), async () => 0, [secret, secret])).rejects.toMatchObject({ code: 'EEXIST' });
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
