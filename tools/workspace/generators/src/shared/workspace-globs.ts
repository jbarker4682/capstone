import type { Tree } from '@nx/devkit';

const WORKSPACE_FILE = 'pnpm-workspace.yaml';

// Minimal reader for the top-level `packages:` list; avoids a YAML dependency for one list of strings.
export function readWorkspaceGlobs(tree: Tree): string[] {
  const content = tree.read(WORKSPACE_FILE, 'utf-8') ?? '';
  const globs: string[] = [];
  let inPackages = false;

  for (const line of content.split('\n')) {
    if (/^\S/.test(line)) {
      inPackages = /^packages:\s*$/.test(line);
      continue;
    }
    if (!inPackages) {continue;}

    const item = /^\s+-\s+(["']?)([^"'#]+?)\1\s*(#.*)?$/.exec(line);
    if (item?.[2]) {globs.push(item[2]);}
  }

  return globs;
}

// `*` matches exactly one path segment; current workspace globs use no other wildcards.
export function matchesWorkspaceGlob(projectRoot: string, globs: string[]): boolean {
  const rootSegments = projectRoot.split('/');
  return globs.some((glob) => {
    const globSegments = glob.split('/');
    return (
      globSegments.length === rootSegments.length &&
      globSegments.every((segment, index) => segment === '*' || segment === rootSegments[index])
    );
  });
}
