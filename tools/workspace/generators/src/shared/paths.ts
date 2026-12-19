import { joinPathFragments, readJson, type Tree, visitNotIgnoredFiles } from '@nx/devkit';
import { matchesWorkspaceGlob, readWorkspaceGlobs } from './workspace-globs.ts';

// A `!` glob excludes; only `**/<folder>/**` is used (fixture folders, spec 009 FR-023).
function excludedBy(projectRoot: string, glob: string): boolean {
  const folder = /^!\*\*\/([^/*]+)\/\*\*$/.exec(glob)?.[1];
  return folder !== undefined && projectRoot.split('/').includes(folder);
}

function projectUsing(tree: Tree, name: string): string | undefined {
  let found: string | undefined;
  visitNotIgnoredFiles(tree, '', (path) => {
    if (found !== undefined || !path.endsWith('package.json') || path.includes('node_modules/')) {return;}
    const manifest = readJson<{ name?: unknown }>(tree, path);
    if (manifest.name === name) {found = path.slice(0, -'/package.json'.length) || '.';}
  });
  return found;
}

// Throws before any write when the new project's root or package name is not free (FR-002).
export function assertNewProject(tree: Tree, projectRoot: string, name: string): void {
  const globs = readWorkspaceGlobs(tree);
  const includes = globs.filter((glob) => !glob.startsWith('!'));
  const covered = matchesWorkspaceGlob(projectRoot, includes) && !globs.some((glob) => excludedBy(projectRoot, glob));
  if (!covered) {
    throw new Error(`${projectRoot} is not covered by pnpm-workspace.yaml packages: ${globs.join(', ')}`);
  }
  if (tree.exists(joinPathFragments(projectRoot, 'package.json'))) {
    throw new Error(`${projectRoot} already exists`);
  }
  const clash = projectUsing(tree, name);
  if (clash !== undefined) {
    throw new Error(`package name ${name} is already used by ${clash}`);
  }
}
