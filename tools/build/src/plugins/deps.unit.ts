import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyImport, installedVersion, packageName, type PackageRuntime } from './deps.ts';

let root: string;
let importer: string;
const owner = () => join(root, 'app/package.json');

function writeJson(file: string, value: unknown): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'tools-build-deps-'));
  writeJson(owner(), {
    name: 'app',
    dependencies: { zod: '^4', '@scope/pkg': '^1', lib: 'workspace:*', linked: 'link:../linked', '@pub/pkg': 'workspace:^' },
    peerDependencies: { react: '^19' },
  });
  writeJson(join(root, 'node_modules/zod/package.json'), { name: 'zod', version: '4.6.5' });
  writeJson(join(root, 'node_modules/@scope/pkg/package.json'), { name: '@scope/pkg', version: '1.2.3' });
  writeJson(join(root, 'node_modules/react/package.json'), { name: 'react', version: '19.3.1' });
  writeJson(join(root, 'node_modules/lib/package.json'), { name: 'lib', nx: { tags: ['type:util'] } });
  writeJson(join(root, 'node_modules/@pub/pkg/package.json'), { name: '@pub/pkg', nx: { tags: ['type:package'] } });
  importer = join(root, 'app/src/main.ts');
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('packageName', () => {
  it.each([
    ['zod', 'zod'],
    ['zod/mini', 'zod'],
    ['@scope/pkg', '@scope/pkg'],
    ['@scope/pkg/server/mcp.js', '@scope/pkg'],
  ])('%s → %s', (specifier, name) => {
    expect(packageName(specifier)).toBe(name);
  });
});

describe('installedVersion', () => {
  it('walks up to the installed package', () => {
    expect(installedVersion('zod', join(root, 'app'))).toBe('4.6.5');
  });

  it('throws when the package is not installed', () => {
    expect(() => installedVersion('missing', join(root, 'app'))).toThrow("'missing' is not installed");
  });
});

describe('classifyImport', () => {
  it.each(['./local.ts', '/abs/file.ts', '\0virtual', '#internal', 'data:text/javascript,1'])('skips %s', (source) => {
    expect(classifyImport(source, importer, 'node', root)).toEqual({ kind: 'skip' });
  });

  it('skips imports made inside node_modules and entry points', () => {
    expect(classifyImport('react', join(root, 'node_modules/x/index.js'), 'web', root)).toEqual({ kind: 'skip' });
    expect(classifyImport('react', undefined, 'web', root)).toEqual({ kind: 'skip' });
  });

  it('skips self imports by package name', () => {
    expect(classifyImport('app/thing', importer, 'node', root)).toEqual({ kind: 'skip' });
  });

  it('keeps built-ins external for node and rejects them for web', () => {
    expect(classifyImport('node:fs', importer, 'node', root)).toEqual({ kind: 'external' });
    expect(classifyImport('fs', importer, 'web', root)).toEqual({
      kind: 'error',
      message: "Node built-in 'fs' imported by app/src/main.ts in a web build",
    });
  });

  it('rejects undeclared packages', () => {
    expect(classifyImport('zod-extra', `${importer}?x`, 'web', root)).toEqual({
      kind: 'error',
      message: "'zod-extra' is imported by app/src/main.ts but not declared in dependencies of app/package.json",
    });
  });

  it('accepts peer dependencies like dependencies', () => {
    expect(classifyImport('react', importer, 'web', root)).toEqual({ kind: 'bundle' });
    expect(classifyImport('react/jsx-runtime', importer, 'node', root)).toEqual({
      kind: 'external',
      use: { pkg: 'react', version: '19.3.1', owner: owner() },
    });
  });

  it('bundles workspace and linked libraries for both types', () => {
    for (const type of ['web', 'node'] as const) {
      expect(classifyImport('lib', importer, type, root)).toEqual({ kind: 'bundle' });
      expect(classifyImport('linked/sub', importer, type, root)).toEqual({ kind: 'bundle' });
    }
  });

  it('bundles packages for web and records them as external for node', () => {
    expect(classifyImport('zod', importer, 'web', root)).toEqual({ kind: 'bundle' });
    expect(classifyImport('@scope/pkg/server.js', importer, 'node', root)).toEqual({
      kind: 'external',
      use: { pkg: '@scope/pkg', version: '1.2.3', owner: owner() },
    });
  });

  describe('packages (spec 009 contracts/package-tooling.md)', () => {
    it('keeps node built-ins external only in a node package', () => {
      expect(classifyImport('node:path', importer, 'package', root, 'node')).toEqual({ kind: 'external' });
      const runtimes: PackageRuntime[] = ['browser', 'agnostic'];
      for (const runtime of runtimes) {
        expect(classifyImport('node:path', importer, 'package', root, runtime)).toEqual({
          kind: 'error',
          message: `Node built-in 'node:path' imported by app/src/main.ts in a ${runtime} package`,
        });
      }
    });

    it('keeps declared dependencies and peers external', () => {
      expect(classifyImport('zod', importer, 'package', root, 'agnostic')).toEqual({ kind: 'external' });
      expect(classifyImport('react/jsx-runtime', importer, 'package', root, 'browser')).toEqual({ kind: 'external' });
    });

    it('keeps another workspace package external', () => {
      expect(classifyImport('@pub/pkg', importer, 'package', root, 'agnostic')).toEqual({ kind: 'external' });
    });

    it('rejects a workspace library', () => {
      expect(classifyImport('lib', importer, 'package', root, 'agnostic')).toEqual({
        kind: 'error',
        message: "'lib' imported by app/src/main.ts is a workspace library or app; a package can depend only on other packages",
      });
    });

    it('rejects undeclared packages', () => {
      expect(classifyImport('zod-extra', importer, 'package', root, 'agnostic')).toMatchObject({ kind: 'error' });
    });
  });
});
