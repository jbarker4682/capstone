// Builds the test micro-frontends with the workspace build tool; they are plain folders, not Nx projects.
// Their output lands in dist/{this project}/fixtures, outside any app's build output, which build empties first
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fixtureApps } from './fixture-apps.ts';

const bin = join(resolve(import.meta.dirname, '..'), 'node_modules/.bin/build');

for (const app of fixtureApps()) {
  execFileSync(bin, ['web'], { cwd: app, stdio: 'inherit' });
}
