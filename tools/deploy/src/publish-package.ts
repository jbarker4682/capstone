import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Runs a command and returns its stdout; tests replace it. */
export type Run = (command: string, args: string[], cwd: string) => string;

export interface PublishPackageOptions {
  cwd: string;
  dryRun: boolean;
}

export const NOT_ENABLED = 'publish-package: real publishing is not enabled (#184); run with --dry-run';

export const runCommand: Run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: 'utf8' });

// What nx release runs to publish a package: for now only a dry run, which packs the package as pnpm would publish
// it (workspace: ranges replaced) and prints it; never pnpm publish, a registry, or credentials (research R12)
export function publishPackage({ cwd, dryRun }: PublishPackageOptions, run: Run = runCommand): string {
  if (!dryRun) {throw new Error(NOT_ENABLED);}
  const folder = mkdtempSync(join(tmpdir(), 'publish-package-'));
  try {
    run('pnpm', ['pack', '--pack-destination', folder], cwd);
    const [tarball] = readdirSync(folder).filter((file) => file.endsWith('.tgz'));
    if (tarball === undefined) {throw new Error('publish-package: pnpm pack wrote no tarball');}
    const file = join(folder, tarball);
    const files = run('tar', ['-tzf', file], cwd);
    const manifest = run('tar', ['-xOzf', file, 'package/package.json'], cwd);
    return [`dry run: ${tarball} (not published)`, 'files:', files.trimEnd(), 'package.json:', manifest.trimEnd()].join('\n');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
