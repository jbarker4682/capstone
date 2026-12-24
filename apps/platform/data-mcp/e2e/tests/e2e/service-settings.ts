// The tenant the e2e target's setup steps install with the migration job, in the database with-postgres started
export const TENANT = 'e2e';
// Clear of the test CDN (4350) and the default 3000
export const PORT = 4360;

function fromEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined) {throw new Error(`${name} is not set; run the e2e target, which starts with-postgres`);}
  return value;
}

/**
 * The signing key the service checks requests against: the variable with-postgres filled, which the service reads
 * through the env secret source under its default secret name (ADR 0089).
 */
export function contextSecret(): Buffer {
  return Buffer.from(fromEnv('INTERNAL_CONTEXT_SECRET_CURRENT'), 'utf8');
}

/**
 * The data service's settings as production passes them (spec 012 T026): one URL with no password, naming the tenant's
 * database (the service sets the login); its password and signing key come from the secret source (ADR 0089).
 */
export function serviceSettings(): Readonly<Record<string, string>> {
  const url = new URL(fromEnv('ADMIN_DATABASE_URL'));
  url.pathname = `/${TENANT}`;
  return {
    DATABASE_URL: url.href,
    PORT: String(PORT),
  };
}
