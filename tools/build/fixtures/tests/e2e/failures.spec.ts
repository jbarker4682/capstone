import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'tools-test-e2e';
import { build, copySample, edit, outputOf, removeCopies, workspacePath } from './copies.ts';

const CASES = ['css', 'asset', 'unresolved', 'undeclared-web', 'undeclared-node', 'builtin', 'usage', 'stale', 'config'];

test.afterAll(() => {
  removeCopies(CASES);
});

function prepend(dir: string, file: string, line: string): void {
  edit(join(dir, file), (text) => `${line}\n${text}`);
}

function expectFailure(dir: string, args: string[], message: string | RegExp): void {
  const result = build(dir, args);
  expect(result.status).toBe(1);
  // Our message must be there; third-party plugins may add their own lines (e.g. Module Federation's
  // idle-timeout warning when a guard stops the build), which is not our contract
  if (typeof message === 'string') {expect(result.stderr).toContain(message);}
  else {expect(result.stderr).toMatch(message);}
  expect(existsSync(outputOf(dir))).toBe(false);
}

test('a CSS import fails naming the file', () => {
  const dir = copySample('web', 'css');
  writeFileSync(join(dir, 'src/app.css'), '.a { color: red; }\n');
  prepend(dir, 'src/main.tsx', "import './app.css';");
  expectFailure(
    dir,
    ['web'],
    `${workspacePath(dir, 'src/app.css')}: CSS files are not supported. Define styles in code from design tokens.`,
  );
});

test('an asset over the inline limit fails naming file, size, and limit', () => {
  const dir = copySample('web', 'asset');
  writeFileSync(join(dir, 'src/big.png'), Buffer.alloc(20480, 1));
  prepend(dir, 'src/main.tsx', "import big from './big.png';\nconsole.log(big);");
  expectFailure(
    dir,
    ['web'],
    `${workspacePath(dir, 'src/big.png')} is 20480 bytes, over the 8192-byte inline limit. Host it externally (shell or CDN) and reference it by URL.`,
  );
});

test('an unresolved import fails naming the specifier and importer', () => {
  const dir = copySample('web', 'unresolved');
  prepend(dir, 'src/main.tsx', "import './missing.ts';");
  expectFailure(dir, ['web'], /Could not resolve '\.\/missing\.ts' in src\/main\.tsx/);
});

test('an undeclared package fails in a web build', () => {
  const dir = copySample('web', 'undeclared-web');
  prepend(dir, 'src/main.tsx', "import 'zod';");
  expectFailure(
    dir,
    ['web'],
    `'zod' is imported by ${workspacePath(dir, 'src/main.tsx')} but not declared in dependencies of ${workspacePath(dir, 'package.json')}`,
  );
});

test('an undeclared package fails in a node build', () => {
  const dir = copySample('platform', 'undeclared-node');
  prepend(dir, 'src/main.ts', "import 'react';");
  expectFailure(
    dir,
    ['node'],
    `'react' is imported by ${workspacePath(dir, 'src/main.ts')} but not declared in dependencies of ${workspacePath(dir, 'package.json')}`,
  );
});

test('a Node built-in fails in a web build', () => {
  const dir = copySample('web', 'builtin');
  prepend(dir, 'src/main.tsx', "import 'node:fs';");
  expectFailure(dir, ['web'], `Node built-in 'node:fs' imported by ${workspacePath(dir, 'src/main.tsx')} in a web build`);
});

test('a missing type argument prints usage', () => {
  const dir = copySample('web', 'usage');
  expectFailure(dir, [], 'usage: build <web|node|package>');
});

test('a bundling failure removes the previous output', () => {
  const dir = copySample('web', 'stale');
  expect(build(dir, ['web']).status).toBe(0);
  prepend(dir, 'src/main.tsx', "import './missing.ts';");
  expectFailure(dir, ['web'], /Could not resolve/);
});

test('a config error keeps the previous output', () => {
  const dir = copySample('web', 'config');
  expect(build(dir, ['web']).status).toBe(0);
  writeFileSync(join(dir, 'build.config.ts'), "export const config = { output: 'x' };\n");
  const result = build(dir, ['web']);
  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toBe("build.config.ts: unknown field 'output'");
  expect(existsSync(join(outputOf(dir), 'main.js'))).toBe(true);
});
