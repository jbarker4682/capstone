import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { planStack, rewriteLocations, writeHostPage } from './dev-stack.ts';

const COMMITTED_REGISTRY = 'apps/web/ui/host/app/registry/local.json';

export function main(argv: readonly string[]): number {
  try {
    const { values, positionals } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        root: { type: 'string' },
        cdn: { type: 'string' },
        'registry-out': { type: 'string' },
        version: { type: 'string' },
      },
    });
    const root = resolve(values.root ?? process.cwd());
    const cdn = values.cdn === undefined ? join(root, 'dist', 'cdn') : resolve(root, values.cdn);
    if (positionals[0] === 'host-page') {
      if (values.version === undefined || values.version === '') {throw new Error('dev-stack: host-page requires --version');}
      process.stdout.write(`${writeHostPage(root, cdn, values.version)}\n`);
      return 0;
    }
    if (positionals[0] !== 'plan') {throw new Error('dev-stack: use `dev-stack plan` or `dev-stack host-page`');}
    const registryOut = resolve(root, values['registry-out'] ?? join('.local', 'dev-up', 'registry.json'));
    const plan = planStack(root, cdn);
    const versions: Record<string, string> = {};
    for (const app of plan.web) {versions[app.id] = app.version;}
    const committed: unknown = JSON.parse(readFileSync(join(root, COMMITTED_REGISTRY), 'utf8'));
    mkdirSync(dirname(registryOut), { recursive: true });
    writeFileSync(registryOut, `${JSON.stringify(rewriteLocations(committed, versions), null, 2)}\n`);
    process.stdout.write(`${JSON.stringify({ ...plan, registry: registryOut })}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}
