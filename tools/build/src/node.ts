import { cpSync } from 'node:fs';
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
      // Several entries go in as named inputs, each written as <name>.js; one entry keeps the main.js name
      ssr: config.entries ? true : config.entry,
      target: 'node22',
      rolldownOptions: {
        // The deps plugin skips imports made inside packages, so a package another package imports (pg-native from
        // pg) is kept out here; it stays a lazy require in the output (spec 011 spike T001)
        external: config.external,
        ...(config.entries && { input: config.entries }),
        output: {
          entryFileNames: config.entries ? '[name].js' : 'main.js',
          chunkFileNames: 'chunks/[name]-[hash].js',
        },
      },
    },
  };
}

/** Each `files` entry and where it lands under the output folder. */
export function nodeFiles(config: ResolvedConfig, outDir: string): { from: string; to: string }[] {
  return config.files.map((file) => ({ from: file.from, to: join(outDir, file.to) }));
}

/** Copies each `files` entry into the output; file modes carry over, so an executable script stays executable. */
export function copyNodeFiles(config: ResolvedConfig, outDir: string): void {
  for (const { from, to } of nodeFiles(config, outDir)) {cpSync(from, to, { recursive: true });}
}
