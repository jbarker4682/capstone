import { readJson, type Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { execSync } from 'node:child_process';
import { createWebAppGenerator, HOST_REGISTRY } from '../generator.ts';

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));

const WORKSPACE_YAML = 'packages:\n  - "apps/web/ui/*/*"\n  - "libs/*/*/*"\n  - "!**/fixtures/**"\n';

const SAMPLE = {
  id: 'design-system-sample',
  name: 'Design system sample',
  path: '/capstone/design-system',
  location: '/design-system-sample-app/0.0.1/',
};

interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  license: string;
  scripts: Record<string, string>;
  nx: { tags: string[]; implicitDependencies?: string[]; targets?: Record<string, { dependsOn?: unknown[] }> };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies: Record<string, string>;
}

describe('createWebAppGenerator', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    tree.write('pnpm-workspace.yaml', WORKSPACE_YAML);
    tree.write(HOST_REGISTRY, JSON.stringify({ version: 1, entries: [SAMPLE] }));
    vi.mocked(execSync).mockClear();
  });

  const read = (path: string): string => tree.read(path, 'utf-8') ?? '';
  const manifest = (root: string): Manifest => readJson<Manifest>(tree, `${root}/package.json`);
  const entries = (): unknown[] => readJson<{ entries: unknown[] }>(tree, HOST_REGISTRY).entries;
  const changedPaths = (): string[] => tree.listChanges().map((change) => `${change.type} ${change.path}`);

  describe('app (FR-007)', () => {
    it('creates a thin app at apps/web/ui/<name>/app that mounts its page', async () => {
      await createWebAppGenerator(tree, { name: 'chat-room', skipInstall: true });
      const app = manifest('apps/web/ui/chat-room/app');
      expect(app.name).toBe('chat-room-app');
      expect(app.version).toBe('0.0.1');
      expect(app.private).toBe(true);
      expect(app.license).toBe('UNLICENSED');
      expect(app.nx.tags).toEqual(['scope:chat-room', 'type:app', 'runtime:browser']);
      expect(Object.keys(app.scripts)).toEqual(['lint', 'typecheck', 'typecheck-unit', 'unit', 'build', 'publish']);
      expect(app.scripts['build']).toBe('build web');
      expect(app.dependencies).toEqual({ 'chat-room-page': 'workspace:*', 'design-system': 'workspace:*' });
      expect(app.peerDependencies).toEqual({ react: 'catalog:', 'react-dom': 'catalog:' });

      const main = read('apps/web/ui/chat-room/app/src/main.tsx');
      expect(main).toContain("import { ChatRoomPage } from 'chat-room-page';");
      expect(main).toContain('<ChatRoomPage basePath={props.basePath} />');
      expect(tree.exists('apps/web/ui/chat-room/app/src/tests/main.unit.tsx')).toBe(true);
      expect(tree.exists('apps/web/ui/chat-room/app/build.config.ts')).toBe(false);
      expect(readJson(tree, 'apps/web/ui/chat-room/app/tsconfig.lib.json').extends).toBe(
        '../../../../../tsconfig.base.typecheck.json',
      );
      expect(readJson(tree, 'apps/web/ui/chat-room/app/tsconfig.json').extends).toBe(
        '../../../../../tsconfig.base.editor.json',
      );
    });
  });

  describe('page (FR-007a)', () => {
    it('creates the page library at libs/web/pages/<name> with no build target', async () => {
      await createWebAppGenerator(tree, { name: 'chat-room', skipInstall: true });
      const page = manifest('libs/web/pages/chat-room');
      expect(page.name).toBe('chat-room-page');
      expect(page.private).toBe(true);
      expect(page.license).toBe('UNLICENSED');
      expect(page.nx.tags).toEqual(['scope:chat-room', 'type:page', 'runtime:browser']);
      expect(Object.keys(page.scripts)).toEqual([
        'lint',
        'typecheck',
        'typecheck-unit',
        'unit',
        'typecheck-functional',
        'functional',
      ]);
      expect(page.dependencies).toEqual({ 'design-system': 'workspace:*' });

      expect(read('libs/web/pages/chat-room/src/ChatRoomPage.tsx')).toContain('<h2>{"Chat Room"}</h2>');
      expect(tree.exists('libs/web/pages/chat-room/src/tests/ChatRoomPage.unit.tsx')).toBe(true);
      expect(tree.exists('libs/web/pages/chat-room/tests/functional/chat-room-page.test.tsx')).toBe(true);
      expect(read('libs/web/pages/chat-room/README.md')).toContain('src/features/<feature>/');
    });

    it('uses the title for the heading and the registry name', async () => {
      await createWebAppGenerator(tree, { name: 'chat', title: 'Agent chat', skipInstall: true });
      expect(read('libs/web/pages/chat/src/ChatPage.tsx')).toContain('<h2>{"Agent chat"}</h2>');
      expect(entries()).toContainEqual(expect.objectContaining({ id: 'chat', name: 'Agent chat' }));
    });

    it('writes a title with JSX and quote characters as a string, not code', async () => {
      const title = "Chat {room} <1> it's";
      await createWebAppGenerator(tree, { name: 'chat', title, skipInstall: true });
      expect(read('libs/web/pages/chat/src/ChatPage.tsx')).toContain(`<h2>{${JSON.stringify(title)}}</h2>`);
      expect(read('libs/web/pages/chat/src/tests/ChatPage.unit.tsx')).toContain(`<h2>{${JSON.stringify(title)}}</h2>`);
    });
  });

  describe('host registry (FR-008)', () => {
    it('appends an entry the host loads from /<name>-app/0.0.1/', async () => {
      await createWebAppGenerator(tree, { name: 'chat', skipInstall: true });
      expect(entries()).toEqual([
        SAMPLE,
        { id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat-app/0.0.1/' },
      ]);
    });

    it('allows /capstone/chatbot beside /capstone/chat', async () => {
      await createWebAppGenerator(tree, { name: 'chat', skipInstall: true });
      await createWebAppGenerator(tree, { name: 'chatbot', skipInstall: true });
      expect(entries()).toHaveLength(3);
    });

    it('refuses a path that overlaps an entry, leaving the tree unchanged', async () => {
      tree.write(
        HOST_REGISTRY,
        JSON.stringify({ version: 1, entries: [{ ...SAMPLE, id: 'deep', path: '/capstone/chat/room' }] }),
      );
      const before = changedPaths();
      await expect(createWebAppGenerator(tree, { name: 'chat', skipInstall: true })).rejects.toThrow(
        `${HOST_REGISTRY}: registry: entries 'deep' and 'chat' own overlapping paths`,
      );
      expect(changedPaths()).toEqual(before);
    });

    it('refuses an id already in the registry', async () => {
      tree.write(HOST_REGISTRY, JSON.stringify({ version: 1, entries: [{ ...SAMPLE, id: 'chat' }] }));
      const before = changedPaths();
      await expect(createWebAppGenerator(tree, { name: 'chat', skipInstall: true })).rejects.toThrow(
        "registry: duplicate id 'chat'",
      );
      expect(changedPaths()).toEqual(before);
    });
  });

  describe('e2e (FR-010)', () => {
    it('creates no e2e project by default', async () => {
      await createWebAppGenerator(tree, { name: 'chat', skipInstall: true });
      expect(tree.exists('apps/web/ui/chat/e2e/package.json')).toBe(false);
    });

    it('creates an e2e project that deploys the app and the host to its test CDN', async () => {
      await createWebAppGenerator(tree, { name: 'chat', e2e: true, skipInstall: true });
      const e2e = manifest('apps/web/ui/chat/e2e');
      expect(e2e.name).toBe('chat-e2e');
      expect(e2e.private).toBe(true);
      expect(e2e.license).toBe('UNLICENSED');
      expect(e2e.nx.tags).toEqual(['scope:chat', 'type:e2e', 'runtime:node']);
      // A project-graph edge, so nx affected reaches the e2e project from the apps it deploys (spec 013 research Q4)
      expect(e2e.nx.implicitDependencies).toEqual(['chat-app', 'host-app']);
      expect(e2e.nx.targets?.['e2e']?.dependsOn).toEqual(['typecheck-e2e', 'e2e-deploy']);
      expect(e2e.nx.targets?.['e2e-deploy']?.dependsOn).toEqual([
        { projects: ['chat-app', 'host-app'], target: 'build' },
      ]);
      expect(Object.keys(e2e.devDependencies)).toEqual(['tools-build', 'tools-deploy', 'tools-lint', 'tools-test-e2e']);
      expect(readJson(tree, 'apps/web/ui/chat/e2e/e2e.deploy.json')).toEqual({
        apps: [{ project: 'chat-app' }],
        host: 'host-app',
        registry: 'fixtures/registry.json',
      });
      expect(readJson(tree, 'apps/web/ui/chat/e2e/fixtures/registry.json')).toEqual({
        version: 1,
        entries: [{ id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat-app/0.0.1/' }],
      });
      expect(read('apps/web/ui/chat/e2e/playwright.config.ts')).toContain('createE2EConfig({ cdn: {} })');
      expect(read('apps/web/ui/chat/e2e/tests/e2e/app.spec.ts')).toContain('checkA11y');
    });
  });

  describe('refusals leave the tree unchanged (FR-002)', () => {
    it.each(['Chat', '1chat', 'chat/room', ''])('refuses the invalid name %j', async (name) => {
      const before = changedPaths();
      await expect(createWebAppGenerator(tree, { name, skipInstall: true })).rejects.toThrow(`Invalid name "${name}"`);
      expect(changedPaths()).toEqual(before);
    });

    it.each(['shared', 'tooling'])('refuses the reserved scope %s', async (name) => {
      await expect(createWebAppGenerator(tree, { name, skipInstall: true })).rejects.toThrow('reserved scopes');
    });

    it.each([
      ['an existing app path', 'apps/web/ui/chat/app/package.json', '{"name":"x"}', 'apps/web/ui/chat/app already exists'],
      ['an existing page path', 'libs/web/pages/chat/package.json', '{"name":"x"}', 'libs/web/pages/chat already exists'],
      ['an existing e2e path', 'apps/web/ui/chat/e2e/package.json', '{"name":"x"}', 'apps/web/ui/chat/e2e already exists'],
      ['chat-app used elsewhere', 'apps/web/ui/other/app/package.json', '{"name":"chat-app"}', 'package name chat-app is already used by apps/web/ui/other/app'],
      ['chat-page used elsewhere', 'apps/web/ui/other/app/package.json', '{"name":"chat-page"}', 'package name chat-page is already used by apps/web/ui/other/app'],
      ['chat-e2e used elsewhere', 'apps/web/ui/other/e2e/package.json', '{"name":"chat-e2e"}', 'package name chat-e2e is already used by apps/web/ui/other/e2e'],
    ])('refuses %s', async (_case, path, content, message) => {
      tree.write(path, content);
      const before = changedPaths();
      await expect(createWebAppGenerator(tree, { name: 'chat', e2e: true, skipInstall: true })).rejects.toThrow(
        message,
      );
      expect(changedPaths()).toEqual(before);
    });
  });

  describe('install (FR-014)', () => {
    it('registers no install when skipInstall is set', async () => {
      expect(await createWebAppGenerator(tree, { name: 'chat', skipInstall: true })).toBeUndefined();
    });

    // A dry run discards the tree and never runs the callback: nothing reaches disk or pnpm
    it('writes only to the tree and installs only when Nx runs the callback', async () => {
      const callback = await createWebAppGenerator(tree, { name: 'chat' });
      expect(execSync).not.toHaveBeenCalled();
      callback?.();
      expect(execSync).toHaveBeenCalledWith('pnpm install', { stdio: 'inherit' });
    });
  });
});
