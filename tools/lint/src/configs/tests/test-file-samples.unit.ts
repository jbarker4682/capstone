import { fileURLToPath } from 'node:url';

// tools-lint's own folder, the project folder these tests lint from: the unit script runs from the repo root so its
// coverage report names files from there (#255)
export const PROJECT_DIR = fileURLToPath(new URL('../../..', import.meta.url));

// Generic paths, relative to a project folder. The tests check that each TEST_FILES and NOT_TYPED pattern matches one
// of them, so a new pattern needs a sample here.
export const TEST_FILE_SAMPLES = [
  'src/tests/helper.ts',
  'src/sample.unit.ts',
  'src/sample.test.ts',
  'e2e/sample.spec.ts',
  'fixtures/sample-app/src/main.ts',
  'src/live/sample.ts',
];

// Production and tooling source: both the complexity limits and the type-aware rules cover it
export const SOURCE_SAMPLES = ['src/sample.ts', 'src/feature/sample.tsx'];

// Tooling code outside source: the complexity limits cover it; no tsconfig.lib.json includes it, so it is never
// type-checked
export const CONFIG_AND_BIN_SAMPLES = ['vite.config.ts', 'bin/sample.js'];

// TypeScript the type-aware rules skip besides tests
export const UNTYPED_SAMPLES = ['vite.config.ts', 'src/types.d.ts', 'bin/sample.ts', 'dist/index.ts', '.out-tsc/index.ts'];
