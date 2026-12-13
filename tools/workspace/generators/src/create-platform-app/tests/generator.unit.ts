import { readJson, type Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { execSync } from 'node:child_process';
import { createPlatformAppGenerator } from '../generator.ts';

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));

const WORKSPACE_YAML = 'packages:\n  - "apps/platform/*/*"\n  - "!**/fixtures/**"\n';

interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  license: string;
  scripts: Record<string, string>;
  nx: { tags: string[]; implicitDependencies?: string[]; targets?: Record<string, { dependsOn?: unknown[] }> };
  dependencies?: Record<string, string>;
  devDependencies: Record<string, string>;
}

describe('createPlatformAppGenerator', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    tree.write('pnpm-workspace.yaml', WORKSPACE_YAML);
    vi.mocked(execSync).mockClear();
  });

  const read = (path: string): string => tree.read(path, 'utf-8') ?? '';
  const manifest = (root: string): Manifest => readJson<Manifest>(tree, `${root}/package.json`);
  const changedPaths = (): string[] => tree.listChanges().map((change) => `${change.type} ${change.path}`);

  describe('app (FR-012)', () => {
    it('creates a Node service at apps/platform/<name>/app whose only dependency is the logging library', async () => {
      await createPlatformAppGenerator(tree, { name: 'order-book', skipInstall: true });
      const app = manifest('apps/platform/order-book/app');
      expect(app.name).toBe('platform-order-book-app');
      expect(app.version).toBe('0.0.1');
      expect(app.private).toBe(true);
      expect(app.license).toBe('UNLICENSED');
      expect(app.nx.tags).toEqual(['scope:order-book', 'type:app', 'runtime:node']);
      expect(Object.keys(app.scripts)).toEqual(['lint', 'typecheck', 'typecheck-unit', 'unit', 'build']);
      expect(app.scripts['build']).toBe('build node');
      expect(app.dependencies).toEqual({ 'platform-shared-logging': 'workspace:*', 'runtime-agnostic-shared-config': 'workspace:*' });
      expect(Object.keys(app.devDependencies)).toEqual(['tools-build', 'tools-lint', 'tools-test-isolated']);

      for (const file of ['config.ts', 'server.ts', 'main.ts', 'tests/config.unit.ts', 'tests/server.unit.ts']) {
        expect(tree.exists(`apps/platform/order-book/app/src/${file}`)).toBe(true);
      }
      expect(read('apps/platform/order-book/app/src/main.ts')).toContain("name: 'platform-order-book-app'");
      expect(readJson(tree, 'apps/platform/order-book/app/tsconfig.lib.json').extends).toBe(
        '../../../../tsconfig.base.typecheck.json',
      );
      expect(readJson(tree, 'apps/platform/order-book/app/tsconfig.json').extends).toBe(
        '../../../../tsconfig.base.editor.json',
      );
    });

    // The e2e starts dist/main.js with no install, so npm packages the libraries pull in must be in the bundle
    // (spec 012 phase-1-plan E1: @opentelemetry/api through platform-shared-logging)
    it('bundles npm dependencies into the build output', async () => {
      await createPlatformAppGenerator(tree, { name: 'order-book', skipInstall: true });
      expect(read('apps/platform/order-book/app/build.config.ts')).toContain('bundleDependencies: true');
    });
  });

  describe('e2e (FR-012)', () => {
    it('creates no e2e project by default', async () => {
      await createPlatformAppGenerator(tree, { name: 'orders', skipInstall: true });
      expect(tree.exists('apps/platform/orders/e2e/package.json')).toBe(false);
    });

    it('creates an e2e project that builds the app and starts its main.js on port 4360', async () => {
      await createPlatformAppGenerator(tree, { name: 'orders', e2e: true, skipInstall: true });
      const e2e = manifest('apps/platform/orders/e2e');
      expect(e2e.name).toBe('platform-orders-e2e');
      expect(e2e.private).toBe(true);
      expect(e2e.license).toBe('UNLICENSED');
      expect(e2e.nx.tags).toEqual(['scope:orders', 'type:e2e', 'runtime:node']);
      // A project-graph edge, so nx affected reaches the e2e project from the app it tests (spec 013 research Q4)
      expect(e2e.nx.implicitDependencies).toEqual(['platform-orders-app']);
      expect(e2e.nx.targets?.['e2e']?.dependsOn).toEqual([
        'typecheck-e2e',
        { projects: ['platform-orders-app'], target: 'build' },
      ]);
      expect(Object.keys(e2e.devDependencies)).toEqual(['tools-lint', 'tools-test-e2e']);

      const config = read('apps/platform/orders/e2e/playwright.config.ts');
      expect(config).toContain("command: 'PORT=4360 node ../../../../dist/apps/platform/orders/app/main.js'");
      expect(config).toContain("readyPath: '/health'");
      expect(read('apps/platform/orders/e2e/tests/e2e/service.spec.ts')).toContain(
        "'../../../../../../dist/apps/platform/orders/app/main.js'",
      );
    });
  });

  describe('refusals leave the tree unchanged (FR-002)', () => {
    it.each(['Orders', '1orders', 'orders/book', ''])('refuses the invalid name %j', async (name) => {
      const before = changedPaths();
      await expect(createPlatformAppGenerator(tree, { name, skipInstall: true })).rejects.toThrow(
        `Invalid name "${name}"`,
      );
      expect(changedPaths()).toEqual(before);
    });

    it.each(['shared', 'tooling'])('refuses the reserved scope %s', async (name) => {
      await expect(createPlatformAppGenerator(tree, { name, skipInstall: true })).rejects.toThrow('reserved scopes');
    });

    it.each([
      ['an existing app path', 'apps/platform/orders/app/package.json', '{"name":"x"}', 'apps/platform/orders/app already exists'],
      ['an existing e2e path', 'apps/platform/orders/e2e/package.json', '{"name":"x"}', 'apps/platform/orders/e2e already exists'],
      ['platform-orders-app used elsewhere', 'apps/platform/other/app/package.json', '{"name":"platform-orders-app"}', 'package name platform-orders-app is already used by apps/platform/other/app'],
      ['platform-orders-e2e used elsewhere', 'apps/platform/other/e2e/package.json', '{"name":"platform-orders-e2e"}', 'package name platform-orders-e2e is already used by apps/platform/other/e2e'],
    ])('refuses %s', async (_case, path, content, message) => {
      tree.write(path, content);
      const before = changedPaths();
      await expect(createPlatformAppGenerator(tree, { name: 'orders', e2e: true, skipInstall: true })).rejects.toThrow(
        message,
      );
      expect(changedPaths()).toEqual(before);
    });
  });

  describe('install (FR-014)', () => {
    it('registers no install when skipInstall is set', async () => {
      expect(await createPlatformAppGenerator(tree, { name: 'orders', skipInstall: true })).toBeUndefined();
    });

    // A dry run discards the tree and never runs the callback: nothing reaches disk or pnpm
    it('writes only to the tree and installs only when Nx runs the callback', async () => {
      const callback = await createPlatformAppGenerator(tree, { name: 'orders' });
      expect(execSync).not.toHaveBeenCalled();
      callback?.();
      expect(execSync).toHaveBeenCalledWith('pnpm install', { stdio: 'inherit' });
    });
  });
});
