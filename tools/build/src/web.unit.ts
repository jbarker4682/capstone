import { join } from 'node:path';
import type { ResolvedConfig } from './config.ts';
import { chunkGroups, webOptions } from './web.ts';

const cwd = '/repo/apps/web/ui/app';
const config: ResolvedConfig = {
  type: 'web',
  cwd,
  entry: join(cwd, 'src/main.tsx'),
  chunks: [{ name: 'catalog', paths: [join(cwd, 'src/catalog'), join(cwd, 'src/extra.tsx')] }],
  assetInlineLimit: 8192,
  federation: false,
  bundleDependencies: false,
  external: [],
  files: [],
};

describe('chunkGroups', () => {
  it('matches files inside the listed folders and the listed files only', () => {
    const [group] = chunkGroups(config);
    expect(group?.name).toBe('catalog');
    expect(group?.test(join(cwd, 'src/catalog/Card.tsx'))).toBe(true);
    expect(group?.test(join(cwd, 'src/extra.tsx'))).toBe(true);
    expect(group?.test(join(cwd, 'src/catalogue/Card.tsx'))).toBe(false);
    expect(group?.test(join(cwd, 'src/main.tsx'))).toBe(false);
  });
});

describe('webOptions', () => {
  it('builds a minified JavaScript-only library entry into the output folder', () => {
    const options = webOptions(config, '/repo', '/repo/dist/apps/web/ui/app');
    expect(options).toMatchObject({
      configFile: false,
      publicDir: false,
      define: { 'process.env.NODE_ENV': '"production"' },
      build: {
        outDir: '/repo/dist/apps/web/ui/app',
        minify: true,
        sourcemap: false,
        lib: { entry: config.entry, formats: ['es'] },
        rolldownOptions: {
          preserveEntrySignatures: 'allow-extension',
          output: { entryFileNames: 'main.js', chunkFileNames: 'chunks/[name]-[hash].js' },
        },
      },
    });
    expect(options.plugins?.map((plugin) => plugin && 'name' in plugin && plugin.name)).toEqual([
      'tools-build:no-css',
      'tools-build:deps',
      'tools-build:assets',
    ]);
  });

  it('adds code-splitting groups only when chunks are configured', () => {
    const output = (cfg: ResolvedConfig) => {
      const out = webOptions(cfg, '/repo', '/out').build?.rolldownOptions?.output;
      return Array.isArray(out) ? out[0] : out;
    };
    expect(output(config)).toHaveProperty('codeSplitting.includeDependenciesRecursively', false);
    expect(output({ ...config, chunks: [] })).not.toHaveProperty('codeSplitting');
  });
});

describe('webOptions with federation', () => {
  it('keeps the guards first and adds the federation plugins after them', () => {
    const options = webOptions(config, '/repo', '/out', {
      name: 'app',
      filename: 'remoteEntry.js',
      exposes: { './mount': config.entry },
      shared: {},
      manifest: true,
      dts: false,
    });
    const plugins = options.plugins ?? [];
    expect(plugins.slice(0, 3).map((plugin) => plugin && 'name' in plugin && plugin.name)).toEqual([
      'tools-build:no-css',
      'tools-build:deps',
      'tools-build:assets',
    ]);
    expect(plugins.length).toBeGreaterThan(3);
  });
});
