import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Runs one workspace tool bin (`build`, `publish`, `release`) in `cwd`; throws when it fails. */
export type Run = (bin: string, args: string[], cwd: string) => void;

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The e2e project's test micro-frontends: folders under `fixtures/` that hold a `package.json`. */
export function fixtureFolders(projectDir: string): string[] {
  const fixtures = join(projectDir, 'fixtures');
  if (!existsSync(fixtures)) {return [];}
  return readdirSync(fixtures, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(fixtures, entry.name, 'package.json')))
    .map((entry) => join(fixtures, entry.name))
    .sort();
}

// Fixtures are plain folders, not Nx projects (spec 009 FR-023), so Nx cannot build them itself (#61).
export function buildFixtures(projectDir: string, run: Run): void {
  for (const folder of fixtureFolders(projectDir)) {
    try {
      run('build', ['web'], folder);
    } catch (error) {
      throw new Error(`e2e-fixtures: build failed in ${relative(projectDir, folder)}: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  }
}
