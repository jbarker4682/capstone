import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, createLogger, type InlineConfig, type Logger } from 'vite';
import { formatError } from './errors.ts';
import { federationOptions, type FederatedPackage } from './federation.ts';
import { parseAppType, resolveConfig, type ResolvedConfig } from './config.ts';
import { collectDependencies, createManifest, type AppPackage } from './manifest.ts';
import { runExtractor } from './api-extractor.ts';
import { nodeFiles, nodeOptions } from './node.ts';
import { assertPackageFiles, packageOptions, packageRuntime, readManifest } from './package.ts';
import { findWorkspaceRoot, outputDir } from './paths.ts';
import type { ExternalUse } from './plugins/deps.ts';
import { disallowedOutput, outputMessage } from './plugins/output.ts';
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
  for (const { from, to } of nodeFiles(config, outDir)) cpSync(from, to, { recursive: true });
}

async function buildWeb(config: ResolvedConfig, root: string, outDir: string): Promise<void> {
  const packageFile = join(config.cwd, 'package.json');
  const federated = config.federation
    ? federationOptions(JSON.parse(readFileSync(packageFile, 'utf8')) as FederatedPackage, packageFile, config.entry)
    : undefined;
  await bundle(webOptions(config, root, outDir, federated));
  // Some plugin output is written after the bundle hooks, so the folder itself is checked
  const disallowed = disallowedOutput(outDir);
  if (disallowed.length > 0) throw new Error(disallowed.map(outputMessage).join('\n'));
}

// A package builds into its own dist/ (npm convention, research R10): code from Vite, types rolled up by API Extractor
async function buildPackage(config: ResolvedConfig, root: string, outDir: string): Promise<void> {
  const manifest = readManifest(config.cwd);
  await bundle(packageOptions(config, root, outDir, packageRuntime(manifest)));
  runExtractor(config.cwd, manifest.name ?? 'package', { kind: 'rollup' });
}

async function run(args: readonly string[], cwd: string): Promise<void> {
  const type = parseAppType(args);
  const root = findWorkspaceRoot(cwd);
  const outDir = type === 'package' ? join(cwd, 'dist') : outputDir(cwd, root);
  // Usage and config errors leave the last good output alone; anything after this point leaves none
  const config = await resolveConfig(type, cwd);
  if (type === 'package') {
    packageRuntime(readManifest(cwd));
    assertPackageFiles(cwd);
  }
  rmSync(outDir, { recursive: true, force: true });
  try {
    if (type === 'web') await buildWeb(config, root, outDir);
    else if (type === 'node') await buildNode(config, root, outDir);
    else await buildPackage(config, root, outDir);
  } catch (error) {
    rmSync(outDir, { recursive: true, force: true });
    throw error;
  }
}

try {
  await run(process.argv.slice(2), process.cwd());
} catch (error) {
  console.error(formatError(error));
  process.exitCode = 1;
}
