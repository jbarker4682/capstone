import type { Rule } from 'eslint';

// Standing rules (Pillar 6, typescript-jsdoc-readability): read-only constants are UPPER_CASE
export const UPPER_CASE_NAME = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

// The suffixes that name a test file (`*.unit.ts`, `*.test.tsx`, `*.spec.ts`), the set the TEST_FILES globs name
// (configs/test-files.ts). Each rule builds its own pattern from them: no-option-branching maps a test onto the
// module it tests, role-layout-and-filename leaves tests out of name judging.
export const TEST_FILE_SUFFIXES = 'unit|test|spec';

// A composition module, the one module of a layer that knows the concrete options: cli.ts, main.ts or main.tsx,
// registry.ts, or an entry module named *-cli.ts (tools/review's review-cli.ts)
export const COMPOSITION_FILE = /\/(cli|main|registry|[^/]+-cli)\.tsx?$/;

// The fixed role files that keep their lowercase names whatever they export (ADR 0107), and a registry.ts
export const ROLE_FILES: ReadonlySet<string> = new Set([
  'index.ts',
  'types.ts',
  'constants.ts',
  'styles.ts',
  'functions.ts',
  'cli.ts',
  'main.tsx',
  'mount.tsx',
  'registry.ts',
]);

// The option of the rules that need the workspace's project names (createESLintConfig passes them)
export const PROJECTS_SCHEMA: Rule.RuleMetaData['schema'] = [
  {
    type: 'object',
    properties: { projects: { type: 'array', items: { type: 'string' } } },
    additionalProperties: false,
  },
];
