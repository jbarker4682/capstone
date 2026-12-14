import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractorConfig, reportName, runExtractor } from '../api-extractor.ts';

describe('reportName', () => {
  it.each([
    ['@jrb-capstone/demo', 'demo'],
    ['plain', 'plain'],
  ])('%s → %s', (name, report) => {
    expect(reportName(name)).toBe(report);
  });
});

describe('extractorConfig', () => {
  it('rolls declarations up into dist/index.d.ts with no report for the build', () => {
    const config = extractorConfig('@jrb-capstone/demo', { kind: 'rollup' });
    expect(config.mainEntryPointFilePath).toBe('<projectFolder>/.out-tsc/index.d.ts');
    expect(config.dtsRollup).toEqual({ enabled: true, untrimmedFilePath: '<projectFolder>/dist/index.d.ts' });
    expect(config.apiReport?.enabled).toBe(false);
  });

  it('writes the report to api/<name>.api.md with no rollup for the check', () => {
    const config = extractorConfig('@jrb-capstone/demo', { kind: 'report', local: true });
    expect(config.apiReport).toMatchObject({
      enabled: true,
      reportFolder: '<projectFolder>/api/',
      reportFileName: 'demo.api.md',
    });
    expect(config.dtsRollup?.enabled).toBe(false);
  });

  it('writes LF line endings like the rest of the repository', () => {
    expect(extractorConfig('@jrb-capstone/demo', { kind: 'rollup' }).newlineKind).toBe('lf');
  });

  it('points the compiler at tsconfig.lib.json rather than the editor tsconfig.json', () => {
    expect(extractorConfig('@jrb-capstone/demo', { kind: 'rollup' }).compiler?.tsconfigFilePath).toBe(
      '<projectFolder>/tsconfig.lib.json',
    );
  });
});

describe('runExtractor', () => {
  it('asks for typecheck first when the declarations are missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tools-build-extractor-'));
    try {
      expect(() => runExtractor(dir, '@jrb-capstone/demo', { kind: 'rollup' })).toThrow(
        ".out-tsc/index.d.ts is missing: run the package's typecheck first (its build target depends on it)",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
