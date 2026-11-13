import { join } from 'node:path';
import type { ResolvedConfig } from './config.ts';
import { nodeOptions } from './node.ts';

const cwd = '/repo/apps/platform/svc';
const config: ResolvedConfig = { type: 'node', cwd, entry: join(cwd, 'src/main.ts'), chunks: [], assetInlineLimit: 8192, federation: false, bundleDependencies: false, external: [], files: [] };

describe('nodeOptions', () => {
  it('builds an unminified SSR entry with separate source maps', () => {
    const options = nodeOptions(config, '/repo', '/repo/dist/apps/platform/svc', () => {});
    expect(options).toMatchObject({
      configFile: false,
      ssr: { noExternal: true, target: 'node' },
      build: {
        outDir: '/repo/dist/apps/platform/svc',
        ssr: config.entry,
        target: 'node22',
        minify: false,
        sourcemap: true,
        rolldownOptions: { output: { entryFileNames: 'main.js', chunkFileNames: 'chunks/[name]-[hash].js' } },
      },
    });
    expect(options.define).toBeUndefined();
    expect(options.plugins?.map((plugin) => plugin && 'name' in plugin && plugin.name)).toEqual([
      'tools-build:no-css',
      'tools-build:deps',
    ]);
  });

  it('builds several entries as named inputs, each to <name>.js', () => {
    const entries = { main: join(cwd, 'src/main.ts'), 'lambda-handler': join(cwd, 'src/lambda-handler.ts') };
    const options = nodeOptions({ ...config, entries }, '/repo', '/repo/dist/apps/platform/svc', () => {});
    expect(options.build).toMatchObject({
      ssr: true,
      rolldownOptions: { input: entries, output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js' } },
    });
  });
});
