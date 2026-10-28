import type { Database } from './database.ts';
import { MigrationError } from './errors.ts';
import { compareHistory, readMigrations, type AppliedMigration } from './migration-files.ts';
import { fileStatement, sql } from './sql.ts';

/** File names applied by this run, in order; empty means nothing was pending (FR-013). */
export interface MigrationReport {
  readonly applied: readonly string[];
}

function parseApplied(row: unknown): AppliedMigration {
  if (
    typeof row === 'object' &&
    row !== null &&
    'version' in row &&
    typeof row.version === 'number' &&
    'name' in row &&
    typeof row.name === 'string' &&
    'checksum' in row &&
    typeof row.checksum === 'string'
  ) {
    return { version: row.version, name: row.name, checksum: row.checksum };
  }
  throw new TypeError('schema_migrations row has an unexpected shape');
}

/** Applies pending `<version>_<name>.sql` files from `folder` in order (FR-012 to FR-017). */
export async function migrate(database: Database, options: { folder: string }): Promise<MigrationReport> {
  const files = await readMigrations(options.folder);
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY,
      name text NOT NULL,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const history = await database.query(sql`SELECT version, name, checksum FROM schema_migrations`, parseApplied);
  const pending = compareHistory(files, history);

  const applied: string[] = [];
  for (const file of pending) {
    try {
      // The file and its history row commit together, or neither does (FR-014)
      await database.transaction(async (tx) => {
        await tx.execute(fileStatement(file.content));
        await tx.execute(
          sql`INSERT INTO schema_migrations (version, name, checksum) VALUES (${file.version}, ${file.name}, ${file.checksum})`,
        );
      });
    } catch (error) {
      // The database reason is already redacted by the library's own errors
      const reason = error instanceof Error ? error.message : String(error);
      throw new MigrationError(`${file.fileName} failed: ${reason}`, '', file.fileName);
    }
    applied.push(file.fileName);
  }
  return { applied };
}
