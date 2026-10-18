import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { build, createLogger, type InlineConfig, type Logger } from 'vite';
import { parseAppType, resolveConfig, type ResolvedConfig } from './config.ts';
import { collectDependencies, createManifest, type AppPackage } from './manifest.ts';
import { nodeOptions } from './node.ts';
import { findWorkspaceRoot, outputDir } from './paths.ts';
import type { ExternalUse } from './plugins/deps.ts';
import { webOptions } from './web.ts';

// The CLI prints the one failure message itself, so Vite's own error lines are dropped
function quietLogger(): Logger {
  const logger = createLogger('warn');
  return { ...logger, error: () => {} };
}

function bundle(options: InlineConfig): ReturnType<typeof build> {
  return build({ ...options, customLogger: quietLogger() });
}

async function buildNode(config: ResolvedConfig, root: string, outDir: string): Promise<void> {
  const uses: ExternalUse[] = [];
  await bundle(nodeOptions(config, root, outDir, (use) => uses.push(use)));
  const app = JSON.parse(readFileSync(join(config.cwd, 'package.json'), 'utf8')) as AppPackage;
  const manifest = createManifest(app, collectDependencies(uses, root));
  writeFileSync(join(outDir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

async function run(args: readonly string[], cwd: string): Promise<void> {
  const type = parseAppType(args);
  const root = findWorkspaceRoot(cwd);
  const outDir = outputDir(cwd, root);
  rmSync(outDir, { recursive: true, force: true });
  try {
    const config = await resolveConfig(type, cwd);
    if (type === 'web') await bundle(webOptions(config, root, outDir));
    else await buildNode(config, root, outDir);
  } catch (error) {
    rmSync(outDir, { recursive: true, force: true });
    throw error;
  }
}

try {
  await run(process.argv.slice(2), process.cwd());
} catch (error) {
  console.error(stripVTControlCharacters(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
