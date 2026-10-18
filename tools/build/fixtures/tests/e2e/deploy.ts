import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

export function outputOf(sample: string): string {
  return resolve(import.meta.dirname, '../../../../../dist/tools/build/fixtures', sample);
}

// Simulates a deploy: copy the build output elsewhere and install only its manifest's dependencies
export function deploy(sample: string, target: string): string {
  const dir = join(target, 'deploy');
  cpSync(outputOf(sample), dir, { recursive: true });
  execFileSync('pnpm', ['install', '--prod', '--offline', '--ignore-workspace'], { cwd: dir, stdio: 'pipe' });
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
      if (data.toString().includes('listening')) done(child);
    });
    child.once('exit', (code) => fail(new Error(`service exited with ${code}: ${stderr}`)));
  });
}

export function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((done) => {
    child.once('exit', () => done());
    child.kill();
  });
}
