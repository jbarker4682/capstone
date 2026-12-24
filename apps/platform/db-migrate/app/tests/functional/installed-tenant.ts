import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { groupsOf, REQUIRED_EXTENSIONS, SYSTEM_DB_MIGRATE_USER_ID, type DomainDescriptor } from 'platform-shared-iam-data';
import { AUDIT_READER, baseOfGroup, bootstrapTenant, createDatabase, DB_MIGRATOR_BASE, migrate, tenantRoleNames, type Database } from 'platform-shared-postgres';
import { createMemorySecretSource } from 'platform-shared-secrets';
import type { Env } from 'runtime-agnostic-shared-config';
import { createTestTenant, type TenantLogin, type TestTenant } from 'tools-test-isolated/postgres';
import { APP_ID, REGISTERED_DOMAINS, runMigrate, TENANT_ORCHESTRATIONS } from '../../src/commands.ts';
import { ADMIN_PASSWORD_SECRET, jobSecrets, LOGIN_PASSWORD_SECRETS, type JobSecrets } from '../../src/login-secrets.ts';

// Tenants get random names so test files can run in parallel; bootstrap is bootstrapTenant with the injected domains' groups.

export const APP_VERSION = '2026.11.3+abc1234';

/** The audit reader's login base (ADR 0070): the login these tests read the catalog and every row through. */
export const AUDITOR = baseOfGroup(AUDIT_READER);

/** A W3C trace id for a migrate step run outside the job (the job takes its run's from its root span). */
export function newTraceId(): string {
  return randomBytes(16).toString('hex');
}

// The domains the job registers, so these tests install exactly what the job installs
export const INSTALLED_DOMAINS: readonly DomainDescriptor[] = REGISTERED_DOMAINS;

// The files migrate() applies from a domain's folder: `<version>_<name>.sql` (platform-shared-postgres migration-files.ts)
const MIGRATION_FILE = /^\d+_.+\.sql$/;

/**
 * Every migration a fresh install applies, as `<domain>/<file>`: each installed domain's own folder, in domain order,
 * its files in version order, read from the folders the job applies, so a new migration or domain needs no test edit.
 */
export async function expectedMigrations(): Promise<string[]> {
  const applied: string[] = [];
  for (const domain of INSTALLED_DOMAINS) {
    const files = (await readdir(domain.migrations)).filter((name) => MIGRATION_FILE.test(name)).sort();
    applied.push(...files.map((file) => `${domain.name}/${file}`));
  }
  return applied;
}

export interface Installed {
  readonly tenant: TestTenant;
  /** The tenant's login passwords, as the job's steps read them. */
  readonly secrets: JobSecrets;
  /** The same passwords as a job run's settings: each secret-name setting and the secret it names (`SECRET_SOURCE=env`). */
  readonly secretEnv: Env;
}

/**
 * A job run's secret settings for these passwords (by login base) and the admin's: each secret-name setting points at a
 * generated name, and that name holds the password, as the env secret source reads it (ADR 0089). Bases the job has no
 * secret for (a fixture domain's) are left out.
 */
export function jobSecretEnv(passwords: Readonly<Record<string, string>>, admin?: string): Env {
  const run = randomBytes(4).toString('hex');
  const env: Record<string, string> = {};
  const add = (setting: string, password: string) => {
    const name = `TEST_${run}_${setting}`;
    env[setting] = name;
    env[name] = password;
  };
  for (const [base, password] of Object.entries(passwords)) {
    const setting = LOGIN_PASSWORD_SECRETS[base];
    if (setting !== undefined) {add(setting.name, password);}
  }
  if (admin !== undefined) {add(ADMIN_PASSWORD_SECRET.name, admin);}
  return env;
}

let migrationsDir: Promise<string> | undefined;
const installed: Installed[] = [];
const databases: Database[] = [];
const tempDirs: string[] = [];

/** The tenant's login for a base (`DB_MIGRATOR_BASE`, `baseOfGroup(FIN_WRITER)`). */
export function login(tenant: TestTenant, base: string): TenantLogin {
  const found = tenant.logins[base];
  if (found === undefined) {throw new Error(`the test tenant has no ${base} login`);}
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

// The job reads each login's password from the secret source; the test tenant's passwords are handed to it in memory.
// Every caller installs the registered domains or more, so each tenant gets the job's orchestrators, as an install does
export async function newTenant(domains: readonly DomainDescriptor[] = INSTALLED_DOMAINS): Promise<Installed> {
  const tenant = await createTestTenant({
    groups: groupsOf(domains),
    orchestrations: TENANT_ORCHESTRATIONS,
    bootstrap: bootstrapTenant,
    names: tenantRoleNames,
  });
  const passwords = Object.fromEntries(Object.entries(tenant.logins).map(([base, { password }]) => [base, password]));
  const byBase = Object.fromEntries(Object.keys(passwords).map((base) => [base, base]));
  const secrets = jobSecrets(createMemorySecretSource(passwords), { admin: ADMIN_PASSWORD_SECRET.name, logins: byBase });
  const entry = { tenant, secrets, secretEnv: jobSecretEnv(passwords) };
  installed.push(entry);
  return entry;
}

/** Runs the job's migrate step for the tenant; returns the files it applied. */
export async function migrateTenant({ tenant, secrets }: Installed, traceId = newTraceId()): Promise<string[]> {
  return runMigrate({
    migratorUrl: login(tenant, DB_MIGRATOR_BASE).url,
    secrets,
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
  const database = open(login(tenant, DB_MIGRATOR_BASE));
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
  for (const { tenant } of installed) {await tenant.drop();}
  for (const dir of tempDirs) {
    await rm(dir, { recursive: true, force: true });
  }
  if (migrationsDir !== undefined) {await rm(await migrationsDir, { recursive: true, force: true });}
}
