import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { isTenantName, loginSuffix, TENANT_NAME_RULE } from 'platform-shared-postgres';

/** The admin login's password file, directly in SECRETS_DIR (contracts/cli.md). */
export const ADMIN_FILE = 'admin';

const SECRETS_DIR_LABEL = 'SECRETS_DIR';

// Every path is built from checked names, and checked again here, so no tenant can reach outside the folder
function inside(dir: string, ...parts: string[]): string {
  const root = resolve(dir);
  const path = resolve(root, ...parts);
  if (!path.startsWith(`${root}${sep}`)) throw new Error(`a secrets path would leave ${SECRETS_DIR_LABEL}`);
  return path;
}

function checkTenant(tenant: string): void {
  if (!isTenantName(tenant)) throw new Error(`tenant must be ${TENANT_NAME_RULE}`);
}

function isAlreadyThere(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}

/**
 * Writes a random password (32 bytes, base64url) for the admin and for each of the tenant's logins, by login base, that
 * has none, mode 0600. An existing file is never overwritten: `wx` fails instead, which also holds when two runs race.
 * Returns the files written, relative to `dir`; never a value.
 */
export async function secretsInit(dir: string, tenant: string, bases: readonly string[]): Promise<string[]> {
  checkTenant(tenant);
  // Every file is named before the folder is made, so a base that is not one leaves nothing behind
  const files = [inside(dir, ADMIN_FILE), ...bases.map((base) => loginPasswordFile(dir, tenant, base))];
  await mkdir(inside(dir, tenant), { recursive: true, mode: 0o700 });
  const written: string[] = [];
  for (const file of files) {
    try {
      await writeFile(file, randomBytes(32).toString('base64url'), { mode: 0o600, flag: 'wx' });
      written.push(relative(resolve(dir), file));
    } catch (error) {
      if (!isAlreadyThere(error)) throw error;
    }
  }
  return written;
}

/** The password files' paths a connection reads (`passwordFile`): the admin's, or one login's of a tenant. */
export function adminPasswordFile(dir: string): string {
  return inside(dir, ADMIN_FILE);
}

/** `<tenant>/<base>_lgn`: named like the login without its tenant, as the SSM parameter holding it is (ADR 0070). */
export function loginPasswordFile(dir: string, tenant: string, base: string): string {
  checkTenant(tenant);
  return inside(dir, tenant, loginSuffix(base));
}

/** Each login's password, by login base, for `bootstrapTenant`; one trailing newline is removed, as for `passwordFile`. */
export async function readLoginPasswords(dir: string, tenant: string, bases: readonly string[]): Promise<Record<string, string>> {
  const passwords: Record<string, string> = {};
  for (const base of bases) {
    const file = loginPasswordFile(dir, tenant, base);
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch {
      // The path is safe to name; the contents never are
      throw new Error(`the password file ${relative(resolve(dir), file)} in ${SECRETS_DIR_LABEL} could not be read; run secrets-init`);
    }
    passwords[base] = text.endsWith('\n') ? text.slice(0, -1) : text;
  }
  return passwords;
}
