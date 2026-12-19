import { join, matchesGlob } from 'node:path';
import { findWorkspaceRoot, reportDir } from 'tools-test-common/reports';
import { createUnitTestConfig } from '../../unit/config.ts';
import { COVERAGE_EXCLUDE, COVERAGE_INCLUDE, coverageSettings } from '../coverage-settings.ts';

// Generic paths relative to a project folder: unit-test files (checked against the unit config's own include) and
// production source, and generated source (gitignored)
const TEST_SAMPLES = ['src/sample.unit.ts', 'src/feature/sample.unit.tsx', 'tests/unit/sample.ts'];
const SOURCE_SAMPLES = ['src/sample.ts', 'src/feature/sample.tsx'];
const GENERATED_SAMPLES = ['src/generated/sample.ts', 'src/generated/feature/sample.tsx'];
const DECLARATION_SAMPLES = ['src/sample.d.ts', 'src/feature/schema.d.ts'];

function covered(file: string): boolean {
  return COVERAGE_INCLUDE.some((pattern) => matchesGlob(file, pattern)) && !COVERAGE_EXCLUDE.some((pattern) => matchesGlob(file, pattern));
}

describe('coverage on every unit and functional run (#255)', () => {
  it("writes LCOV into the run's own reports folder", () => {
    expect(coverageSettings('unit')).toMatchObject({ enabled: true, reportsDirectory: join(reportDir('unit'), 'coverage') });
    expect(coverageSettings('functional', 'coverage-node').reportsDirectory).toBe(join(reportDir('functional'), 'coverage-node'));
  });

  it('names each file by its path from the workspace root', () => {
    expect(coverageSettings('unit').reporter).toEqual([['lcov', { projectRoot: findWorkspaceRoot() }]]);
  });

  it('counts production source and never a unit-test file', () => {
    const include = createUnitTestConfig().test?.include ?? [];
    for (const file of TEST_SAMPLES) {
      expect(include.some((pattern) => matchesGlob(file, pattern)), `${file} is a unit test`).toBe(true);
      expect(covered(file), file).toBe(false);
    }
    for (const file of SOURCE_SAMPLES) {expect(covered(file), file).toBe(true);}
  });

  it('never counts a generated source (#283)', () => {
    for (const file of GENERATED_SAMPLES) {expect(covered(file), file).toBe(false);}
  });

  it('never counts a declaration file (#285)', () => {
    for (const file of DECLARATION_SAMPLES) {expect(covered(file), file).toBe(false);}
  });
});
