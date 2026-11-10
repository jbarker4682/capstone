import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ResolvedConfig } from '../config.ts';
import { assertPackageFiles, packageOptions, packageRuntime } from '../package.ts';
import type { PackageRuntime } from '../plugins/deps.ts';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tools-build-package-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const config = (): ResolvedConfig => ({
  type: 'package',
  cwd: dir,
  entry: join(dir, 'src/index.ts'),
  chunks: [],
  assetInlineLimit: 8192,
  federation: false,
  bundleDependencies: false,
  external: [],
  files: [],
});

describe('packageRuntime', () => {
  it.each(['node', 'browser', 'agnostic'])('reads runtime:%s from nx.tags', (runtime) => {
    expect(packageRuntime({ nx: { tags: ['scope:shared', 'type:package', `runtime:${runtime}`] } })).toBe(runtime);
  });

  it.each([
    ['no runtime tag', ['type:package']],
    ['an unknown runtime', ['runtime:deno']],
    ['two runtimes', ['runtime:node', 'runtime:browser']],
  ])('refuses %s', (_case, tags) => {
    expect(() => packageRuntime({ nx: { tags } })).toThrow(
      'package.json: nx.tags needs exactly one of runtime:node, runtime:browser, runtime:agnostic',
    );
  });
});

describe('assertPackageFiles', () => {
  it('passes with LICENSE and README.md', () => {
    writeFileSync(join(dir, 'LICENSE'), 'MIT');
    writeFileSync(join(dir, 'README.md'), '# x');
    expect(() => assertPackageFiles(dir)).not.toThrow();
  });

  it('names every missing file', () => {
    expect(() => assertPackageFiles(dir)).toThrow('a package needs LICENSE and README.md next to its package.json');
    writeFileSync(join(dir, 'LICENSE'), 'MIT');
    expect(() => assertPackageFiles(dir)).toThrow('a package needs README.md next to its package.json');
  });
});

describe('packageOptions', () => {
  beforeEach(() => mkdirSync(join(dir, 'src')));

  it('emits one ESM dist/index.js', () => {
    const { build } = packageOptions(config(), dir, join(dir, 'dist'), 'agnostic');
    expect(build?.outDir).toBe(join(dir, 'dist'));
    expect(build?.emptyOutDir).toBe(true);
    expect(build?.lib).toMatchObject({ entry: join(dir, 'src/index.ts'), formats: ['es'] });
    expect(build?.rolldownOptions?.output).toMatchObject({ entryFileNames: 'index.js' });
  });

  it('targets Node for a node package', () => {
    const options = packageOptions(config(), dir, join(dir, 'dist'), 'node');
    expect(options.build?.target).toBe('node22');
    expect(options.build?.ssr).toBe(join(dir, 'src/index.ts'));
    expect(options.ssr?.target).toBe('node');
  });

  it.each<[PackageRuntime, string]>([
    ['browser', 'browser'],
    ['agnostic', 'neutral'],
  ])('builds a %s package for platform %s', (runtime, platform) => {
    const options = packageOptions(config(), dir, join(dir, 'dist'), runtime);
    expect(options.build?.target).toBe('es2022');
    expect(options.build?.ssr).toBeUndefined();
    expect(options.build?.rolldownOptions).toMatchObject({ platform });
  });
});
