import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attwProblems, checkPackage, packedTarball, relevantProblems, typeProblem, type CheckRunners } from '../check-package.ts';

let dir: string;

const MANIFEST = {
  name: '@jrb-capstone/demo',
  license: 'MIT',
  exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
};

function write(manifest: Record<string, unknown> = MANIFEST, license = true): void {
  writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
  if (license) {writeFileSync(join(dir, 'LICENSE'), 'MIT License');}
}

const passing = (): CheckRunners => ({
  publint: vi.fn(async () => []),
  attw: vi.fn(() => []),
  apiReportChanged: vi.fn(() => false),
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tools-build-check-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('checkPackage', () => {
  it('passes a package every check accepts, leaving the report alone', async () => {
    write();
    const runners = passing();
    expect(await checkPackage(dir, runners, false)).toEqual({ problems: [], notices: [] });
    expect(runners.apiReportChanged).toHaveBeenCalledWith(dir, '@jrb-capstone/demo', true);
  });

  it('collects every problem together, naming each field or check', async () => {
    write({ ...MANIFEST, license: 'ISC', private: true }, false);
    const runners: CheckRunners = {
      ...passing(),
      publint: async () => ['publint: pkg.exports["."].types is ./dist/index.d.ts but the file does not exist.'],
      attw: () => [{ kind: 'NoResolution', resolutionKind: 'node10', entrypoint: '.' }],
    };
    expect((await checkPackage(dir, runners, false)).problems).toEqual([
      'publint: pkg.exports["."].types is ./dist/index.d.ts but the file does not exist.',
      'package.json license must be MIT, not ISC',
      'LICENSE is missing',
      'package.json private must not be set: packages are published',
      'types: NoResolution (node10, .)',
    ]);
  });

  it('rewrites a changed API report locally with a notice', async () => {
    write();
    const runners = { ...passing(), apiReportChanged: () => true };
    expect(await checkPackage(dir, runners, false)).toEqual({
      problems: [],
      notices: ['API report updated: api/demo.api.md; review and commit it'],
    });
  });

  it('fails a changed API report on CI, without rewriting it', async () => {
    write();
    const apiReportChanged = vi.fn(() => true);
    const result = await checkPackage(dir, { ...passing(), apiReportChanged }, true);
    expect(apiReportChanged).toHaveBeenCalledWith(dir, '@jrb-capstone/demo', false);
    expect(result).toEqual({
      problems: ["api/demo.api.md differs from the package's API: run package-check locally and commit the report"],
      notices: [],
    });
  });
});

describe('attwProblems', () => {
  it('reads the problems from the JSON report', () => {
    const problem = { kind: 'FallbackCondition', entrypoint: '.', resolutionKind: 'bundler' };
    expect(attwProblems({ analysis: { types: { kind: 'included' }, problems: [problem] } })).toEqual([problem]);
  });

  it('reports a package with no types', () => {
    expect(attwProblems({ analysis: { types: false, problems: [] } })).toEqual([{ kind: 'NoTypes' }]);
  });

  it('refuses output with no analysis', () => {
    expect(() => attwProblems({ error: 'x' })).toThrow('arethetypeswrong: no analysis in its output');
  });
});

describe('relevantProblems', () => {
  const cjs = { kind: 'CJSResolvesToESM', entrypoint: '.', resolutionKind: 'node16-cjs' };
  const subpath = { kind: 'NoResolution', entrypoint: './sub', resolutionKind: 'node10' };
  const esm = { kind: 'FallbackCondition', entrypoint: '.', resolutionKind: 'node16-esm' };

  it('ignores CommonJS consumers of an ESM-only package', () => {
    expect(relevantProblems([cjs, esm], MANIFEST)).toEqual([esm]);
  });

  it('ignores node10 subpath problems only when "." is the only export', () => {
    expect(relevantProblems([subpath], MANIFEST)).toEqual([]);
    expect(relevantProblems([subpath], { exports: { '.': './dist/index.js', './sub': './dist/sub.js' } })).toEqual([
      subpath,
    ]);
  });
});

describe('packedTarball', () => {
  it('picks the tarball pnpm pack wrote, ignoring other files', () => {
    writeFileSync(join(dir, 'notes.txt'), '');
    writeFileSync(join(dir, 'jrb-capstone-demo-0.0.0.tgz'), '');
    expect(packedTarball(dir)).toBe(join(dir, 'jrb-capstone-demo-0.0.0.tgz'));
  });

  it('refuses a folder with no tarball', () => {
    expect(() => packedTarball(dir)).toThrow('pnpm pack wrote no tarball');
  });
});

describe('typeProblem', () => {
  it('names the problem, mode, and entry point', () => {
    expect(typeProblem({ kind: 'FallbackCondition', resolutionKind: 'bundler', entrypoint: '.' })).toBe(
      'types: FallbackCondition (bundler, .)',
    );
    expect(typeProblem({ kind: 'NoTypes' })).toBe('types: NoTypes');
  });
});
