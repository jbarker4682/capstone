import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { InlineConfig } from 'vite';
import type { ResolvedConfig } from './config.ts';
import { depsPlugin, type PackageRuntime } from './plugins/deps.ts';
import { noCssPlugin } from './plugins/no-css.ts';

export interface PackageManifest {
  name?: string;
  nx?: { tags?: string[] };
}

const RUNTIMES: readonly PackageRuntime[] = ['node', 'browser', 'agnostic'];

function isRuntime(value: string): value is PackageRuntime {
  return RUNTIMES.some((runtime) => runtime === value);
}

export function readManifest(cwd: string): PackageManifest {
  return JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as PackageManifest;
}

// The runtime tag is the one declaration of where code runs (ADR 0030); the package build follows it too
export function packageRuntime(manifest: PackageManifest): PackageRuntime {
  const tags = manifest.nx?.tags ?? [];
  const runtimes = tags.filter((tag) => tag.startsWith('runtime:')).map((tag) => tag.slice('runtime:'.length));
  const [runtime] = runtimes;
  if (runtimes.length !== 1 || runtime === undefined || !isRuntime(runtime)) {
    throw new Error(`package.json: nx.tags needs exactly one of ${RUNTIMES.map((r) => `runtime:${r}`).join(', ')}`);
  }
  return runtime;
}

export function assertPackageFiles(cwd: string): void {
  const missing = ['LICENSE', 'README.md'].filter((file) => !existsSync(join(cwd, file)));
  if (missing.length > 0) {throw new Error(`a package needs ${missing.join(' and ')} next to its package.json`);}
}

// Library mode: one ESM entry; every declared dependency stays external (contracts/package-tooling.md)
export function packageOptions(
  config: ResolvedConfig,
  root: string,
  outDir: string,
  runtime: PackageRuntime,
): InlineConfig {
  const node = runtime === 'node';
  return {
    configFile: false,
    root: config.cwd,
    publicDir: false,
    logLevel: 'warn',
    mode: 'production',
    plugins: [noCssPlugin(root), depsPlugin('package', root, undefined, runtime)],
    ...(node && { ssr: { target: 'node' } }),
    build: {
      outDir,
      emptyOutDir: true,
      copyPublicDir: false,
      minify: false,
      sourcemap: true,
      target: node ? 'node22' : 'es2022',
      ...(node && { ssr: config.entry }),
      lib: { entry: config.entry, formats: ['es'], fileName: () => 'index.js' },
      rolldownOptions: {
        ...(!node && { platform: runtime === 'agnostic' ? 'neutral' : 'browser' }),
        output: { entryFileNames: 'index.js', chunkFileNames: 'chunks/[name]-[hash].js' },
      },
    },
  };
}
