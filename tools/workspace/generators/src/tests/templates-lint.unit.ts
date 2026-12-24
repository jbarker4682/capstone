import type { Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { createLibraryGenerator } from '../create-library/generator.ts';
import { createPackageGenerator } from '../create-package/generator.ts';
import { createPlatformAppGenerator } from '../create-platform-app/generator.ts';
import { createWebAppGenerator, HOST_REGISTRY } from '../create-web-app/generator.ts';
import { exportCollisions } from 'tools-lint';

// This project's own ESLint bin (from tools-lint) and lint config: the rules every workspace project is linted with
const PROJECT_ROOT = join(import.meta.dirname, '..', '..');
const ESLINT = join(PROJECT_ROOT, 'node_modules', '.bin', 'eslint');
const CONFIG = join(PROJECT_ROOT, 'eslint.config.ts');

const WORKSPACE_YAML = 'packages:\n  - "apps/web/ui/*/*"\n  - "apps/platform/*/*"\n  - "libs/*/*/*"\n  - "packages/*"\n';
const ROOT_MANIFEST = { name: 'root', author: 'Ada Lovelace', repository: { type: 'git', url: 'git+https://github.com/owner/repo.git' } };

// Options that render every template, including each conditional part (a library's component, the e2e projects)
const GENERATORS: readonly (readonly [string, (tree: Tree) => Promise<unknown>])[] = [
  ['create-library, web ui', (tree) => createLibraryGenerator(tree, { family: 'web', group: 'chat', layer: 'ui', name: 'message-list', skipInstall: true })],
  ['create-library, runtime-agnostic util', (tree) => createLibraryGenerator(tree, { family: 'runtime-agnostic', group: 'chat', layer: 'util', name: 'ids', skipInstall: true })],
  ['create-package', (tree) => createPackageGenerator(tree, { name: 'retry', description: 'Retry with backoff', skipInstall: true })],
  ['create-platform-app with e2e', (tree) => createPlatformAppGenerator(tree, { name: 'orders', e2e: true, skipInstall: true })],
  ['create-web-app with e2e', (tree) => createWebAppGenerator(tree, { name: 'chat-room', e2e: true, skipInstall: true })],
];

// A generator renders up to three projects, and each takes one ESLint run of about two seconds
const LINT_TIMEOUT_MS = 60_000;

function workspace(): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('pnpm-workspace.yaml', WORKSPACE_YAML);
  // create-package reads the owner and repository here; create-web-app adds its app to the host registry
  tree.write('package.json', JSON.stringify(ROOT_MANIFEST));
  tree.write(HOST_REGISTRY, JSON.stringify({ version: 1, entries: [] }));
  return tree;
}

// Each package.json the generator wrote is a project root, holding every other file it wrote under that folder
function renderedProjects(tree: Tree, before: ReadonlySet<string>): ReadonlyMap<string, readonly string[]> {
  const written = tree
    .listChanges()
    .map(({ path }) => path)
    .filter((path) => !before.has(path));
  const roots = written.filter((path) => basename(path) === 'package.json').map((path) => dirname(path));
  return new Map(roots.map((root) => [root, written.filter((path) => path.startsWith(`${root}/`))]));
}

// A rendered tsconfig.json extends the workspace root's tsconfig files and tools packages, which a folder outside the
// workspace does not have; ESLint lints no JSON, but import-x reads tsconfig.json and stops on a base it cannot find
const WORKSPACE_ONLY_FILE = 'tsconfig.json';

// Nx runs `eslint .` in the project folder, and the capstone rules read paths relative to it, so the rendered project
// is written to its own temporary folder and linted from there
function lintProject(tree: Tree, root: string, files: readonly string[]): SpawnSyncReturns<string> {
  const folder = mkdtempSync(join(tmpdir(), 'generator-templates-lint-'));
  try {
    for (const file of files.filter((path) => basename(path) !== WORKSPACE_ONLY_FILE)) {
      const target = join(folder, relative(root, file));
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, tree.read(file) ?? '');
    }
    return spawnSync(ESLINT, ['-c', CONFIG, '--max-warnings', '0', '.'], { cwd: folder, encoding: 'utf8' });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe('generator templates', () => {
  it.each(GENERATORS)(
    '%s renders files that pass lint with no warnings',
    async (_generator, generate) => {
      const tree = workspace();
      const before = new Set(tree.listChanges().map(({ path }) => path));
      await generate(tree);
      const projects = renderedProjects(tree, before);
      expect(projects.size).toBeGreaterThan(0);
      for (const [root, files] of projects) {
        const run = lintProject(tree, root, files);
        expect.soft(run.status, `eslint in ${root}:\n${run.stdout}${run.stderr}`).toBe(0);
      }
    },
    LINT_TIMEOUT_MS,
  );

  it('renders starter entry-point constants without cross-project export collisions', async () => {
    const tree = workspace();
    const folder = mkdtempSync(join(tmpdir(), 'generator-templates-exports-'));
    try {
      const entries = new Map<string, string>();
      for (const [, generate] of GENERATORS) {
        const before = new Set(tree.listChanges().map(({ path }) => path));
        await generate(tree);
        for (const [root, files] of renderedProjects(tree, before)) {
          for (const file of files) {
            const target = join(folder, file);
            mkdirSync(dirname(target), { recursive: true });
            writeFileSync(target, tree.read(file) ?? '');
          }
          const entry = `${root}/src/index.ts`;
          if (files.includes(entry)) {
            entries.set(join(folder, entry), root);
          }
        }
      }
      expect(entries.size).toBeGreaterThanOrEqual(3);
      expect(exportCollisions(entries)).toEqual({});
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
