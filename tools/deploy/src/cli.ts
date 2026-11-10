import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildDir, defaultCdn, findWorkspaceRoot } from './paths.ts';
import { publish } from './publish.ts';
import { publishPackage } from './publish-package.ts';
import { release } from './release.ts';
import { createCdnServer, parseRoutes } from './serve.ts';

export type Command = 'publish' | 'publish-package' | 'release' | 'serve-cdn';

const DEFAULT_PORT = 4300;

function runPublish(args: string[], cwd: string): void {
  const { values } = parseArgs({
    args,
    options: { cdn: { type: 'string' }, version: { type: 'string' }, host: { type: 'boolean' } },
  });
  const root = findWorkspaceRoot(cwd);
  const target = publish({
    projectDir: cwd,
    buildDir: buildDir(cwd, root),
    cdn: values.cdn === undefined ? defaultCdn(root) : resolve(cwd, values.cdn),
    host: values.host ?? false,
    ...(values.version === undefined ? {} : { version: values.version }),
  });
  console.log(`published ${target}`);
}

function runPublishPackage(args: string[], cwd: string): void {
  const { values } = parseArgs({ args, options: { 'dry-run': { type: 'boolean' } } });
  console.log(publishPackage({ cwd, dryRun: values['dry-run'] ?? false }));
}

function runRelease(args: string[], cwd: string): void {
  const { values } = parseArgs({ args, options: { cdn: { type: 'string' }, registry: { type: 'string' } } });
  if (values.registry === undefined) throw new Error('release: --registry <file> is required');
  const root = findWorkspaceRoot(cwd);
  const target = release({
    registryFile: resolve(cwd, values.registry),
    cdn: values.cdn === undefined ? defaultCdn(root) : resolve(cwd, values.cdn),
  });
  console.log(`released ${target}`);
}

function runServe(args: string[], cwd: string): void {
  const { values } = parseArgs({
    args,
    options: { dir: { type: 'string' }, port: { type: 'string' }, route: { type: 'string', multiple: true } },
  });
  const dir = values.dir === undefined ? defaultCdn(findWorkspaceRoot(cwd)) : resolve(cwd, values.dir);
  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`serve-cdn: --port must be a port number, not ${values.port}`);
  const routes = parseRoutes(values.route ?? []);
  createCdnServer(dir, routes).listen(port, '127.0.0.1', () => console.log(`serving ${dir} at http://127.0.0.1:${port}`));
}

const COMMANDS: Record<Command, (args: string[], cwd: string) => void> = {
  publish: runPublish,
  'publish-package': runPublishPackage,
  release: runRelease,
  'serve-cdn': runServe,
};

export function main(command: Command): void {
  try {
    COMMANDS[command](process.argv.slice(2), process.cwd());
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
