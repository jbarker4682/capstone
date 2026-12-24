import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { USAGE, parseAppType, resolveConfig, validateConfig, type AppType } from './config.ts';

let cwd: string;

beforeAll(() => {
  cwd = mkdtempSync(join(tmpdir(), 'tools-build-config-'));
  mkdirSync(join(cwd, 'src'));
  writeFileSync(join(cwd, 'src/main.tsx'), '');
  writeFileSync(join(cwd, 'src/main.ts'), '');
});

afterAll(() => {
  rmSync(cwd, { recursive: true, force: true });
});

describe('parseAppType', () => {
  it('accepts web and node', () => {
    expect(parseAppType(['web'])).toBe('web');
    expect(parseAppType(['node'])).toBe('node');
    expect(parseAppType(['package'])).toBe('package');
  });

  it.each<[string[]]>([[[]], [['browser']], [['web', 'extra']]])('rejects %j with the usage message', (args) => {
    expect(() => parseAppType(args)).toThrow(USAGE);
  });
});

describe('validateConfig', () => {
  it('applies defaults per type', () => {
    expect(validateConfig('web', cwd)).toEqual({
      type: 'web',
      cwd,
      entry: join(cwd, 'src/main.tsx'),
      chunks: [],
      assetInlineLimit: 8192,
      federation: true,
      bundleDependencies: false,
      external: [],
      files: [],
    });
    expect(validateConfig('node', cwd).entry).toBe(join(cwd, 'src/main.ts'));
    expect(validateConfig('node', cwd).federation).toBe(false);
    expect(validateConfig('web', cwd, { federation: false }).federation).toBe(false);
  });

  it('resolves chunk paths from the project root', () => {
    const config = validateConfig('web', cwd, { chunks: { catalog: ['src/catalog'] }, assetInlineLimit: 0 });
    expect(config.chunks).toEqual([{ name: 'catalog', paths: [join(cwd, 'src/catalog')] }]);
    expect(config.assetInlineLimit).toBe(0);
  });

  it.each([
    [{ output: 'x' }, "build.config.ts: unknown field 'output'"],
    [{ chunks: { Catalog: ['src/catalog'] } }, "build.config.ts: chunk name 'Catalog' must match [a-z0-9-]+"],
    [{ chunks: { catalog: [] } }, "build.config.ts: 'chunks.catalog' must be a non-empty list of project paths"],
    [{ assetInlineLimit: -1 }, "build.config.ts: 'assetInlineLimit' must be a non-negative number"],
    [{ entry: 1 }, "build.config.ts: 'entry' must be a string"],
    [{ federation: 'yes' }, "build.config.ts: 'federation' must be true or false"],
    [{ entry: 'src/missing.tsx' }, "entry 'src/missing.tsx' does not exist"],
  ])('rejects %j for web', (raw, message) => {
    expect(() => validateConfig('web', cwd, raw)).toThrow(message);
  });

  it('copies a project path to the same output path, and a { from, to } entry from anywhere to its destination', () => {
    const shared = mkdtempSync(join(tmpdir(), 'tools-build-files-'));
    try {
      mkdirSync(join(cwd, 'assets'), { recursive: true });
      const config = validateConfig('node', cwd, { files: ['assets', { from: shared, to: 'migrations/iam' }] });
      expect(config.files).toEqual([
        { from: join(cwd, 'assets'), to: 'assets' },
        { from: shared, to: join('migrations', 'iam') },
      ]);
    } finally {
      rmSync(shared, { recursive: true, force: true });
    }
  });

  it.each([
    [{ files: [{ from: 'src' }] }, "build.config.ts: 'files' must be a list of project paths or { from, to } entries"],
    [{ files: [{ from: 'src', to: 'x', mode: 1 }] }, "build.config.ts: 'files' must be a list of project paths or { from, to } entries"],
    [{ files: [{ from: 'src', to: '../outside' }] }, "build.config.ts: 'files' destination '../outside' must be a path inside the output folder"],
    [{ files: [{ from: 'src', to: '/abs' }] }, "build.config.ts: 'files' destination '/abs' must be a path inside the output folder"],
    [{ files: [{ from: 'src', to: '.' }] }, "build.config.ts: 'files' destination '.' must be a path inside the output folder"],
    [{ files: [{ from: 'missing', to: 'x' }] }, "file 'missing' does not exist"],
  ])('rejects files %j for node', (raw, message) => {
    expect(() => validateConfig('node', cwd, raw)).toThrow(message);
  });

  it.each<[AppType, string]>([
    ['node', 'chunks'],
    ['node', 'assetInlineLimit'],
    ['node', 'federation'],
    ['package', 'chunks'],
    ['package', 'federation'],
  ])('rejects web-only field on a %s build: %s', (type, field) => {
    expect(() => validateConfig(type, cwd, { [field]: {} })).toThrow(
      `build.config.ts: '${field}' is only supported for web builds`,
    );
  });
});

describe('validateConfig entries (node only)', () => {
  beforeAll(() => {
    writeFileSync(join(cwd, 'src/lambda-handler.ts'), '');
  });

  it('resolves each named entry, with the first as the entry', () => {
    const config = validateConfig('node', cwd, { entries: { main: 'src/main.ts', 'lambda-handler': 'src/lambda-handler.ts' } });
    expect(config.entries).toEqual({ main: join(cwd, 'src/main.ts'), 'lambda-handler': join(cwd, 'src/lambda-handler.ts') });
    expect(config.entry).toBe(join(cwd, 'src/main.ts'));
  });

  it('is left unset without entries', () => {
    expect(validateConfig('node', cwd).entries).toBeUndefined();
  });

  it.each([
    [{ entry: 'src/main.ts', entries: { main: 'src/main.ts' } }, "build.config.ts: 'entry' and 'entries' cannot both be set"],
    [{ entries: {} }, "build.config.ts: 'entries' must be a non-empty object of output name to project path"],
    [{ entries: ['src/main.ts'] }, "build.config.ts: 'entries' must be a non-empty object of output name to project path"],
    [{ entries: { Main: 'src/main.ts' } }, "build.config.ts: entry name 'Main' must match [a-z0-9-]+"],
    [{ entries: { main: 1 } }, "build.config.ts: 'entries.main' must be a project path"],
    [{ entries: { main: 'src/missing.ts' } }, "entry 'src/missing.ts' does not exist"],
  ])('rejects %j', (raw, message) => {
    expect(() => validateConfig('node', cwd, raw)).toThrow(message);
  });
});

describe('resolveConfig', () => {
  // A fresh folder per case: imported config modules are cached by URL
  function project(name: string, source?: string): string {
    const dir = join(cwd, name);
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src/main.tsx'), '');
    if (source !== undefined) {writeFileSync(join(dir, 'build.config.ts'), source);}
    return dir;
  }

  it('uses defaults when there is no config file', async () => {
    const dir = project('none');
    await expect(resolveConfig('web', dir)).resolves.toMatchObject({ entry: join(dir, 'src/main.tsx') });
  });

  it('loads the named config export', async () => {
    const dir = project('named', "export const config = { chunks: { catalog: ['src/catalog'] } };\n");
    await expect(resolveConfig('web', dir)).resolves.toMatchObject({ chunks: [{ name: 'catalog' }] });
  });

  it('requires a named config export', async () => {
    const dir = project('unnamed', 'export const settings = {};\n');
    await expect(resolveConfig('web', dir)).rejects.toThrow("build.config.ts must export a named 'config'");
  });
});
