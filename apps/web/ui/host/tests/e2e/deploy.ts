// Deploys already-built output (Nx builds it first: e2e-deploy dependsOn) into the test CDN, as CI would deploy a preview
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { E2E_CDN } from './cdn.ts';

const host = resolve(import.meta.dirname, '../..');
const sample = resolve(host, '../design-system-sample');
const bin = (name: string) => join(host, 'node_modules/.bin', name);

function run(name: string, args: string[], cwd: string): void {
  execFileSync(bin(name), args, { cwd, stdio: 'inherit' });
}

// publish never overwrites a version, so every run deploys into an empty CDN
rmSync(E2E_CDN, { recursive: true, force: true });
mkdirSync(E2E_CDN, { recursive: true });

run('publish', ['--cdn', E2E_CDN], sample);
run('publish', ['--host', '--cdn', E2E_CDN], host);
run('release', ['--registry', 'tests/e2e/fixtures/registry.json', '--cdn', E2E_CDN], host);
