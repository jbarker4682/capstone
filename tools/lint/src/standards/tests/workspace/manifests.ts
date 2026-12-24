import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createProjectGraphAsync, workspaceRoot } from '@nx/devkit';
import { SOURCE_CONDITION } from './compiler-options.ts';

export interface WorkspaceManifest {
  readonly project: string;
  readonly root: string;
  readonly manifest: Readonly<Record<string, unknown>>;
}

// Test micro-frontends and sample apps under fixtures/ are test data, not workspace projects of their own
const FIXTURES = /(^|\/)fixtures\//;
const TYPESCRIPT_TARGET = /\.tsx?$/;
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies'];
const WORKSPACE_PROTOCOL = 'workspace:';

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Every workspace project's package.json, from the Nx project graph (built when none is cached, as check-links does)
export async function workspaceManifests(): Promise<readonly WorkspaceManifest[]> {
  const graph = await createProjectGraphAsync();
  return Object.values(graph.nodes)
    .filter(({ data }) => !FIXTURES.test(data.root))
    .flatMap(({ name, data }) => {
      const manifest: unknown = JSON.parse(readFileSync(join(workspaceRoot, data.root, 'package.json'), 'utf8'));
      return isRecord(manifest) ? [{ project: name, root: data.root, manifest }] : [];
    });
}

// The packages a manifest takes from the workspace (a workspace: version), in any of its dependency fields
export function workspaceDependencies(manifest: WorkspaceManifest['manifest']): ReadonlySet<string> {
  const declared = DEPENDENCY_FIELDS.flatMap((field) => {
    const dependencies = manifest[field];
    return isRecord(dependencies) ? Object.entries(dependencies) : [];
  });
  return new Set(declared.flatMap(([name, version]) => (typeof version === 'string' && version.startsWith(WORKSPACE_PROTOCOL) ? [name] : [])));
}

// The TypeScript file each declared exports subpath names, by subpath ('.' for the root): the `@capstone/source`
// condition, else `default`, else a bare string target. Type-only, JSON and declaration-file subpaths are left out.
export function sourceEntries(manifest: WorkspaceManifest['manifest']): ReadonlyMap<string, string> {
  const declared = manifest['exports'];
  const subpaths = isRecord(declared) ? Object.entries(declared) : [];
  return new Map(
    subpaths.flatMap(([subpath, value]) => {
      const conditions = isRecord(value) ? value : {};
      const target = typeof value === 'string' ? value : (conditions[SOURCE_CONDITION] ?? conditions['default']);
      return typeof target === 'string' && TYPESCRIPT_TARGET.test(target) && !target.endsWith('.d.ts') ? [[subpath, target]] : [];
    }),
  );
}
