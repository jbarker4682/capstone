import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';

export function findWorkspaceRoot(from: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'nx.json'))) {return dir;}
    if (dirname(dir) === dir) {throw new Error(`no nx.json found above ${from}`);}
  }
}

/** Where `build` wrote a project's output: `dist/{projectRoot}`. */
export function buildDir(cwd: string, root: string): string {
  const projectRoot = relative(root, cwd);
  if (projectRoot === '' || projectRoot.startsWith('..') || isAbsolute(projectRoot)) {
    throw new Error(`run from a project folder inside the workspace, not ${cwd}`);
  }
  return join(root, 'dist', projectRoot);
}

export function defaultCdn(root: string): string {
  return join(root, 'dist', 'cdn');
}

/** The CDN folder name: the federation name with `_` → `-` (`design-system-sample`). */
export function appId(packageName: string): string {
  return packageName.replace(/[^a-zA-Z0-9_]/g, '_').replaceAll('_', '-');
}
