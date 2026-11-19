import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { inject } from 'vitest';
import { ADMIN_URL_KEY } from './provided.ts';
import { MISSING_DATABASE_OPTION } from './test-database.ts';
import { loginUrl, type TenantLogin } from './test-tenant.ts';

export interface RdsLikeAdmin extends TenantLogin {
  /** The login's name; `url` connects as it to the run's admin database. */
  readonly name: string;
  /** Removes the databases the login owns, their `<database>_*` logins, the login, and its password file. */
  drop(): Promise<void>;
}

// The server-wide group every tenant's migrator login belongs to (spec 011 contracts/roles.md, ADR 0070). Typed here,
// not taken from platform-shared-postgres's DB_MIGRATOR_GROUP, because a tool project cannot import a platform library
const MIGRATOR_GROUP = 'db_mgrtr_grp';

const ROLE_NAME = /^[a-z][a-z0-9_]*$/;

/** A login name no other test file or run uses; only [a-z0-9_], so it needs no quoting in SQL. */
export function rdsLikeAdminName(): string {
  return `t_rds_${randomBytes(5).toString('hex')}`;
}

/**
 * The DDL that makes `name` an admin like RDS's master user (rds_superuser): CREATEDB and CREATEROLE but not a
 * superuser, holding ADMIN on the server's group roles as it would after creating them. Role DDL takes no parameters,
 * so every name is checked here and the password comes in already quoted by the driver.
 */
export function rdsLikeAdminDdl(options: { name: string; groups: readonly string[]; passwordLiteral: string }): string[] {
  for (const role of [options.name, ...options.groups]) {
    if (!ROLE_NAME.test(role)) throw new Error(`not a plain role name: ${role}`);
  }
  return [
    `CREATE ROLE ${options.name} LOGIN NOSUPERUSER CREATEDB CREATEROLE PASSWORD ${options.passwordLiteral}`,
    // PostgreSQL 16+ would otherwise grant each role it creates back to it; RDS's master user starts without that
    `ALTER ROLE ${options.name} SET createrole_self_grant = ''`,
    ...[MIGRATOR_GROUP, ...options.groups].map((group) => `GRANT ${group} TO ${options.name} WITH ADMIN OPTION`),
  ];
}

async function asSuperuser<T>(adminUrl: string, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

// Names read back from the catalog are quoted by the driver; DROP takes no parameters
async function dropOwned(client: Client, name: string): Promise<void> {
  const owned = await client.query<{ datname: string }>(
    'SELECT datname FROM pg_database WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = $1)',
    [name],
  );
  for (const { datname } of owned.rows) {
    await client.query(`DROP DATABASE IF EXISTS ${client.escapeIdentifier(datname)} WITH (FORCE)`);
    const logins = await client.query<{ rolname: string }>('SELECT rolname FROM pg_roles WHERE starts_with(rolname, $1)', [
      `${datname}_`,
    ]);
    for (const { rolname } of logins.rows) await client.query(`DROP ROLE IF EXISTS ${client.escapeIdentifier(rolname)}`);
  }
  await client.query(`DROP ROLE IF EXISTS ${client.escapeIdentifier(name)}`);
}

/**
 * Creates, in the run's PostgreSQL container, a login like RDS's master user, for tests of code that must work
 * without a superuser (spec 013 FR-014). `groups` must already exist. `password` is random unless given (e.g. the
 * admin password a job's `secrets-init` wrote).
 */
export async function createRdsLikeAdmin(options: { groups: readonly string[]; password?: string }): Promise<RdsLikeAdmin> {
  const adminUrl = inject(ADMIN_URL_KEY);
  if (!adminUrl) throw new Error(MISSING_DATABASE_OPTION);
  const name = rdsLikeAdminName();
  const password = options.password ?? randomBytes(18).toString('base64url');
  const folder = await mkdtemp(join(tmpdir(), `${name}-`));
  const passwordFile = join(folder, 'password');
  const drop = async () => {
    try {
      await asSuperuser(adminUrl, (client) => dropOwned(client, name));
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  };
  try {
    await writeFile(passwordFile, password, { mode: 0o600 });
    await asSuperuser(adminUrl, async (client) => {
      for (const statement of rdsLikeAdminDdl({ name, groups: options.groups, passwordLiteral: client.escapeLiteral(password) })) {
        await client.query(statement);
      }
    });
    return { name, url: loginUrl(adminUrl, new URL(adminUrl).pathname.slice(1), name), passwordFile, drop };
  } catch (error) {
    await drop();
    throw error;
  }
}
