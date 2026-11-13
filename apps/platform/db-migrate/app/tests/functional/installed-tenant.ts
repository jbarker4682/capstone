import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { finDomain } from 'platform-shared-fin-data';
import {
  groupsOf,
  iamDomain,
  orderDomains,
  REQUIRED_EXTENSIONS,
  SYSTEM_DB_MIGRATE_USER_ID,
  type DomainDescriptor,
} from 'platform-shared-iam-data';
import { bootstrapTenant, createDatabase, migrate, type Database } from 'platform-shared-postgres';
import { createTestTenant, type TenantLogin, type TestTenant } from 'tools-test-isolated/postgres';
import { APP_ID, runMigrate } from '../../src/commands.ts';

// Tenants get random names so test files can run in parallel; bootstrap is bootstrapTenant with the injected domains' groups.

export const APP_VERSION = '2026.11.3+abc1234';

/** A W3C trace id for a migrate step run outside the job (the job takes its run's from its root span). */
export function newTraceId(): string {
  return randomBytes(16).toString('hex');
}

export const INSTALLED_DOMAINS: readonly DomainDescriptor[] = orderDomains([iamDomain, finDomain]);

export interface Installed {
  readonly tenant: TestTenant;
  readonly secretsDir: string;
}

let migrationsDir: Promise<string> | undefined;
const installed: Installed[] = [];
const databases: Database[] = [];
const tempDirs: string[] = [];

export function login(tenant: TestTenant, suffix: string): TenantLogin {
  const found = tenant.logins[suffix];
  if (found === undefined) throw new Error(`the test tenant has no ${suffix} login`);
  return found;
}

/** A database for `config`, closed by `cleanUp`. */
export function open(config: TenantLogin): Database {
  const database = createDatabase(config);
  databases.push(database);
  return database;
}

// The job reads migrations/<domain> beside main.js; the source folders stand in for the build output's copies.
// Made once per test file; the promise is kept, so two runs started together share one folder.
async function makeMigrations(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'db-migrate-migrations-'));
  for (const domain of INSTALLED_DOMAINS) {
    await symlink(domain.migrations, join(dir, domain.name));
  }
  return dir;
}

function migrations(): Promise<string> {
  migrationsDir ??= makeMigrations();
  return migrationsDir;
}

// The job reads <SECRETS_DIR>/<tenant>/<login>; the test tenant keeps its password files in one folder of its own
export async function newTenant(domains: readonly DomainDescriptor[] = INSTALLED_DOMAINS): Promise<Installed> {
  const tenant = await createTestTenant({ groups: groupsOf(domains), bootstrap: bootstrapTenant });
  const secretsDir = await mkdtemp(join(tmpdir(), 'db-migrate-install-'));
  await symlink(dirname(login(tenant, 'migrator').passwordFile), join(secretsDir, tenant.name));
  const entry = { tenant, secretsDir };
  installed.push(entry);
  return entry;
}

/** Runs the job's migrate step for the tenant; returns the files it applied. */
export async function migrateTenant({ tenant, secretsDir }: Installed, traceId = newTraceId()): Promise<string[]> {
  return runMigrate({
    migratorUrl: login(tenant, 'migrator').url,
    tenant: tenant.name,
    secretsDir,
    migrationsDir: await migrations(),
    appVersion: APP_VERSION,
    traceId,
  });
}

/**
 * Creates a temporary folder registered for removal in `cleanUp`, and symlinks the given migration files from
 * `sourceDir` into it so `migrate()` can apply `0000` first and `0001` after rows are inserted.
 */
export async function stageMigrations(sourceDir: string, files: readonly string[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'db-migrate-fixture-'));
  tempDirs.push(dir);
  await mkdir(dir, { recursive: true });
  for (const file of files) {
    await symlink(join(sourceDir, file), join(dir, file));
  }
  return dir;
}

/**
 * Applies a fixture domain's staged migration folder to an installed tenant using the same migrator login, identity,
 * and `REQUIRED_EXTENSIONS` that `runMigrate` uses, without widening production `DOMAINS` in `src/commands.ts`.
 */
export async function migrateFixtureDomain(
  { tenant }: Installed,
  domain: string,
  folder: string,
  traceId = newTraceId(),
): Promise<string[]> {
  const database = open(login(tenant, 'migrator'));
  const report = await migrate(database, {
    folder,
    domain,
    identity: {
      userId: SYSTEM_DB_MIGRATE_USER_ID,
      appId: APP_ID,
      appVersion: APP_VERSION,
      traceId,
    },
    extensions: REQUIRED_EXTENSIONS,
  });
  return report.applied.map((file) => `${domain}/${file}`);
}

/** Closes every opened database, drops every tenant, and removes the temporary folders; for `afterAll`. */
export async function cleanUp(): Promise<void> {
  await Promise.all(databases.map((database) => database.close()));
  for (const { tenant, secretsDir } of installed) {
    await tenant.drop();
    await rm(secretsDir, { recursive: true, force: true });
  }
  for (const dir of tempDirs) {
    await rm(dir, { recursive: true, force: true });
  }
  if (migrationsDir !== undefined) await rm(await migrationsDir, { recursive: true, force: true });
}
