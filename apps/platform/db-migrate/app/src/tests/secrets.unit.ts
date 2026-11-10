import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loginPasswordFile, readLoginPasswords, secretsInit } from '../secrets.ts';

const LOGINS = ['migrator', 'fin_writer'];
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'db-migrate-secrets-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('secretsInit', () => {
  it('writes the admin and every login password, mode 0600, naming only the files', async () => {
    const written = await secretsInit(dir, 'acme', LOGINS);
    expect(written).toEqual(['admin', join('acme', 'migrator'), join('acme', 'fin_writer')]);
    for (const file of written) {
      expect(statSync(join(dir, file)).mode & 0o777).toBe(0o600);
      // 32 random bytes in base64url
      expect(readFileSync(join(dir, file), 'utf8')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });

  it('never overwrites an existing file', async () => {
    writeFileSync(join(dir, 'admin'), 'kept');
    await secretsInit(dir, 'acme', LOGINS);
    const first = readFileSync(join(dir, 'acme', 'migrator'), 'utf8');
    expect(await secretsInit(dir, 'acme', LOGINS)).toEqual([]);
    expect(readFileSync(join(dir, 'admin'), 'utf8')).toBe('kept');
    expect(readFileSync(join(dir, 'acme', 'migrator'), 'utf8')).toBe(first);
  });

  it.each([['../outside'], ['Acme'], ['pg_acme']])('refuses the tenant %j before writing anything', async (tenant) => {
    await expect(secretsInit(dir, tenant, LOGINS)).rejects.toThrow('tenant must be');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('refuses a password path outside SECRETS_DIR', async () => {
    await expect(secretsInit(dir, 'acme', ['../../escape'])).rejects.toThrow('would leave SECRETS_DIR');
  });
});

describe('readLoginPasswords', () => {
  it('reads each login, dropping one trailing newline', async () => {
    await secretsInit(dir, 'acme', LOGINS);
    writeFileSync(loginPasswordFile(dir, 'acme', 'fin_writer'), 'pa ss\n');
    const passwords = await readLoginPasswords(dir, 'acme', LOGINS);
    expect(passwords['fin_writer']).toBe('pa ss');
    expect(passwords['migrator']).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('names a missing file, never a value', async () => {
    await expect(readLoginPasswords(dir, 'acme', LOGINS)).rejects.toThrow(join('acme', 'migrator'));
  });
});
