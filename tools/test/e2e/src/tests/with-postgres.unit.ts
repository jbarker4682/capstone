import { randomUUID } from 'node:crypto';
import { childEnv, parseWithPostgresArgs, WITH_POSTGRES_USAGE } from '../with-postgres.ts';

// A generated variable name, as the apps' secret-name settings name their secrets
const secretName = () => `S_${randomUUID().slice(0, 8).toUpperCase()}`;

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

describe('--url-env, --base-url-env, --admin-password-env and --secret-env', () => {
  it('names the variables that carry the URL, the admin password and each secret', () => {
    const secrets = [secretName(), secretName()];
    const argv = ['--url-env', 'ADMIN_DATABASE_URL', '--admin-password-env', 'ADMIN_PASSWORD', ...secrets.flatMap((name) => ['--secret-env', name]), '--', 'node'];
    expect(parseWithPostgresArgs(argv)).toEqual({ urlEnv: 'ADMIN_DATABASE_URL', adminPasswordEnv: 'ADMIN_PASSWORD', secretEnvs: secrets, command: ['node'] });
  });

  it('names the variable that carries the URL with no login', () => {
    const argv = ['--url-env', 'ADMIN_DATABASE_URL', '--base-url-env', 'DATABASE_URL', '--', 'node'];
    expect(parseWithPostgresArgs(argv)).toEqual({ urlEnv: 'ADMIN_DATABASE_URL', baseUrlEnv: 'DATABASE_URL', command: ['node'] });
  });

  it.each([
    ['--url-env', 'admin_url'],
    ['--url-env', '1X'],
    ['--base-url-env', 'database_url'],
    ['--admin-password-env', 'ADMIN-PASSWORD'],
    ['--secret-env', 'fin_reader'],
  ])('refuses %s %s with the usage', (option, value) => {
    expect(() => parseWithPostgresArgs([option, value, '--', 'node'])).toThrow(WITH_POSTGRES_USAGE);
  });

  it('refuses a variable named twice, so no secret replaces another', () => {
    const name = secretName();
    expect(() => parseWithPostgresArgs(['--secret-env', name, '--secret-env', name, '--', 'node'])).toThrow(`with-postgres: ${name} is named twice`);
    expect(() => parseWithPostgresArgs(['--admin-password-env', name, '--secret-env', name, '--', 'node'])).toThrow(`with-postgres: ${name} is named twice`);
  });

  it.each([
    ['--url-env', 'the URL'],
    ['--admin-password-env', 'the admin password'],
    ['--secret-env', 'a secret'],
  ])('refuses --base-url-env naming the same variable as %s (%s)', (option) => {
    const name = secretName();
    expect(() => parseWithPostgresArgs([option, name, '--base-url-env', name, '--', 'node'])).toThrow(`with-postgres: ${name} is named twice`);
  });

  it('refuses --base-url-env naming the default URL variable', () => {
    expect(() => parseWithPostgresArgs(['--base-url-env', 'DATABASE_URL', '--', 'node'])).toThrow('with-postgres: DATABASE_URL is named twice');
  });
});

describe('childEnv', () => {
  const url = `postgres://test:${randomUUID()}@localhost:5432/test`;
  const password = new URL(url).password;

  it('hands over the URL as it is when no secret is asked for', () => {
    expect(childEnv({ urlEnv: 'DATABASE_URL' }, url, password)).toEqual({ DATABASE_URL: url });
  });

  it('leaves the password out of the URL and puts it in the admin variable, read through the env secret source', () => {
    const env = childEnv({ urlEnv: 'ADMIN_DATABASE_URL', adminPasswordEnv: 'ADMIN_PASSWORD' }, url, password);
    expect(env).toEqual({ SECRET_SOURCE: 'env', ADMIN_DATABASE_URL: url.replace(`:${password}@`, '@'), ADMIN_PASSWORD: password });
  });

  it('gives each secret variable a new random value of at least 32 bytes, no two the same', () => {
    const secrets = [secretName(), secretName(), secretName()];
    const env = childEnv({ urlEnv: 'DATABASE_URL', secretEnvs: secrets }, url, password);
    const values = secrets.map((name) => env[name] ?? '');
    for (const value of values) {expect(Buffer.from(value, 'base64url').length).toBeGreaterThanOrEqual(32);}
    expect(new Set(values).size).toBe(secrets.length);
    expect(env['SECRET_SOURCE']).toBe('env');
    expect(childEnv({ urlEnv: 'DATABASE_URL', secretEnvs: secrets }, url, password)[secrets[0] ?? '']).not.toBe(env[secrets[0] ?? '']);
  });

  describe('--base-url-env', () => {
    const login = `${new URL(url).username}:${password}@`;
    const noLogin = url.replace(login, '');

    it('adds the URL with no username and no password when no secret is asked for', () => {
      expect(childEnv({ urlEnv: 'ADMIN_DATABASE_URL', baseUrlEnv: 'DATABASE_URL' }, url, password)).toEqual({ ADMIN_DATABASE_URL: url, DATABASE_URL: noLogin });
    });

    it('adds the URL with no username and no password beside the admin password and the secrets', () => {
      const secret = secretName();
      const env = childEnv({ urlEnv: 'ADMIN_DATABASE_URL', baseUrlEnv: 'DATABASE_URL', adminPasswordEnv: 'ADMIN_PASSWORD', secretEnvs: [secret] }, url, password);
      expect(env).toEqual({
        SECRET_SOURCE: 'env',
        [secret]: expect.any(String),
        ADMIN_DATABASE_URL: url.replace(`:${password}@`, '@'),
        ADMIN_PASSWORD: password,
        DATABASE_URL: noLogin,
      });
    });
  });
});
