import { readJson, type Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { execSync } from 'node:child_process';
import { createLibraryGenerator } from '../generator.ts';
import type { CreateLibrarySchema } from '../schema.d.ts';

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));

const WORKSPACE_YAML = 'packages:\n  - "libs/*/*/*"\n  - "!**/fixtures/**"\n';

interface Manifest {
  name: string;
  private?: boolean;
  license: string;
  sideEffects: boolean;
  exports: Record<string, unknown>;
  scripts: Record<string, string>;
  nx: { tags: string[] };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies: Record<string, string>;
}

describe('createLibraryGenerator', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    tree.write('pnpm-workspace.yaml', WORKSPACE_YAML);
    vi.mocked(execSync).mockClear();
  });

  const generate = (options: Omit<CreateLibrarySchema, 'skipInstall'>) =>
    createLibraryGenerator(tree, { ...options, skipInstall: true });
  const read = (path: string): string => tree.read(path, 'utf-8') ?? '';
  const manifest = (root: string): Manifest => readJson<Manifest>(tree, `${root}/package.json`);
  const changedPaths = (): string[] => tree.listChanges().map((change) => `${change.type} ${change.path}`);

  describe('paths, names, and tags per family (FR-014, FR-015)', () => {
    it.each([
      ['web', 'chat', 'util', 'libs/web/chat/util-x', ['scope:chat', 'type:util', 'runtime:browser']],
      ['platform', 'chat', 'domain', 'libs/platform/chat/util-x', ['scope:chat', 'type:domain', 'runtime:node']],
      ['runtime-agnostic', 'chat', 'contracts', 'libs/runtime-agnostic/chat/util-x', ['scope:chat', 'type:contracts', 'runtime:agnostic']],
      ['web', 'shared', 'util', 'libs/web/shared/util-x', ['scope:shared', 'type:util', 'runtime:browser']],
      ['platform', 'shared', 'util', 'libs/platform/shared/util-x', ['scope:shared', 'type:util', 'runtime:node']],
    ])('%s/%s/%s → %s', async (family, group, layer, root, tags) => {
      await generate({ family, group, layer, name: 'util-x' });
      const lib = manifest(root);
      expect(lib.name).toBe(`${family}-${group}-util-x`);
      expect(lib.nx.tags).toEqual(tags);
      expect(lib.private).toBe(true);
      expect(lib.license).toBe('UNLICENSED');
      expect(lib.sideEffects).toBe(false);
      expect(lib.exports['.']).toEqual({
        '@capstone/source': './src/index.ts',
        types: './.out-tsc/index.d.ts',
        default: './src/index.ts',
      });
    });
  });

  describe('starter (FR-016)', () => {
    it('gives every library one named export, its unit test, and lint config without env', async () => {
      await generate({ family: 'runtime-agnostic', group: 'chat', layer: 'util', name: 'ids' });
      expect(read('libs/runtime-agnostic/chat/ids/src/index.ts')).toBe("export const packageName = 'runtime-agnostic-chat-ids';\n");
      expect(read('libs/runtime-agnostic/chat/ids/src/tests/index.unit.ts')).toContain("toBe('runtime-agnostic-chat-ids')");
      expect(read('libs/runtime-agnostic/chat/ids/eslint.config.ts')).toContain('createESLintConfig();');
      expect(Object.keys(manifest('libs/runtime-agnostic/chat/ids').scripts)).toEqual(['lint', 'typecheck', 'typecheck-unit', 'unit']);
      expect(readJson(tree, 'libs/runtime-agnostic/chat/ids/tsconfig.lib.json').extends).toBe('../../../../tsconfig.base.typecheck.json');
      expect(readJson(tree, 'libs/runtime-agnostic/chat/ids/tsconfig.json').extends).toBe('../../../../tsconfig.base.editor.json');
    });

    it.each(['feature', 'ui'])('gives a web %s library a design-system component and a functional test', async (layer) => {
      await generate({ family: 'web', group: 'chat', layer, name: 'message-list' });
      const root = 'libs/web/chat/message-list';
      const lib = manifest(root);
      expect(lib.dependencies).toEqual({ 'design-system': 'workspace:*' });
      expect(lib.peerDependencies).toEqual({ react: 'catalog:', 'react-dom': 'catalog:' });
      expect(lib.scripts).toMatchObject({
        'typecheck-functional': 'tsc -p tsconfig.functional.json --pretty false',
        functional: 'vitest run --config vitest.functional.config.ts',
      });
      expect(read(`${root}/src/MessageList.tsx`)).toContain("from 'design-system'");
      expect(read(`${root}/src/index.ts`)).toContain("export { MessageList, type MessageListProps } from './MessageList.tsx';");
      expect(read(`${root}/tests/functional/message-list.test.tsx`)).toContain('toHaveNoViolations');
      expect(read(`${root}/eslint.config.ts`)).toContain("createESLintConfig({ jsxA11y: 'strict' })");
    });

    it.each(['data-access', 'util'])('gives a web %s library no component and no functional target', async (layer) => {
      await generate({ family: 'web', group: 'chat', layer, name: 'store' });
      const lib = manifest('libs/web/chat/store');
      expect(lib.dependencies).toBeUndefined();
      expect(lib.scripts).not.toHaveProperty('functional');
      expect(tree.exists('libs/web/chat/store/src/Store.tsx')).toBe(false);
      expect(tree.exists('libs/web/chat/store/tests/functional')).toBe(false);
    });
  });

  describe('refusals leave the tree unchanged (FR-002, FR-015)', () => {
    it.each([
      [{ family: 'web', group: 'chat', layer: 'domain', name: 'x' }, 'Invalid layer "domain" for family web: use one of feature, ui, data-access, util'],
      [{ family: 'web', group: 'chat', layer: 'page', name: 'x' }, 'Invalid layer "page"'],
      [{ family: 'mobile', group: 'chat', layer: 'ui', name: 'x' }, 'Invalid family "mobile"'],
      [{ family: 'web', group: 'pages', layer: 'ui', name: 'x' }, 'Invalid group "pages" for family web'],
      [{ family: 'web', group: 'platform', layer: 'ui', name: 'x' }, 'Invalid group "platform": platform is a family or layer name'],
      [{ family: 'web', group: 'ui', layer: 'ui', name: 'x' }, 'Invalid group "ui": ui is a family or layer name'],
      [{ family: 'runtime-agnostic', group: 'tooling', layer: 'util', name: 'x' }, 'Invalid group "tooling": tooling is a reserved scope'],
      [{ family: 'web', group: 'Chat', layer: 'ui', name: 'x' }, 'Invalid group "Chat"'],
      [{ family: 'web', group: 'chat', layer: 'ui', name: 'x/y' }, 'Invalid name "x/y"'],
    ])('refuses %j', async (options, message) => {
      const before = changedPaths();
      await expect(generate(options)).rejects.toThrow(message);
      expect(changedPaths()).toEqual(before);
    });

    it('refuses an existing library path', async () => {
      tree.write('libs/web/chat/x/package.json', '{"name":"other"}');
      const before = changedPaths();
      await expect(generate({ family: 'web', group: 'chat', layer: 'ui', name: 'x' })).rejects.toThrow(
        'libs/web/chat/x already exists',
      );
      expect(changedPaths()).toEqual(before);
    });

    it('refuses a package name used by a project at another path', async () => {
      tree.write('libs/web/old/x/package.json', '{"name":"web-chat-x"}');
      await expect(generate({ family: 'web', group: 'chat', layer: 'ui', name: 'x' })).rejects.toThrow(
        'package name web-chat-x is already used by libs/web/old/x',
      );
    });
  });

  describe('install (FR-014)', () => {
    it('registers no install when skipInstall is set', async () => {
      expect(await generate({ family: 'web', group: 'chat', layer: 'ui', name: 'x' })).toBeUndefined();
    });

    // A dry run discards the tree and never runs the callback: nothing reaches disk or pnpm
    it('writes only to the tree and installs only when Nx runs the callback', async () => {
      const callback = await createLibraryGenerator(tree, { family: 'web', group: 'chat', layer: 'ui', name: 'x' });
      expect(execSync).not.toHaveBeenCalled();
      callback?.();
      expect(execSync).toHaveBeenCalledWith('pnpm install', { stdio: 'inherit' });
    });
  });
});
