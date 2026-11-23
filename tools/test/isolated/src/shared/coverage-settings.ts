import { join } from 'node:path';
import { findWorkspaceRoot, reportDir } from 'tools-test-common/reports';
// vitest/config only imports this type; vitest/node exports it (vitest 5.0.5 dist/node.d.ts)
import type { CoverageOptions } from 'vitest/node';

// Production code only: test files, test folders, generated sources (gitignored, so Sonar never indexes them) and
// declaration files (types only, not indexed as sources) are never counted (#255, #283, #285)
export const COVERAGE_INCLUDE = ['src/**/*.{ts,tsx}'];
export const COVERAGE_EXCLUDE = ['**/*.unit.{ts,tsx}', '**/tests/**', '**/src/generated/**', '**/*.d.ts'];

// A run's coverage folder, inside its reports folder; a second run in the same target names its own (see below)
export function coverageDir(kind: 'unit' | 'functional', folder = 'coverage'): string {
  return join(reportDir(kind), folder);
}

/**
 * LCOV coverage for every unit and functional run, in CI and locally (#255; ADR 0080). The report goes to the run's
 * own reports folder, with each file's path relative to the workspace root (the LCOV writer's projectRoot, which
 * Vitest otherwise sets to the project folder), so one Sonar project can read every project's report. A config that
 * runs a second time in the same target passes its own folder: Vitest empties the folder before a run and refuses one
 * another Vitest process is using.
 */
export function coverageSettings(kind: 'unit' | 'functional', folder = 'coverage'): CoverageOptions {
  return {
    enabled: true,
    provider: 'v8',
    reporter: [['lcov', { projectRoot: findWorkspaceRoot() }]],
    reportsDirectory: coverageDir(kind, folder),
    include: COVERAGE_INCLUDE,
    exclude: COVERAGE_EXCLUDE,
  };
}
