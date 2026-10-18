import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// Builds the sample micro-frontend with the workspace build tool before any spec runs
export default function globalSetup(): void {
  const bin = join(import.meta.dirname, '../node_modules/.bin/build');
  execFileSync(bin, ['web'], { cwd: join(import.meta.dirname, 'sample-app'), stdio: 'inherit' });
}
