import { sep } from 'node:path';
import { federation, type ModuleFederationOptions } from '@module-federation/vite';
import type { InlineConfig } from 'vite';
import type { ResolvedConfig } from './config.ts';
import { assetsPlugin } from './plugins/assets.ts';
import { depsPlugin } from './plugins/deps.ts';
import { noCssPlugin } from './plugins/no-css.ts';

export interface ChunkGroup {
  name: string;
  test: (id: string) => boolean;
}

export function chunkGroups(config: ResolvedConfig): ChunkGroup[] {
  return config.chunks.map(({ name, paths }) => ({
    name,
    test: (id) => paths.some((path) => id === path || id.startsWith(path + sep)),
  }));
}

export function webOptions(
  config: ResolvedConfig,
  root: string,
  outDir: string,
  federated?: ModuleFederationOptions,
): InlineConfig {
  const groups = chunkGroups(config);
  return {
    configFile: false,
    root: config.cwd,
    publicDir: false,
    logLevel: 'warn',
    mode: 'production',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      noCssPlugin(root),
      depsPlugin('web', root),
      assetsPlugin(config.assetInlineLimit, root),
      ...(federated ? [federation(federated)] : []),
    ],
    build: {
      outDir,
      emptyOutDir: true,
      copyPublicDir: false,
      minify: true,
      sourcemap: false,
      lib: { entry: config.entry, formats: ['es'], fileName: () => 'main.js' },
      rolldownOptions: {
        // Named groups without eager dependency capture need extra (internal) entry exports
        preserveEntrySignatures: 'allow-extension',
        output: {
          minify: true,
          entryFileNames: 'main.js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          ...(groups.length > 0 && { codeSplitting: { includeDependenciesRecursively: false, groups } }),
        },
      },
    },
  };
}
