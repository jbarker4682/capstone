import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const fixtures = resolve(import.meta.dirname, '../..');
const root = resolve(fixtures, '../../..');
const bin = join(fixtures, '../bin/build.js');
// Inside tools/build so copies resolve packages from the tool's node_modules
const copiesRoot = join(fixtures, '.tmp');

export function outputOf(dir: string): string {
  return join(root, 'dist', relative(root, dir));
}

export function workspacePath(dir: string, file: string): string {
  return relative(root, join(dir, file));
}

export function copySample(sample: string, name: string): string {
  const dir = join(copiesRoot, name);
  rmSync(dir, { recursive: true, force: true });
  cpSync(join(fixtures, sample), dir, { recursive: true });
  // Copies sit one folder deeper than the samples
  const config = join(dir, 'build.config.ts');
  if (existsSync(config)) {edit(config, (text) => text.replace("'../../src/index.ts'", "'../../../src/index.ts'"));}
  return dir;
}

export function edit(file: string, change: (text: string) => string): void {
  writeFileSync(file, change(readFileSync(file, 'utf8')));
}

export function build(dir: string, args: string[]) {
  return spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8' });
}

export function outputFiles(dir: string): string[] {
  const output = outputOf(dir);
  return readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(output, join(entry.parentPath, entry.name)));
}

function removeIfEmpty(dir: string): void {
  try {
    rmdirSync(dir);
  } catch {
    // still used by another spec file, or already gone
  }
}

export function removeCopies(names: string[]): void {
  for (const name of names) {
    const dir = join(copiesRoot, name);
    rmSync(outputOf(dir), { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
  removeIfEmpty(outputOf(copiesRoot));
  removeIfEmpty(copiesRoot);
}
