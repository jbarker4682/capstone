import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { SCHEMA_ENTRY } from './load-schema.ts';

/** Generated SQL, drizzle-kit's `meta/`, and `tables.json` live here, at the library root. */
export const MIGRATIONS_FOLDER = 'migrations';

export type KitResult = { readonly code: number; readonly stderr: string };

/**
 * Runs drizzle-kit with the given arguments in the library folder, never with a terminal: sync refuses beforehand
 * every change drizzle-kit would ask about (a table or column dropped and another created), so it has nothing to ask
 * (issue #140). Without a terminal its question would be an error, which `kitFailed` reports.
 */
export type KitRunner = (args: readonly string[], cwd: string) => Promise<KitResult>;

// drizzle-kit's package.json declares `bin: ./bin.cjs` but does not export it, so the bin is found next to the
// package's main entry and run with this Node, instead of relying on a shell shim.
const KIT_BIN = join(dirname(createRequire(import.meta.url).resolve('drizzle-kit')), 'bin.cjs');

export const runDrizzleKit: KitRunner = (args, cwd) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [KIT_BIN, ...args], { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => resolve({ code: 1, stderr: error.message }));
    child.on('close', (code) => resolve({ code: code ?? 1, stderr }));
  });

/** `generate` with everything fixed by the library convention; no drizzle.config.ts is needed. */
export function generateArgs(extra: readonly string[]): string[] {
  return [
    'generate',
    '--dialect',
    'postgresql',
    '--schema',
    SCHEMA_ENTRY,
    '--out',
    MIGRATIONS_FOLDER,
    '--prefix',
    'index',
    ...extra,
  ];
}

/**
 * drizzle-kit 0.31 exits 0 even when it fails, e.g. a rename question without a terminal prints "Interactive
 * prompts require a TTY terminal" and writes nothing (verified 2026-10-31). Its normal output goes to stdout only,
 * so anything on stderr is treated as a failure.
 */
export function kitFailed(result: KitResult): boolean {
  return result.code !== 0 || result.stderr.trim() !== '';
}

/** The `.sql` files in a migrations folder; none when the folder does not exist yet. */
export async function listSql(folder: string): Promise<string[]> {
  try {
    return (await readdir(folder)).filter((name) => name.endsWith('.sql')).sort();
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {return [];}
    throw error;
  }
}
