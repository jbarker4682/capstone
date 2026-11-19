import { join } from 'node:path';

// The tenant the e2e target's setup steps install with the migration job, in the database with-postgres started
export const TENANT = 'e2e';
// Clear of the test CDN (4350) and the default 3000
export const PORT = 4360;

function fromEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`${name} is not set; run the e2e target, which starts with-postgres`);
  return value;
}

/** A file in this run's secrets folder for the tenant: a login's password (`<base>_lgn`) or the signing key. */
export function secretFile(name: string): string {
  return join(fromEnv('SECRETS_DIR'), TENANT, name);
}

/**
 * The data service's settings as production passes them (spec 012 T026, ADR 0043): one URL with no password, naming
 * the tenant's database (the service sets the login), and one file per secret.
 */
export function serviceSettings(): Readonly<Record<string, string>> {
  const url = new URL(fromEnv('ADMIN_DATABASE_URL'));
  url.pathname = `/${TENANT}`;
  return {
    DATABASE_URL: url.href,
    FIN_READER_PASSWORD_FILE: secretFile('fin_rdr_lgn'),
    INTERNAL_CONTEXT_SECRET_FILE: secretFile('internal_context'),
    PORT: String(PORT),
  };
}
