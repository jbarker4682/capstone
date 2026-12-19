import { readJson, type Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { execSync } from 'node:child_process';
import { createPackageGenerator } from '../generator.ts';
import type { CreatePackageSchema } from '../schema.d.ts';

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));

const WORKSPACE_YAML = 'packages:\n  - "packages/*"\n  - "!**/fixtures/**"\n';
const REPOSITORY = { type: 'git', url: 'git+https://github.com/owner/repo.git' };

interface Manifest {
  name: string;
  version: string;
  description: string;
  license: string;
  private?: boolean;
  repository: Record<string, string>;
  type: string;
  exports: Record<string, Record<string, string>>;
  types?: string;
  sideEffects: boolean;
  engines?: Record<string, string>;
  files: string[];
  publishConfig: { access: string; exports: Record<string, Record<string, string>>; types: string };
  scripts: Record<string, string>;
  nx: { tags: string[]; targets: Record<string, { outputs?: string[] }> };
  dependencies?: Record<string, string>;
  devDependencies: Record<string, string>;
}

describe('createPackageGenerator', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    tree.write('pnpm-workspace.yaml', WORKSPACE_YAML);
    tree.write('package.json', JSON.stringify({ name: 'root', author: 'Ada Lovelace <ada@example.com>', repository: REPOSITORY }));
    vi.mocked(execSync).mockClear();
  });

  const read = (path: string): string => tree.read(path, 'utf-8') ?? '';
  const manifest = (name = 'retry'): Manifest => readJson<Manifest>(tree, `packages/${name}/package.json`);
  const changedPaths = (): string[] => tree.listChanges().map((change) => `${change.type} ${change.path}`);
  const generate = (options: Partial<CreatePackageSchema> = {}) =>
    createPackageGenerator(tree, { name: 'retry', description: 'Retry with backoff', skipInstall: true, ...options });

  describe('package metadata (FR-017)', () => {
    it('writes a public MIT package published from dist/', async () => {
      await generate();
      const pkg = manifest();
      expect(pkg.name).toBe('@jrb-capstone/retry');
      expect(pkg.version).toBe('0.0.0');
      expect(pkg.description).toBe('Retry with backoff');
      expect(pkg.license).toBe('MIT');
      expect(pkg.private).toBeUndefined();
      expect(pkg.repository).toEqual({ ...REPOSITORY, directory: 'packages/retry' });
      expect(pkg.type).toBe('module');
      expect(pkg.sideEffects).toBe(false);
      expect(pkg.files).toEqual(['dist']);
      expect(pkg.dependencies).toBeUndefined();
    });

    // Workspace consumers, including tool bins run by plain Node, read the source; pnpm pack swaps in the
    // publishConfig fields, so the published manifest names only dist/ (ADR 0110)
    it('reads from source in the workspace and publishes dist/ through publishConfig', async () => {
      await generate();
      const pkg = manifest();
      expect(pkg.exports).toEqual({
        '.': { '@capstone/source': './src/index.ts', types: './.out-tsc/index.d.ts', default: './src/index.ts' },
      });
      expect(pkg.types).toBeUndefined();
      expect(pkg.publishConfig).toEqual({
        access: 'public',
        exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
        types: './dist/index.d.ts',
      });
    });

    it('runs the package build, checks, and dry-run publish', async () => {
      await generate();
      const pkg = manifest();
      expect(pkg.scripts).toEqual({
        lint: 'eslint .',
        typecheck: 'tsc -p tsconfig.lib.json --pretty false && eslint-typed',
        'typecheck-unit': 'tsc -p tsconfig.unit.json --pretty false',
        unit: 'vitest run --passWithNoTests',
        build: 'build package',
        'package-check': 'check-package',
        'nx-release-publish': 'publish-package --dry-run',
      });
      expect(pkg.nx.targets['build']?.outputs).toEqual(['{projectRoot}/dist']);
      expect(Object.keys(pkg.devDependencies)).toEqual(['tools-build', 'tools-deploy', 'tools-lint', 'tools-test-isolated']);
    });

    it('writes LICENSE, README, the starter, and the API report', async () => {
      await generate();
      const license = read('packages/retry/LICENSE');
      expect(license).toContain('MIT License');
      expect(license).toContain(`Copyright (c) ${new Date().getFullYear()} Ada Lovelace`);
      expect(read('packages/retry/README.md')).toContain('# @jrb-capstone/retry\n\nRetry with backoff');
      expect(read('packages/retry/src/index.ts')).toContain("export const packageName = '@jrb-capstone/retry';");
      expect(tree.exists('packages/retry/src/tests/index.unit.ts')).toBe(true);
      expect(read('packages/retry/api/retry.api.md')).toContain('## API Report File for "@jrb-capstone/retry"');
    });
  });

  describe('runtime', () => {
    it('defaults to agnostic, with engines.node', async () => {
      await generate();
      expect(manifest().nx.tags).toEqual(['scope:shared', 'type:package', 'runtime:agnostic']);
      expect(manifest().engines).toEqual({ node: '>=22' });
    });

    it('tags a node package and keeps engines.node', async () => {
      await generate({ runtime: 'node' });
      expect(manifest().nx.tags).toEqual(['scope:shared', 'type:package', 'runtime:node']);
      expect(manifest().engines).toEqual({ node: '>=22' });
    });

    it('tags a browser package with no engines, stating ES2022 in the README', async () => {
      await generate({ runtime: 'browser' });
      expect(manifest().nx.tags).toEqual(['scope:shared', 'type:package', 'runtime:browser']);
      expect(manifest().engines).toBeUndefined();
      expect(read('packages/retry/README.md')).toContain('the build targets ES2022');
    });
  });

  describe('refusals leave the tree unchanged (FR-002)', () => {
    it.each(['Retry', '1retry', 'retry/x', ''])('refuses the invalid name %j', async (name) => {
      const before = changedPaths();
      await expect(generate({ name })).rejects.toThrow(`Invalid name "${name}"`);
      expect(changedPaths()).toEqual(before);
    });

    it('refuses an unknown runtime', async () => {
      const before = changedPaths();
      // As Nx would pass it if the schema were bypassed: the generator checks the runtime itself too
      const options: CreatePackageSchema = JSON.parse('{"name":"retry","description":"x","runtime":"deno","skipInstall":true}');
      await expect(createPackageGenerator(tree, options)).rejects.toThrow('Invalid runtime "deno"');
      expect(changedPaths()).toEqual(before);
    });

    it('refuses an empty description', async () => {
      await expect(generate({ description: ' ' })).rejects.toThrow('A package needs a description');
    });

    it.each([
      ['an existing path', 'packages/retry/package.json', '{"name":"x"}', 'packages/retry already exists'],
      ['@jrb-capstone/retry used elsewhere', 'packages/other/package.json', '{"name":"@jrb-capstone/retry"}', 'package name @jrb-capstone/retry is already used by packages/other'],
    ])('refuses %s', async (_case, path, content, message) => {
      tree.write(path, content);
      const before = changedPaths();
      await expect(generate()).rejects.toThrow(message);
      expect(changedPaths()).toEqual(before);
    });

    it('refuses a workspace root without author and repository', async () => {
      tree.write('package.json', JSON.stringify({ name: 'root' }));
      const before = changedPaths();
      await expect(generate()).rejects.toThrow('package.json at the workspace root needs author and repository');
      expect(changedPaths()).toEqual(before);
    });
  });

  describe('install (FR-014)', () => {
    it('registers no install when skipInstall is set', async () => {
      expect(await generate()).toBeUndefined();
    });

    // A dry run discards the tree and never runs the callback: nothing reaches disk or pnpm
    it('writes only to the tree and installs only when Nx runs the callback', async () => {
      const callback = await generate({ skipInstall: false });
      expect(execSync).not.toHaveBeenCalled();
      callback?.();
      expect(execSync).toHaveBeenCalledWith('pnpm install', { stdio: 'inherit' });
    });
  });
});
