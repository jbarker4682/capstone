import assert from 'node:assert/strict';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { findWorkspaceRoot, isCI, reportDir } from './reports.ts';

const root = findWorkspaceRoot();
const originalCI = process.env['CI'];

afterEach(() => {
  if (originalCI === undefined) delete process.env['CI'];
  else process.env['CI'] = originalCI;
});

test('finds the workspace root from a nested directory', () => {
  assert.equal(findWorkspaceRoot(join(root, 'tools', 'test', 'common', 'src')), root);
});

test('mirrors the project path under dist/reports', () => {
  assert.equal(reportDir('e2e', join(root, 'apps', 'web', 'ui', 'foo')), join(root, 'dist/reports/apps/web/ui/foo/e2e'));
});

test('detects CI from the environment', () => {
  process.env['CI'] = '1';
  assert.equal(isCI(), true);
  delete process.env['CI'];
  assert.equal(isCI(), false);
});
