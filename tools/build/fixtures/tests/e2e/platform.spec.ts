import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'tools-test-e2e';
import { deploy, installedVersion, outputOf } from './deploy.ts';

function run(dir: string, stubFail: boolean) {
  const env = { ...process.env };
  delete env['STUB_FAIL'];
  if (stubFail) {env['STUB_FAIL'] = '1';}
  return spawnSync(process.execPath, ['main.js'], { cwd: dir, env, encoding: 'utf8' });
}

test('lists the bundled library dependency in its manifest', () => {
  const manifest: unknown = JSON.parse(readFileSync(join(outputOf('platform'), 'package.json'), 'utf8'));
  expect(manifest).toMatchObject({ name: 'sample-platform', dependencies: { zod: installedVersion('zod', 'sample-lib') } });
});

test('exits 0 with the stubbed answer, and 1 when the model fails', () => {
  const dir = deploy('platform', test.info().outputDir);

  const ok = run(dir, false);
  expect(ok.status).toBe(0);
  expect(ok.stdout.trim()).toBe('stubbed: Hello, platform');

  const failed = run(dir, true);
  expect(failed.status).toBe(1);
  expect(failed.stderr.trim()).toBe('stub model unavailable');
});
