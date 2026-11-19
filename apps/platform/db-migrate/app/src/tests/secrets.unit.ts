import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIN_WRITER } from 'platform-shared-fin-data';
import { baseOfGroup, DB_MIGRATOR_BASE, loginSuffix } from 'platform-shared-postgres';
import { loginPasswordFile, readLoginPasswords, secretsInit } from '../secrets.ts';

const WRITER = baseOfGroup(FIN_WRITER);
const LOGINS = [DB_MIGRATOR_BASE, WRITER];
let dir: string;

// A tenant login's password file, relative to SECRETS_DIR: named like the login without its tenant (ADR 0070)
function loginFile(base: string): string {
  return join('acme', loginSuffix(base));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'db-migrate-secrets-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('secretsInit', () => {
  it('writes the admin and every login password, mode 0600, naming only the files', async () => {
    const written = await secretsInit(dir, 'acme', LOGINS);
    expect(written).toEqual(['admin', loginFile(DB_MIGRATOR_BASE), loginFile(WRITER)]);
    for (const file of written) {
      expect(statSync(join(dir, file)).mode & 0o777).toBe(0o600);
      // 32 random bytes in base64url
      expect(readFileSync(join(dir, file), 'utf8')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });

  it('never overwrites an existing file', async () => {
    writeFileSync(join(dir, 'admin'), 'kept');
    await secretsInit(dir, 'acme', LOGINS);
    const first = readFileSync(join(dir, loginFile(DB_MIGRATOR_BASE)), 'utf8');
    expect(await secretsInit(dir, 'acme', LOGINS)).toEqual([]);
    expect(readFileSync(join(dir, 'admin'), 'utf8')).toBe('kept');
    expect(readFileSync(join(dir, loginFile(DB_MIGRATOR_BASE)), 'utf8')).toBe(first);
  });

  it.each([['../outside'], ['Acme'], ['pg']])('refuses the tenant %j before writing anything', async (tenant) => {
    await expect(secretsInit(dir, tenant, LOGINS)).rejects.toThrow('tenant must be');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('refuses a login base that is not one, so no path leaves SECRETS_DIR, before writing anything', async () => {
    await expect(secretsInit(dir, 'acme', ['../../escape'])).rejects.toThrow(TypeError);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('readLoginPasswords', () => {
  it('reads each login, by base, dropping one trailing newline', async () => {
    await secretsInit(dir, 'acme', LOGINS);
    writeFileSync(loginPasswordFile(dir, 'acme', WRITER), 'pa ss\n');
    const passwords = await readLoginPasswords(dir, 'acme', LOGINS);
    expect(passwords[WRITER]).toBe('pa ss');
    expect(passwords[DB_MIGRATOR_BASE]).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('names a missing file, never a value', async () => {
    await expect(readLoginPasswords(dir, 'acme', LOGINS)).rejects.toThrow(loginFile(DB_MIGRATOR_BASE));
  });
});
