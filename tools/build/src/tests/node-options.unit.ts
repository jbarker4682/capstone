import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateConfig, type AppType } from '../config.ts';
import { copyNodeFiles, nodeFiles, nodeOptions } from '../node.ts';
import { classifyImport } from '../plugins/deps.ts';

let cwd: string;

function writeJson(file: string, value: unknown): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

beforeAll(() => {
  cwd = mkdtempSync(join(tmpdir(), 'tools-build-node-options-'));
  mkdirSync(join(cwd, 'src'));
  writeFileSync(join(cwd, 'src/main.ts'), '');
  mkdirSync(join(cwd, 'migrations'));
  writeFileSync(join(cwd, 'notes.txt'), '');
  writeJson(join(cwd, 'package.json'), { name: 'svc', dependencies: { pg: '^8', zod: '^4', lib: 'workspace:*' } });
  writeJson(join(cwd, 'node_modules/pg/package.json'), { name: 'pg', version: '8.23.1' });
  writeJson(join(cwd, 'node_modules/zod/package.json'), { name: 'zod', version: '4.6.5' });
});

afterAll(() => {
  rmSync(cwd, { recursive: true, force: true });
});

describe('node build options in build.config.ts', () => {
  it('default to today’s behavior', () => {
    expect(validateConfig('node', cwd)).toMatchObject({ bundleDependencies: false, external: [], files: [] });
  });

  it('are kept as written', () => {
    const config = validateConfig('node', cwd, {
      bundleDependencies: true,
      external: ['pg-native'],
      files: ['migrations', 'notes.txt'],
    });
    expect(config).toMatchObject({
      bundleDependencies: true,
      external: ['pg-native'],
      // A project path lands at the same path in the output
      files: [
        { from: join(cwd, 'migrations'), to: 'migrations' },
        { from: join(cwd, 'notes.txt'), to: 'notes.txt' },
      ],
    });
  });

  it.each([
    [{ bundleDependencies: 'yes' }, "build.config.ts: 'bundleDependencies' must be true or false"],
    [{ external: 'pg-native' }, "build.config.ts: 'external' must be a list of package names"],
    [{ external: [1] }, "build.config.ts: 'external' must be a list of package names"],
    [{ files: 'migrations' }, "build.config.ts: 'files' must be a list of project paths"],
    [{ files: ['missing'] }, "file 'missing' does not exist"],
  ])('rejects %j', (raw, message) => {
    expect(() => validateConfig('node', cwd, raw)).toThrow(message);
  });

  it.each<[AppType, string]>([
    ['web', 'entries'],
    ['web', 'bundleDependencies'],
    ['web', 'external'],
    ['web', 'files'],
    ['package', 'entries'],
    ['package', 'bundleDependencies'],
    ['package', 'external'],
    ['package', 'files'],
  ])('are refused in a %s build: %s', (type, field) => {
    expect(() => validateConfig(type, cwd, { [field]: [] })).toThrow(
      `build.config.ts: '${field}' is only supported for node builds`,
    );
  });
});

describe('npm packages in a node build', () => {
  const importer = () => join(cwd, 'src/main.ts');

  it('stay external with their versions by default', () => {
    expect(classifyImport('pg', importer(), 'node', cwd)).toEqual({
      kind: 'external',
      use: { pkg: 'pg', version: '8.23.1', owner: join(cwd, 'package.json') },
    });
  });

  it('are bundled with bundleDependencies, except the external ones', () => {
    const bundling = { bundleDependencies: true, external: ['zod'] };
    expect(classifyImport('pg', importer(), 'node', cwd, 'node', bundling)).toEqual({ kind: 'bundle' });
    expect(classifyImport('zod', importer(), 'node', cwd, 'node', bundling)).toMatchObject({ kind: 'external' });
  });

  it('keep workspace libraries bundled and built-ins external either way', () => {
    const bundling = { bundleDependencies: true, external: [] };
    expect(classifyImport('lib', importer(), 'node', cwd, 'node', bundling)).toEqual({ kind: 'bundle' });
    expect(classifyImport('node:fs', importer(), 'node', cwd, 'node', bundling)).toEqual({ kind: 'external' });
  });

  it('leave external packages out of the bundle even when another package imports them', () => {
    const config = validateConfig('node', cwd, { bundleDependencies: true, external: ['pg-native'] });
    expect(nodeOptions(config, cwd, join(cwd, 'out'), () => {}).build?.rolldownOptions?.external).toEqual([
      'pg-native',
    ]);
  });
});

describe('nodeFiles', () => {
  it('copies each entry to the same project-relative path beside main.js', () => {
    const config = validateConfig('node', cwd, { files: ['migrations', 'notes.txt'] });
    expect(nodeFiles(config, '/out')).toEqual([
      { from: join(cwd, 'migrations'), to: '/out/migrations' },
      { from: join(cwd, 'notes.txt'), to: '/out/notes.txt' },
    ]);
  });

  it('copies nothing by default', () => {
    expect(nodeFiles(validateConfig('node', cwd), '/out')).toEqual([]);
  });

  it('keeps an executable file executable in the output', () => {
    writeFileSync(join(cwd, 'run.sh'), '#!/bin/sh\n');
    chmodSync(join(cwd, 'run.sh'), 0o755);
    const outDir = join(cwd, 'out-mode');
    mkdirSync(outDir);
    copyNodeFiles(validateConfig('node', cwd, { files: ['run.sh'] }), outDir);
    expect(statSync(join(outDir, 'run.sh')).mode & 0o777).toBe(0o755);
  });
});
