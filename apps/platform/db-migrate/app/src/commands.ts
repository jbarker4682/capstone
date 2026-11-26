import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chatDomain } from 'platform-shared-chat-data';
import { finDomain } from 'platform-shared-fin-data';
import {
  groupsOf,
  iamDomain,
  orchestrationsOf,
  orderDomains,
  REQUIRED_EXTENSIONS,
  SYSTEM_DB_MIGRATE_USER_ID,
  type DomainDescriptor,
  type Orchestration,
} from 'platform-shared-iam-data';
import { bootstrapTenant, createDatabase, DB_MIGRATOR_BASE, dropTenant, loginBases, loginName, migrate } from 'platform-shared-postgres';
import type { JobSecrets } from './login-secrets.ts';

/** The app id every row this job writes records (iam.apps). */
export const APP_ID = 'platform-db-migrate-app';

/** Every domain the job installs, in dependency order; the build, the job, and its tests all read this one list. */
export const REGISTERED_DOMAINS: readonly DomainDescriptor[] = orderDomains([iamDomain, finDomain, chatDomain]);

/** Every group role a tenant gets a login for, derived from the registered domains' table grants. */
export const TENANT_GROUPS: readonly string[] = groupsOf(REGISTERED_DOMAINS);

/** The sets of domains whose writes one unit of work joins; each gets an orchestrator (ADR 0070). */
export const ORCHESTRATED_DOMAIN_SETS: readonly (readonly string[])[] = [[chatDomain.name, finDomain.name]];

/** Every orchestrator a tenant gets: its group and login, and the domains' writer groups it may switch to. */
export const TENANT_ORCHESTRATIONS: readonly Orchestration[] = orchestrationsOf(REGISTERED_DOMAINS, ORCHESTRATED_DOMAIN_SETS);

/** Each tenant login's base: the migrator's, then one per group, then one per orchestrator (ADR 0070). */
export const TENANT_LOGINS: readonly string[] = loginBases([...TENANT_GROUPS, ...TENANT_ORCHESTRATIONS.map(({ group }) => group)]);

/** Applied in this order: derived from `dependsOn` on each domain descriptor (`iam` first, data-model.md). */
export const DOMAINS: readonly string[] = REGISTERED_DOMAINS.map((domain) => domain.name);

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

/**
 * The admin URL with the tenant's database and its login for `base`, no password; query parameters such as `sslmode`
 * and `sslrootcert` are kept (spec 013 phase 2 plan P4).
 */
export function loginUrl(adminUrl: string, tenant: string, base: string): string {
  const url = new URL(adminUrl);
  url.username = loginName(tenant, base);
  url.password = '';
  url.pathname = `/${tenant}`;
  return url.href;
}

/** The admin URL with the tenant's database and its migrator login, no password (contracts/cli.md `install`). */
export function migratorUrl(adminUrl: string, tenant: string): string {
  return loginUrl(adminUrl, tenant, DB_MIGRATOR_BASE);
}

export interface BootstrapInput {
  adminUrl: string;
  tenant: string;
  secrets: JobSecrets;
}

/** Each login's password, by login base, for `bootstrapTenant`. */
async function loginPasswords(secrets: JobSecrets): Promise<Record<string, string>> {
  const passwords: Record<string, string> = {};
  for (const base of TENANT_LOGINS) passwords[base] = await secrets.login(base);
  return passwords;
}

export async function runBootstrap({ adminUrl, tenant, secrets }: BootstrapInput): Promise<'created' | 'exists'> {
  const logins = await loginPasswords(secrets);
  const { created } = await bootstrapTenant(
    { url: adminUrl, password: await secrets.admin() },
    { tenant, groups: TENANT_GROUPS, orchestrations: TENANT_ORCHESTRATIONS, logins },
  );
  return created ? 'created' : 'exists';
}

/**
 * The demo's go-live, a UTC date (docs/glossary.md "Go-live"): from this day `recreate` is refused, since a live
 * tenant's data is never destroyed, and a schema change is a new migration (tools-schema README). If go-live moves,
 * this constant moves with it (#254).
 */
export const GO_LIVE_DATE = '2026-12-01';

export const GO_LIVE_REFUSAL = `recreate is refused from go-live (${GO_LIVE_DATE}): a live tenant's data is never destroyed; change the schema with a new migration`;

/** Whether `now`'s UTC date is before go-live. */
export function beforeGoLive(now: Date): boolean {
  return now.toISOString().slice(0, 10) < GO_LIVE_DATE;
}

export interface DropInput {
  adminUrl: string;
  tenant: string;
  secrets: JobSecrets;
  now: Date;
}

export interface Dropped {
  /** Whether there was a database to drop. */
  database: boolean;
  /** Every login dropped, in name order. */
  logins: string[];
}

/** `recreate`'s first step: refused from go-live; else drops the tenant's database and its logins as the admin. */
export async function runDrop({ adminUrl, tenant, secrets, now }: DropInput): Promise<Dropped> {
  if (!beforeGoLive(now)) throw new Error(GO_LIVE_REFUSAL);
  return dropTenant({ url: adminUrl, password: await secrets.admin() }, tenant);
}

/** The line `recreate` prints for its drop. */
export function droppedMessage(tenant: string, { database, logins }: Dropped): string {
  if (!database) return `no database ${tenant} to drop`;
  return `dropped database ${tenant} and ${logins.length} logins${logins.length > 0 ? `: ${logins.join(', ')}` : ''}`;
}

export interface MigrateInput {
  migratorUrl: string;
  secrets: JobSecrets;
  /** Holds one folder per domain: `migrations/<domain>` beside main.js. */
  migrationsDir: string;
  appVersion: string;
  traceId: string;
}

/** Applies every domain's migrations as the migration job's system user; returns the files applied, in order. */
export async function runMigrate(input: MigrateInput): Promise<string[]> {
  const database = createDatabase({ url: input.migratorUrl, password: await input.secrets.login(DB_MIGRATOR_BASE) });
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
