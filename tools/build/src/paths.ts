import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';

export function findWorkspaceRoot(from: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'nx.json'))) {return dir;}
    if (dirname(dir) === dir) {throw new Error(`no nx.json found above ${from}`);}
  }
}

// The whole folder is deleted before each build, so it must be a project folder strictly inside the workspace
export function outputDir(cwd: string, root: string = findWorkspaceRoot(cwd)): string {
  const projectRoot = relative(root, cwd);
  if (projectRoot === '' || projectRoot.startsWith('..') || isAbsolute(projectRoot)) {
    throw new Error(`build must run from a project folder inside the workspace, not ${cwd}`);
  }
  return join(root, 'dist', projectRoot);
}
