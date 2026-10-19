import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Sample folder → app type; each sample is built with the real bin before any spec runs
export const SAMPLES = { web: 'web', 'shell-loader': 'web', service: 'node', platform: 'node' } as const;

export default function globalSetup(): void {
  // Copies left by an interrupted run (specs remove their own in afterAll)
  rmSync(join(import.meta.dirname, '.tmp'), { recursive: true, force: true });
  rmSync(resolve(import.meta.dirname, '../../../dist/tools/build/fixtures/.tmp'), { recursive: true, force: true });

  const bin = join(import.meta.dirname, '../bin/build.js');
  for (const [sample, type] of Object.entries(SAMPLES)) {
    execFileSync(process.execPath, [bin, type], { cwd: join(import.meta.dirname, sample), stdio: 'inherit' });
  }
}
