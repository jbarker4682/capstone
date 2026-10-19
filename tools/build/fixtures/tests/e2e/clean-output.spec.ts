import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'tools-test-e2e';
import { build, copySample, edit, outputFiles, outputOf, removeCopies } from './copies.ts';

const CASES = ['rebuild', 'strip-only', 'small-asset'];

test.afterAll(() => {
  removeCopies(CASES);
});

test('a rebuild leaves no chunk from a removed lazy file', () => {
  const dir = copySample('web', 'rebuild');
  const main = join(dir, 'src/main.tsx');
  const original = readFileSync(main, 'utf8');
  writeFileSync(join(dir, 'src/extra.ts'), "export const extra = 'extra';\n");
  edit(main, (text) => `${text}\nexport const loadExtra = () => import('./extra.ts');\n`);
  expect(build(dir, ['web']).status).toBe(0);
  expect(outputFiles(dir).some((file) => file.startsWith('chunks/extra-'))).toBe(true);

  writeFileSync(main, original);
  rmSync(join(dir, 'src/extra.ts'));
  expect(build(dir, ['web']).status).toBe(0);
  expect(outputFiles(dir).some((file) => file.startsWith('chunks/extra-'))).toBe(false);
});

test('type errors do not fail the build, and test files never reach the output', () => {
  const dir = copySample('web', 'strip-only');
  edit(join(dir, 'src/main.tsx'), (text) => `${text}\nexport const stripOnly: number = 'strip-only';\n`);
  writeFileSync(join(dir, 'src/main.unit.tsx'), 'export {};\n');
  writeFileSync(join(dir, 'src/main.spec.ts'), 'export {};\n');
  const result = build(dir, ['web']);
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  expect(outputFiles(dir).filter((file) => /\.(spec|unit)\./.test(file))).toEqual([]);
});

test('a small asset is inlined into the JavaScript', () => {
  const dir = copySample('web', 'small-asset');
  writeFileSync(join(dir, 'src/dot.png'), Buffer.alloc(500, 1));
  edit(join(dir, 'src/main.tsx'), (text) => `${text}\nimport dot from './dot.png';\nexport { dot };\n`);
  expect(build(dir, ['web']).status).toBe(0);
  // Only JavaScript plus the federation metadata: the asset became part of the code
  // Our output rule: nothing but JavaScript and the federation metadata tools-build allows
  const ALLOWED = ['.vite/manifest.json', 'mf-manifest.json', 'mf-stats.json'];
  expect(outputFiles(dir).filter((file) => !file.endsWith('.js') && !ALLOWED.includes(file))).toEqual([]);
  expect(readFileSync(join(outputOf(dir), 'main.js'), 'utf8')).toContain('data:image/png;base64,');
});
