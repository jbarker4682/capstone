import { randomUUID } from 'node:crypto';
import { DEMO_PERSONA_LOGINS } from '../names.ts';
import {
  generatePassword,
  PASSWORD_CLASSES,
  PASSWORD_LENGTH,
  parseProvisionArgs,
  provisionDemoUsers,
  type UserDirectory,
} from '../provision-demo-users.ts';

// An in-memory pool: each username and its password (undefined until one is set), and every call made, in order
function memoryDirectory(initial: ReadonlyMap<string, string | undefined> = new Map()) {
  const users = new Map(initial);
  const calls: string[] = [];
  const directory: UserDirectory = {
    existing: () => {
      calls.push('existing');
      return Promise.resolve([...users.keys()]);
    },
    create: (login) => {
      calls.push(`create ${login}`);
      if (users.has(login)) {return Promise.reject(new Error(`${login} exists`));}
      users.set(login, undefined);
      return Promise.resolve();
    },
    setPermanentPassword: (login, password) => {
      calls.push(`set ${login}`);
      if (!users.has(login)) {return Promise.reject(new Error(`no user ${login}`));}
      users.set(login, password);
      return Promise.resolve();
    },
  };
  return { directory, users, calls };
}

const [firstLogin = '', ...otherLogins] = DEMO_PERSONA_LOGINS;

describe('provisionDemoUsers', () => {
  it('creates each missing persona with a permanent password and prints that password once', async () => {
    const { directory, users } = memoryDirectory();
    const lines = await provisionDemoUsers(directory, DEMO_PERSONA_LOGINS, { rotate: false, newPassword: generatePassword });
    expect([...users.keys()]).toEqual([...DEMO_PERSONA_LOGINS]);
    expect(lines).toEqual(DEMO_PERSONA_LOGINS.map((login) => `created ${login} ${users.get(login) ?? 'no password'}`));
    for (const password of users.values()) {
      expect(password).toBeDefined();
      expect(lines.filter((line) => line.includes(password ?? 'no password'))).toHaveLength(1);
    }
  });

  it('keeps a persona that exists and never touches its password', async () => {
    const kept = generatePassword();
    const { directory, users, calls } = memoryDirectory(new Map([[firstLogin, kept]]));
    const lines = await provisionDemoUsers(directory, DEMO_PERSONA_LOGINS, { rotate: false, newPassword: generatePassword });
    expect(lines[0]).toBe(`kept ${firstLogin}`);
    expect(lines.join('\n')).not.toContain(kept);
    expect(users.get(firstLogin)).toBe(kept);
    expect(calls.filter((call) => call.endsWith(` ${firstLogin}`))).toEqual([]);
    expect(lines.slice(1)).toEqual(otherLogins.map((login) => `created ${login} ${users.get(login) ?? 'no password'}`));
  });

  it('with rotate, sets a new password on a persona that exists, without creating it again', async () => {
    const old = generatePassword();
    const { directory, users, calls } = memoryDirectory(new Map([[firstLogin, old]]));
    const lines = await provisionDemoUsers(directory, DEMO_PERSONA_LOGINS, { rotate: true, newPassword: generatePassword });
    const rotated = users.get(firstLogin);
    expect(rotated).not.toBe(old);
    expect(lines[0]).toBe(`rotated ${firstLogin} ${rotated ?? 'no password'}`);
    expect(calls.filter((call) => call.endsWith(` ${firstLogin}`))).toEqual([`set ${firstLogin}`]);
  });

  it('lists the pool once, before any change', async () => {
    const { directory, calls } = memoryDirectory();
    await provisionDemoUsers(directory, DEMO_PERSONA_LOGINS, { rotate: false, newPassword: generatePassword });
    expect(calls.filter((call) => call === 'existing')).toHaveLength(1);
    expect(calls[0]).toBe('existing');
  });
});

describe('generatePassword', () => {
  const passwords = Array.from({ length: 50 }, generatePassword);
  const allowed = new Set(PASSWORD_CLASSES.join(''));

  it('has the set length and at least one character of each class, and only those characters', () => {
    for (const password of passwords) {
      expect(password).toHaveLength(PASSWORD_LENGTH);
      for (const characters of PASSWORD_CLASSES) {expect([...password].some((character) => characters.includes(character))).toBe(true);}
      expect([...password].filter((character) => !allowed.has(character))).toEqual([]);
    }
  });

  it('never gives the same password twice', () => {
    expect(new Set(passwords).size).toBe(passwords.length);
  });
});

describe('parseProvisionArgs', () => {
  const poolId = `pool-${randomUUID()}`;

  it.each([[[]], [['--user-pool-id', '']], [['--rotate']]])('refuses %j before any call to AWS', (args) => {
    expect(() => parseProvisionArgs(args)).toThrow('provision-demo-users: --user-pool-id <id> is required');
  });

  it('reads the pool id, and rotate only when it is given', () => {
    expect(parseProvisionArgs(['--user-pool-id', poolId])).toEqual({ userPoolId: poolId, rotate: false });
    expect(parseProvisionArgs(['--user-pool-id', poolId, '--rotate'])).toEqual({ userPoolId: poolId, rotate: true });
  });
});
