import { readJson, type Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { execSync } from 'node:child_process';
import { createToolingProjectGenerator } from './generator.ts';

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));

const WORKSPACE_YAML = 'packages:\n  - "tools/*"\n  - "tools/test/*"\n  - "tools/workspace/*"\n';

interface Manifest {
  name: string;
  version: string;
  license: string;
  description?: string;
  exports: Record<string, unknown>;
  scripts: Record<string, string>;
  nx: { tags: string[] };
  devDependencies: Record<string, string>;
}

describe('createToolingProjectGenerator', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    tree.write('pnpm-workspace.yaml', WORKSPACE_YAML);
    vi.mocked(execSync).mockClear();
  });

  const read = (path: string): string => tree.read(path, 'utf-8') ?? '';

  describe('paths and names (FR-001)', () => {
    it('creates a top-level tool project', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      expect(readJson<Manifest>(tree, 'tools/lint2/package.json').name).toBe('tools-lint2');
    });

    it('creates a nested tool project with a hyphen-joined package name', async () => {
      await createToolingProjectGenerator(tree, { name: 'test/sample', skipInstall: true });
      expect(readJson<Manifest>(tree, 'tools/test/sample/package.json').name).toBe('tools-test-sample');
    });
  });

  describe('manifest (FR-002, FR-005, FR-006)', () => {
    it('has exactly the four tool scripts', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      expect(readJson<Manifest>(tree, 'tools/lint2/package.json').scripts).toEqual({
        lint: 'eslint .',
        typecheck: 'tsc -p tsconfig.lib.json --pretty false && eslint-typed',
        'typecheck-unit': 'tsc -p tsconfig.unit.json --pretty false',
        unit: 'vitest run --passWithNoTests',
      });
    });

    it('exposes types from .out-tsc and runtime from src, tagged as a tool', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      const manifest = readJson<Manifest>(tree, 'tools/lint2/package.json');
      expect(manifest.version).toBe('0.0.1');
      expect(manifest.exports['.']).toEqual({
        '@capstone/source': './src/index.ts',
        types: './.out-tsc/index.d.ts',
        default: './src/index.ts',
      });
      expect(manifest.nx.tags).toEqual(['scope:tooling', 'type:tool', 'runtime:node']);
    });

    it('marks the project UNLICENSED, like the rest of the repo', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      expect(readJson<Manifest>(tree, 'tools/lint2/package.json').license).toBe('UNLICENSED');
    });

    it('writes description only when provided', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      await createToolingProjectGenerator(tree, { name: 'lint3', description: 'Third', skipInstall: true });
      expect(readJson<Manifest>(tree, 'tools/lint2/package.json')).not.toHaveProperty('description');
      expect(readJson<Manifest>(tree, 'tools/lint3/package.json').description).toBe('Third');
    });
  });

  describe('tsconfig (FR-003, FR-004)', () => {
    it('extends the typecheck and spec bases relative to project depth', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      await createToolingProjectGenerator(tree, { name: 'test/sample', skipInstall: true });
      expect(readJson(tree, 'tools/lint2/tsconfig.lib.json').extends).toBe('../../tsconfig.base.typecheck.json');
      expect(readJson(tree, 'tools/test/sample/tsconfig.lib.json').extends).toBe('../../../tsconfig.base.typecheck.json');
      expect(readJson(tree, 'tools/lint2/tsconfig.json').extends).toBe('../../tsconfig.base.editor.json');
      expect(readJson(tree, 'tools/test/sample/tsconfig.json').extends).toBe('../../../tsconfig.base.editor.json');
      expect(readJson(tree, 'tools/lint2/tsconfig.unit.json').extends).toEqual([
        '../../tsconfig.base.spec.json',
        'tools-test-isolated/tsconfig.unit.json',
      ]);
      expect(readJson(tree, 'tools/test/sample/tsconfig.unit.json').extends).toEqual([
        '../../../tsconfig.base.spec.json',
        'tools-test-isolated/tsconfig.unit.json',
      ]);
    });
  });

  describe('source and configs (FR-007, FR-008)', () => {
    it('writes a named export and tool-backed configs', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      const index = read('tools/lint2/src/index.ts');
      expect(index).toContain('export const');
      expect(index).not.toContain('export default');
      expect(read('tools/lint2/eslint.config.ts')).toContain("from 'tools-lint'");
      expect(read('tools/lint2/vitest.config.ts')).toContain("from 'tools-test-isolated/unit'");
    });
  });

  describe('dependencies (FR-009)', () => {
    it('depends on tools-lint and tools-test-isolated', async () => {
      await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      expect(readJson<Manifest>(tree, 'tools/lint2/package.json').devDependencies).toEqual({
        'tools-lint': 'workspace:*',
        'tools-test-isolated': 'workspace:*',
      });
    });

    it('does not depend on itself', async () => {
      await createToolingProjectGenerator(tree, { name: 'test/isolated', skipInstall: true });
      expect(readJson<Manifest>(tree, 'tools/test/isolated/package.json').devDependencies).toEqual({
        'tools-lint': 'workspace:*',
      });
    });
  });

  describe('install (FR-014)', () => {
    it('skips pnpm install when skipInstall is set', async () => {
      const callback = await createToolingProjectGenerator(tree, { name: 'lint2', skipInstall: true });
      callback?.();
      expect(execSync).not.toHaveBeenCalled();
    });
  });

  describe('safe failure (FR-010, FR-011, FR-012)', () => {
    const changedPaths = (): string[] => tree.listChanges().map((change) => change.path);

    it.each(['1bad', 'a//b', 'a--b', 'a-/b', 'a/', 'a-'])('rejects invalid name %s without writing', async (name) => {
      const before = changedPaths();
      await expect(createToolingProjectGenerator(tree, { name, skipInstall: true })).rejects.toThrow(
        `Invalid name "${name}"`,
      );
      expect(changedPaths()).toEqual(before);
    });

    it('rejects paths not covered by a workspace glob, listing the allowed globs', async () => {
      tree.write('pnpm-workspace.yaml', 'packages:\n  - "tools/*"\n');
      const before = changedPaths();
      await expect(createToolingProjectGenerator(tree, { name: 'test/x', skipInstall: true })).rejects.toThrow(
        'tools/test/x is not covered by pnpm-workspace.yaml packages: tools/*',
      );
      expect(changedPaths()).toEqual(before);
    });

    it('rejects an existing project path', async () => {
      tree.write('tools/lint/package.json', '{}');
      const before = changedPaths();
      await expect(createToolingProjectGenerator(tree, { name: 'lint', skipInstall: true })).rejects.toThrow(
        'tools/lint already exists',
      );
      expect(changedPaths()).toEqual(before);
    });
  });
});
