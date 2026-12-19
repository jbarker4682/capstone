import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

// smoke: a Playwright run against a deployed site, kept apart from the e2e run's reports (spec 013 Phase 5, P6)
export type TestTarget = 'unit' | 'functional' | 'e2e' | 'smoke';

export function findWorkspaceRoot(from: string = process.cwd()): string {
  let dir = from;
  while (!existsSync(join(dir, 'nx.json'))) {
    const parent = dirname(dir);
    if (parent === dir) {throw new Error(`No nx.json found above ${from}`);}
    dir = parent;
  }
  return dir;
}

// Nx runs package scripts with cwd = project root, so the report path needs no per-project config.
export function reportDir(target: TestTarget, cwd: string = process.cwd()): string {
  const root = findWorkspaceRoot(cwd);
  return join(root, 'dist', 'reports', relative(root, cwd), target);
}

// The e2e test CDN sits next to Playwright's e2e/ output folder, not inside it: Playwright empties that folder at start.
export function cdnDir(cwd: string = process.cwd()): string {
  const root = findWorkspaceRoot(cwd);
  return join(root, 'dist', 'reports', relative(root, cwd), 'cdn');
}

export function isCI(): boolean {
  return Boolean(process.env['CI']);
}
