import { randomBytes } from 'node:crypto';
import { ROLE_KEYS, roleAccessOf } from 'platform-shared-fin-data';
import { createMemorySecretSource } from 'platform-shared-secrets';
import { TENANT_LOGINS } from '../commands.ts';
import { jobSecrets, LOGIN_PASSWORD_SECRETS } from '../login-secrets.ts';

describe('LOGIN_PASSWORD_SECRETS', () => {
  it('names a secret for exactly the logins a tenant gets', () => {
    expect(Object.keys(LOGIN_PASSWORD_SECRETS).sort()).toEqual([...TENANT_LOGINS].sort());
  });

  it('gives every login its own setting and its own default secret', () => {
    const settings = Object.values(LOGIN_PASSWORD_SECRETS);
    expect(new Set(settings.map(({ name }) => name)).size).toBe(settings.length);
    expect(new Set(settings.map((setting) => setting.default)).size).toBe(settings.length);
  });

  // The job creates and sets every login a role reads through, so a role declared in fin never lacks its pool's password
  it.each(ROLE_KEYS)('names a secret for the login %s reads through', (role) => {
    expect(Object.keys(LOGIN_PASSWORD_SECRETS)).toContain(roleAccessOf(role)?.readLogin);
  });
});

describe('jobSecrets', () => {
  const base = `login_${randomBytes(3).toString('hex')}`;
  const names = { admin: `admin-${randomBytes(3).toString('hex')}`, logins: { [base]: `login-${randomBytes(3).toString('hex')}` } };
  const values = { [names.admin]: randomBytes(12).toString('base64url'), [names.logins[base] ?? '']: randomBytes(12).toString('base64url') };

  it('reads the admin and each login password from the secret source by name', async () => {
    const secrets = jobSecrets(createMemorySecretSource(values), names);
    await expect(secrets.admin()).resolves.toBe(values[names.admin]);
    await expect(secrets.login(base)).resolves.toBe(values[names.logins[base] ?? '']);
  });

  it('refuses a login no secret is named for', async () => {
    await expect(jobSecrets(createMemorySecretSource(values), names).login('unnamed')).rejects.toThrow('no secret is named for login unnamed');
  });
});
