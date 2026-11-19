import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PgTable } from 'drizzle-orm/pg-core';
import { migrationSql } from 'tools-schema';
import { domainHelperObjects, helperObjects, requiredTables, type Domain } from '../../../src/helpers/index.ts';

/**
 * A generated domain's schema module, as a domain library's schema entry exports it: the schema, so drizzle-kit writes
 * CREATE SCHEMA, its tables by name, and the helper functions tools-schema calls. One module per domain, since
 * migrationSql makes one domain's migration.
 */
export function schemaModule(owner: Domain, tables: Readonly<Record<string, PgTable>>): Record<string, unknown> {
  return { [`${owner.name}Schema`]: owner.schema, ...tables, domainHelperObjects, helperObjects, requiredTables };
}

/** The module's first migration, as schema sync would write it, in a new folder the caller removes. */
export async function migrationFolder(owner: Domain, module: Readonly<Record<string, unknown>>): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), `iam-${owner.name}-`));
  await writeFile(join(folder, `0000_create_${owner.name}_tables.sql`), await migrationSql(module));
  return folder;
}
