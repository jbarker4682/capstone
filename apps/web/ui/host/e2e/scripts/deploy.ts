// Deploys already-built output (Nx builds it first: e2e-deploy dependsOn) into the test CDN, as CI would deploy a preview
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { E2E_CDN } from './cdn.ts';
import { fixtureApps } from './fixture-apps.ts';

const e2e = resolve(import.meta.dirname, '..');
const host = resolve(e2e, '../app');
const sample = resolve(e2e, '../../design-system-sample/app');
const bin = (name: string) => join(e2e, 'node_modules/.bin', name);

function run(name: string, args: string[], cwd: string): void {
  execFileSync(bin(name), args, { cwd, stdio: 'inherit' });
}

// publish never overwrites a version, so every run deploys into an empty CDN
rmSync(E2E_CDN, { recursive: true, force: true });
mkdirSync(E2E_CDN, { recursive: true });

run('publish', ['--cdn', E2E_CDN], sample);
// A second version the registry never points at: the override tests load it by override only
run('publish', ['--version', '0.0.2', '--cdn', E2E_CDN], sample);
for (const app of fixtureApps()) run('publish', ['--cdn', E2E_CDN], app);
run('publish', ['--host', '--cdn', E2E_CDN], host);
run('release', ['--registry', 'fixtures/registry.json', '--cdn', E2E_CDN], e2e);
