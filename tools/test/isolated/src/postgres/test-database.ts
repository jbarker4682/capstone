import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { inject } from 'vitest';
import { ADMIN_URL_KEY } from './provided.ts';

export interface TestDatabase {
  /** Connection URL of a new, empty database used only by this test file. */
  readonly url: string;
  /** Drops the database; call in afterAll. */
  drop(): Promise<void>;
}

export const MISSING_DATABASE_OPTION =
  "createTestDatabase needs createFunctionalTestConfig({ database: 'postgres' }) in the project's functional config";

/** A name no other test file or run uses; only [a-z0-9_], so it needs no quoting in SQL. */
export function testDatabaseName(): string {
  return `test_${randomBytes(6).toString('hex')}`;
}

/** The admin URL with its database replaced by `name`. */
export function databaseUrl(adminUrl: string, name: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.href;
}

async function asAdmin(adminUrl: string, statement: string): Promise<void> {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

/** Creates an empty database in the run's PostgreSQL container for one test file. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const adminUrl = inject(ADMIN_URL_KEY);
  if (!adminUrl) {throw new Error(MISSING_DATABASE_OPTION);}
  const name = testDatabaseName();
  // CREATE/DROP DATABASE take no parameters; the name is generated above, never caller input
  await asAdmin(adminUrl, `CREATE DATABASE ${name}`);
  return {
    url: databaseUrl(adminUrl, name),
    drop: () => asAdmin(adminUrl, `DROP DATABASE ${name} WITH (FORCE)`),
  };
}
