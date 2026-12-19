import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MigrationError } from './errors.ts';

export interface MigrationFile {
  readonly fileName: string;
  readonly version: number;
  readonly name: string;
  readonly content: string;
  /** SHA-256 hex of the content, recorded when applied (data-model.md). */
  readonly checksum: string;
}

/** A row of `schema_migrations`. */
export interface AppliedMigration {
  readonly version: number;
  readonly name: string;
  readonly checksum: string;
}

const FILE_NAME = /^(\d{4})_([a-z0-9]+(?:_[a-z0-9]+)*)\.sql$/;

function fileNameOf(migration: { version: number; name: string }): string {
  return `${String(migration.version).padStart(4, '0')}_${migration.name}.sql`;
}

/** Parses `<version>_<name>.sql` entries, ignoring other files, sorted by version. */
export function parseMigrations(entries: readonly { fileName: string; content: string }[]): MigrationFile[] {
  const files: MigrationFile[] = [];
  const versions = new Set<number>();
  for (const { fileName, content } of entries) {
    if (!fileName.endsWith('.sql')) {continue;}
    const match = FILE_NAME.exec(fileName);
    if (!match?.[1] || !match[2]) {
      throw new MigrationError(`${fileName} is not named <4-digit version>_<lowercase_words>.sql`, '', fileName);
    }
    const version = Number(match[1]);
    if (versions.has(version)) {
      throw new MigrationError(`${fileName} repeats version ${match[1]}`, '', fileName);
    }
    versions.add(version);
    const checksum = createHash('sha256').update(content).digest('hex');
    files.push({ fileName, version, name: match[2], content, checksum });
  }
  return files.sort((a, b) => a.version - b.version);
}

/** Reads and parses the consumer's migration folder (FR-017). */
export async function readMigrations(folder: string): Promise<MigrationFile[]> {
  // Only .sql files are read; parseMigrations ignores everything else anyway
  const fileNames = (await readdir(folder)).filter((fileName) => fileName.endsWith('.sql'));
  const entries = await Promise.all(
    fileNames.map(async (fileName) => ({ fileName, content: await readFile(join(folder, fileName), 'utf8') })),
  );
  return parseMigrations(entries);
}

/** The files still to apply; throws when the recorded history doesn't match the folder (FR-015). */
export function compareHistory(
  files: readonly MigrationFile[],
  applied: readonly AppliedMigration[],
): MigrationFile[] {
  const byVersion = new Map(files.map((file) => [file.version, file]));
  for (const row of applied) {
    const file = byVersion.get(row.version);
    if (!file) {
      throw new MigrationError(`${fileNameOf(row)} was applied but is no longer in the folder`, '', fileNameOf(row));
    }
    if (file.checksum !== row.checksum) {
      throw new MigrationError(`${file.fileName} changed after it was applied`, '', file.fileName);
    }
  }
  const appliedVersions = new Set(applied.map((row) => row.version));
  const pending = files.filter((file) => !appliedVersions.has(file.version));
  const highestApplied = Math.max(0, ...appliedVersions);
  // Forward only: a file older than what is applied would run out of order (critique R1-C3)
  const older = pending.find((file) => file.version < highestApplied);
  if (older) {
    throw new MigrationError(
      `${older.fileName} is older than migrations already applied; add it with a new version`,
      '',
      older.fileName,
    );
  }
  return pending;
}
