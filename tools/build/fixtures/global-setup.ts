import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// Sample folder → app type; each sample is built with the real bin before any spec runs
export const SAMPLES = { web: 'web', service: 'node', platform: 'node' } as const;

export default function globalSetup(): void {
  const bin = join(import.meta.dirname, '../bin/build.js');
  for (const [sample, type] of Object.entries(SAMPLES)) {
    execFileSync(process.execPath, [bin, type], { cwd: join(import.meta.dirname, sample), stdio: 'inherit' });
  }
}
