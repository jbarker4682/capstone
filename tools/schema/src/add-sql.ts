import { spawn } from 'node:child_process';
import { access, copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { generateArgs, kitFailed, listSql, MIGRATIONS_FOLDER, type KitResult } from './drizzle-kit.ts';
import { NAME_RULE } from './name.ts';
import { formatRecord, readRecord, RECORD_FILE, sha256 } from './record.ts';
import { sqlProblems } from './sql-check.ts';
import { migrationFileProblems, type Io } from './sync.ts';

/** The library's test that applies a candidate migration after every earlier one (issue #140). */
export const CANDIDATE_TEST = 'tests/functional/migration-candidate.test.ts';

/** The variable that test reads: a folder holding the domain's migrations with the candidate as the last one. */
export const CANDIDATE_VARIABLE = 'SCHEMA_CANDIDATE_MIGRATIONS';

/**
 * Applies the migrations in `folder` to a throwaway tenant: the library's own functional Vitest run of its candidate
 * test, which bootstraps and migrates with the platform libraries a tool cannot import (AGENTS.md §1).
 */
export type ApplyRunner = (folder: string, cwd: string) => Promise<KitResult>;

export const runCandidateTest: ApplyRunner = (folder, cwd) =>
  new Promise((done) => {
    const child = spawn(join(cwd, 'node_modules/.bin/vitest'), ['run', '--config', 'vitest.functional.config.ts', CANDIDATE_TEST], {
      cwd,
      env: { ...process.env, [CANDIDATE_VARIABLE]: folder },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', (chunk: string) => {
        output += chunk;
      });
    }
    child.on('error', (error) => done({ code: 1, stderr: error.message }));
    child.on('close', (code) => done({ code: code ?? 1, stderr: output }));
  });

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** The next version, as migrate() and drizzle-kit number files: one past the last. */
function nextVersion(files: readonly string[]): string {
  const versions = files.map((file) => Number(file.slice(0, 4)));
  return String(versions.length === 0 ? 0 : Math.max(...versions) + 1).padStart(4, '0');
}

/**
 * Writes hand-written SQL (seed rows, backfills) as the next numbered migration, from a file (issue #140). Refused,
 * with nothing written, when the SQL does not parse, does what the generators do, or fails when applied after every
 * earlier migration in a throwaway database.
 */
export async function addSql(name: string, file: string, io: Io & { readonly apply: ApplyRunner }): Promise<number> {
  if (!NAME_RULE.test(name)) {
    io.err(`schema add-sql: --name ${name} must be lowercase words joined by underscores, e.g. seed_fin_categories`);
    return 2;
  }
  const migrations = join(io.cwd, MIGRATIONS_FOLDER);
  const record = await readRecord(migrations);
  const fileProblems = await migrationFileProblems(migrations, record.migrations);
  if (fileProblems.length > 0) {
    for (const problem of fileProblems) {io.err(`schema add-sql: ${problem}`);}
    return 1;
  }
  if (record.tables.length === 0) {
    io.err('schema add-sql: the domain has no migration yet; run schema sync first');
    return 1;
  }
  const sql = await readFile(resolve(io.cwd, file), 'utf8');
  const generated = {
    schemas: new Set(record.tables.map((table) => table.name.slice(0, table.name.indexOf('.')))),
    tables: new Set(record.tables.map((table) => table.name)),
  };
  const problems = await sqlProblems(sql, generated);
  if (problems.length > 0) {
    for (const problem of problems) {io.err(`schema add-sql: ${file}: ${problem}`);}
    return 1;
  }

  if (!(await exists(join(io.cwd, CANDIDATE_TEST)))) {
    io.err(`schema add-sql: ${CANDIDATE_TEST} is missing; it applies the SQL after every earlier migration`);
    return 1;
  }
  const files = await listSql(migrations);
  const candidate = await mkdtemp(join(tmpdir(), 'schema-add-sql-'));
  try {
    for (const existing of files) {await copyFile(join(migrations, existing), join(candidate, existing));}
    await writeFile(join(candidate, `${nextVersion(files)}_${name}.sql`), sql);
    const applied = await io.apply(candidate, io.cwd);
    if (applied.code !== 0) {
      io.err(applied.stderr.trim());
      io.err(`schema add-sql: ${file} failed when applied after every earlier migration; nothing was written`);
      return 1;
    }
  } finally {
    await rm(candidate, { recursive: true, force: true });
  }

  const before = new Set(files);
  const result = await io.kit(generateArgs(['--custom', '--name', name]), io.cwd);
  if (kitFailed(result)) {
    io.err(result.stderr.trim() === '' ? `schema add-sql: drizzle-kit exited with ${result.code}` : result.stderr.trim());
    return 1;
  }
  const added = (await listSql(migrations)).filter((existing) => !before.has(existing));
  const [written] = added;
  if (added.length !== 1 || written === undefined) {
    io.err(`schema add-sql: drizzle-kit wrote ${added.length} file(s): ${added.join(', ') || 'none'}`);
    return 1;
  }
  // The checked SQL replaces drizzle-kit's comment line, and tables.json records it, so sync accepts the file
  await writeFile(join(migrations, written), sql);
  const migrationsRecorded = [...record.migrations, { file: written, sha256: sha256(sql) }];
  await writeFile(join(migrations, RECORD_FILE), formatRecord({ ...record, migrations: migrationsRecorded }));
  io.out(`schema add-sql: wrote ${MIGRATIONS_FOLDER}/${written} from ${file}, and ${MIGRATIONS_FOLDER}/${RECORD_FILE}`);
  return 0;
}
