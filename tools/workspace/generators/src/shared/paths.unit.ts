import type { Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { assertNewProject } from './paths.ts';

const WORKSPACE_YAML = 'packages:\n  - "apps/web/ui/*/*"\n  - "libs/*/*/*"\n  - "!**/fixtures/**"\n';

describe('assertNewProject', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    tree.write('pnpm-workspace.yaml', WORKSPACE_YAML);
  });

  it('accepts a free root covered by a workspace glob', () => {
    expect(() => assertNewProject(tree, 'apps/web/ui/chat/app', 'chat-app')).not.toThrow();
  });

  it('rejects a root no glob covers, listing the globs', () => {
    expect(() => assertNewProject(tree, 'apps/chat', 'chat-app')).toThrow(
      'apps/chat is not covered by pnpm-workspace.yaml packages: apps/web/ui/*/*, libs/*/*/*, !**/fixtures/**',
    );
  });

  it('rejects a root inside a fixtures folder', () => {
    expect(() => assertNewProject(tree, 'libs/web/fixtures/x', 'x')).toThrow('is not covered');
  });

  it('rejects an existing project root', () => {
    tree.write('apps/web/ui/chat/app/package.json', '{"name":"other"}');
    expect(() => assertNewProject(tree, 'apps/web/ui/chat/app', 'chat-app')).toThrow(
      'apps/web/ui/chat/app already exists',
    );
  });

  it('rejects a package name used by a project at another path, naming it', () => {
    tree.write('libs/web/old/chat/package.json', '{"name":"chat-app"}');
    expect(() => assertNewProject(tree, 'apps/web/ui/chat/app', 'chat-app')).toThrow(
      'package name chat-app is already used by libs/web/old/chat',
    );
  });
});
