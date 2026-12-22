import assert from 'node:assert/strict';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { workspaceRoot } from '@nx/devkit';
import { ESLint } from 'eslint';
import ts from 'typescript';
import { createESLintConfig } from '../../configs/create-eslint-config.ts';
import { workspaceCompilerOptions } from './workspace/compiler-options.ts';
import { sourceEntries, workspaceManifests, type WorkspaceManifest } from './workspace/manifests.ts';

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies'];
const WORKSPACE_PROTOCOL = 'workspace:';
const RELATIVE_PREFIX = /^\.\//;
const BOUNDARY_RULE = '@nx/enforce-module-boundaries';
// A test file of the dependent: the boundary constraints for configs, tests and bins (create-eslint-config.ts:119)
const IMPORTER = join('src', 'tests', 'importer.unit.ts');

interface ImportCheck {
  readonly from: string;
  readonly specifier: string;
}

// A project another project depends on, with the dependent and the TypeScript file of each declared entry point
interface DependencyEdge {
  readonly project: string;
  readonly root: string;
  readonly dependent: string;
  readonly entries: ReadonlyMap<string, string>;
}

function dependsOn(dependent: WorkspaceManifest, project: string): boolean {
  return DEPENDENCY_FIELDS.some((field) => {
    const declared: unknown = dependent.manifest[field];
    const version: unknown = typeof declared === 'object' && declared !== null ? new Map(Object.entries(declared)).get(project) : undefined;
    return typeof version === 'string' && version.startsWith(WORKSPACE_PROTOCOL);
  });
}

// Every project that another project depends on, from the first dependent found
async function dependencyEdges(): Promise<readonly DependencyEdge[]> {
  const manifests = await workspaceManifests();
  return manifests.flatMap(({ project, root, manifest }) => {
    const dependent = manifests.find((other) => dependsOn(other, project));
    const entries = sourceEntries(manifest);
    return dependent === undefined || entries.size === 0 ? [] : [{ project, root, dependent: dependent.root, entries }];
  });
}

function entrySpecifier(project: string, subpath: string): string {
  return subpath === '.' ? project : `${project}${subpath.slice(1)}`;
}

// The file a specifier resolves to from inside a project, as typecheck resolves it; undefined when it does not
function resolved({ from, specifier }: ImportCheck): string | undefined {
  return ts.resolveModuleName(specifier, join(workspaceRoot, from, IMPORTER), workspaceCompilerOptions(), ts.sys).resolvedModule?.resolvedFileName;
}

async function boundaryFindings(edge: DependencyEdge, specifier: string): Promise<readonly string[]> {
  const lint = new ESLint({ cwd: join(workspaceRoot, edge.dependent), overrideConfigFile: true, overrideConfig: createESLintConfig({ env: 'node' }) });
  const [result] = await lint.lintText(`import { value } from '${specifier}';\n\nexport const VALUE = value;\n`, { filePath: IMPORTER });
  return (result?.messages ?? []).flatMap(({ ruleId }) => (ruleId === BOUNDARY_RULE ? [ruleId] : []));
}

// Rung 3: createESLintConfig's boundaries() (create-eslint-config.ts:112-133) lets a dependent import each declared
// entry point and refuses a relative path into another project. It does not refuse a bare `<project>/src/...`
// specifier, which @nx/enforce-module-boundaries maps to no project: package.json exports refuses that one (below).
test('the lint config lets a dependent import declared entry points and refuses a relative path into a project (spec 016 T018)', async () => {
  const edge = (await dependencyEdges()).find(({ entries }) => entries.size > 1);
  assert.ok(edge, 'no depended-on project declares an exports subpath');
  for (const subpath of edge.entries.keys()) {
    assert.deepEqual(await boundaryFindings(edge, entrySpecifier(edge.project, subpath)), [], `${entrySpecifier(edge.project, subpath)} from ${edge.dependent}`);
  }
  const [target = ''] = edge.entries.values();
  const internal = relative(join(workspaceRoot, edge.dependent, 'src', 'tests'), join(workspaceRoot, edge.root, target));
  assert.deepEqual(await boundaryFindings(edge, internal), [BOUNDARY_RULE], `${internal} from ${edge.dependent}`);
});

// Rung 2: an undeclared path does not resolve through package.json exports, so typecheck fails. Checked for every
// project another project depends on, from that dependent.
test('a dependent resolves each declared entry point, and no internal file by its path (spec 016 T018)', async () => {
  const edges = await dependencyEdges();
  assert.ok(edges.length > 0, 'no project has a dependent');
  const declared = edges.flatMap(({ project, dependent, entries }) => [...entries.keys()].map((subpath) => ({ from: dependent, specifier: entrySpecifier(project, subpath) })));
  const expected = edges.flatMap(({ root, entries }) => [...entries.values()].map((target) => join(workspaceRoot, root, target)));
  const deep = edges.flatMap(({ project, dependent, entries }) => [...entries.values()].map((target) => ({ from: dependent, specifier: `${project}/${target.replace(RELATIVE_PREFIX, '')}` })));
  assert.deepEqual(declared.map(resolved), expected);
  assert.deepEqual(deep.filter((check) => resolved(check) !== undefined), []);
});
