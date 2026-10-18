import { rmSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { build, createLogger, type InlineConfig, type Logger } from 'vite';
import { parseAppType, resolveConfig } from './config.ts';
import { findWorkspaceRoot, outputDir } from './paths.ts';
import { webOptions } from './web.ts';

// The CLI prints the one failure message itself, so Vite's own error lines are dropped
function quietLogger(): Logger {
  const logger = createLogger('warn');
  return { ...logger, error: () => {} };
}

async function run(args: readonly string[], cwd: string): Promise<void> {
  const type = parseAppType(args);
  const root = findWorkspaceRoot(cwd);
  const outDir = outputDir(cwd, root);
  rmSync(outDir, { recursive: true, force: true });
  try {
    const config = await resolveConfig(type, cwd);
    if (type === 'node') throw new Error('build node: not implemented yet');
    const options: InlineConfig = { ...webOptions(config, root, outDir), customLogger: quietLogger() };
    await build(options);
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
