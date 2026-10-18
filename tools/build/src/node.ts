import type { InlineConfig } from 'vite';
import type { ResolvedConfig } from './config.ts';
import { depsPlugin, type ExternalUse } from './plugins/deps.ts';
import { noCssPlugin } from './plugins/no-css.ts';

export function nodeOptions(
  config: ResolvedConfig,
  root: string,
  outDir: string,
  onExternal: (use: ExternalUse) => void,
): InlineConfig {
  return {
    configFile: false,
    root: config.cwd,
    publicDir: false,
    logLevel: 'warn',
    mode: 'production',
    plugins: [noCssPlugin(root), depsPlugin('node', root, onExternal)],
    // Workspace libraries are bundled from source; the deps plugin marks packages and built-ins external first
    ssr: { noExternal: true, target: 'node' },
    build: {
      outDir,
      emptyOutDir: true,
      copyPublicDir: false,
      minify: false,
      sourcemap: true,
      ssr: config.entry,
      target: 'node22',
      rolldownOptions: {
        output: { entryFileNames: 'main.js', chunkFileNames: 'chunks/[name]-[hash].js' },
      },
    },
  };
}
