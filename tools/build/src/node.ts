import { join } from 'node:path';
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
  const bundling = { bundleDependencies: config.bundleDependencies, external: config.external };
  return {
    configFile: false,
    root: config.cwd,
    publicDir: false,
    logLevel: 'warn',
    mode: 'production',
    plugins: [noCssPlugin(root), depsPlugin('node', root, onExternal, 'node', bundling)],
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
        // The deps plugin skips imports made inside packages, so a package another package imports (pg-native from
        // pg) is kept out here; it stays a lazy require in the output (spec 011 spike T001)
        external: config.external,
        output: { entryFileNames: 'main.js', chunkFileNames: 'chunks/[name]-[hash].js' },
      },
    },
  };
}

/** Each `files` entry and where it lands under the output folder. */
export function nodeFiles(config: ResolvedConfig, outDir: string): { from: string; to: string }[] {
  return config.files.map((file) => ({ from: file.from, to: join(outDir, file.to) }));
}
