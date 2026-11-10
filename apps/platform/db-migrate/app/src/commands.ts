import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { finDomain } from 'platform-shared-fin-data';
import { groupsOf, iamDomain, orderDomains, REQUIRED_EXTENSIONS, SYSTEM_DB_MIGRATE_USER_ID } from 'platform-shared-iam-data';
import { bootstrapTenant, createDatabase, migrate } from 'platform-shared-postgres';
import { adminPasswordFile, loginPasswordFile, MIGRATOR, readLoginPasswords } from './secrets.ts';

/** The app id every row this job writes records (iam.apps). */
export const APP_ID = 'platform-db-migrate-app';

const REGISTERED_DOMAINS = orderDomains([iamDomain, finDomain]);

/** Every group role a tenant gets a login for, derived from the registered domains' table grants. */
export const TENANT_GROUPS: readonly string[] = groupsOf(REGISTERED_DOMAINS);

/** Each tenant login's suffix: the migrator, then one per group. */
export const TENANT_LOGINS: readonly string[] = [MIGRATOR, ...TENANT_GROUPS];

/** Applied in this order: derived from `dependsOn` on each domain descriptor (`iam` first, data-model.md). */
export const DOMAINS: readonly string[] = REGISTERED_DOMAINS.map((domain) => domain.name);

/** A fresh W3C trace id for one run: 16 random bytes as 32 lowercase hex characters. */
export function newTraceId(): string {
  return randomBytes(16).toString('hex');
}

/**
 * The app version: `version` in the package.json beside main.js, which tools-build writes from the app's own, so the
 * version every row records is the one the build carries (contracts/cli.md).
 */
export async function readAppVersion(folder: string): Promise<string> {
  const manifest: unknown = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  if (typeof manifest === 'object' && manifest !== null && 'version' in manifest && typeof manifest.version === 'string') {
    return manifest.version;
  }
  throw new Error('the package.json beside main.js has no version');
}

/** The admin URL with the tenant's database and its migrator login, no password (contracts/cli.md `install`). */
export function migratorUrl(adminUrl: string, tenant: string): string {
  const url = new URL(adminUrl);
  url.username = `${tenant}_${MIGRATOR}`;
  url.password = '';
  url.pathname = `/${tenant}`;
  return url.href;
}

export interface BootstrapInput {
  adminUrl: string;
  tenant: string;
  secretsDir: string;
}

export async function runBootstrap({ adminUrl, tenant, secretsDir }: BootstrapInput): Promise<'created' | 'exists'> {
  const logins = await readLoginPasswords(secretsDir, tenant, TENANT_LOGINS);
  const { created } = await bootstrapTenant(
    { url: adminUrl, passwordFile: adminPasswordFile(secretsDir) },
    { tenant, groups: TENANT_GROUPS, logins },
  );
  return created ? 'created' : 'exists';
}

export interface MigrateInput {
  migratorUrl: string;
  tenant: string;
  secretsDir: string;
  /** Holds one folder per domain: `migrations/<domain>` beside main.js. */
  migrationsDir: string;
  appVersion: string;
  traceId: string;
}

/** Applies every domain's migrations as the migration job's system user; returns the files applied, in order. */
export async function runMigrate(input: MigrateInput): Promise<string[]> {
  const database = createDatabase({
    url: input.migratorUrl,
    passwordFile: loginPasswordFile(input.secretsDir, input.tenant, MIGRATOR),
  });
  const identity = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: APP_ID, appVersion: input.appVersion, traceId: input.traceId };
  const applied: string[] = [];
  try {
    for (const domain of DOMAINS) {
      const report = await migrate(database, { folder: join(input.migrationsDir, domain), domain, identity, extensions: REQUIRED_EXTENSIONS });
      applied.push(...report.applied.map((file) => `${domain}/${file}`));
    }
  } finally {
    await database.close();
  }
  return applied;
}
