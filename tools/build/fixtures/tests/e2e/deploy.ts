import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, readFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

const fixtures = resolve(import.meta.dirname, '../..');

export function outputOf(sample: string): string {
  return resolve(import.meta.dirname, '../../../../../dist/tools/build/fixtures', sample);
}

// The version that resolves from the sample declaring the package: what the build must record in the manifest
export function installedVersion(name: string, owner: string): string {
  const manifest = findPackageJSON(name, join(fixtures, owner, 'package.json'));
  if (!manifest) {throw new Error(`${name} does not resolve from the ${owner} sample`);}
  const parsed: unknown = JSON.parse(readFileSync(manifest, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || !('version' in parsed) || typeof parsed.version !== 'string') {
    throw new Error(`${manifest} has no version`);
  }
  return parsed.version;
}

// Simulates a deploy: copy the build output elsewhere and install only its manifest's dependencies.
// --prefer-offline, not --offline: the folder has no lockfile, so pnpm needs each package's metadata, and a fresh CI
// runner restores only the store, not the metadata cache (pnpm cacheDir); missing metadata is fetched, the rest is local
// (pnpm docs, install --prefer-offline; spec 013 proving run 43368626623, ERR_PNPM_NO_OFFLINE_META)
export function deploy(sample: string, target: string): string {
  const dir = join(target, 'deploy');
  cpSync(outputOf(sample), dir, { recursive: true });
  execFileSync('pnpm', ['install', '--prod', '--prefer-offline', '--ignore-workspace'], { cwd: dir, stdio: 'pipe' });
  return dir;
}

export function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => done(port));
    });
  });
}

export function startService(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['main.js'], {
    cwd: dir,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((done, fail) => {
    let stderr = '';
    child.stderr?.on('data', (data: Buffer) => (stderr += data.toString()));
    child.stdout?.on('data', (data: Buffer) => {
      if (data.toString().includes('listening')) {done(child);}
    });
    child.once('exit', (code) => fail(new Error(`service exited with ${code}: ${stderr}`)));
  });
}

export function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {return Promise.resolve();}
  return new Promise((done) => {
    child.once('exit', () => done());
    child.kill();
  });
}
