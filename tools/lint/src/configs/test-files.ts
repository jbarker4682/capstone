// Test code, as every rule that covers only production and tooling code reads it: the complexity limits and the
// type-aware rules (owner, 2026-11-19, #255). Patterns are relative to the project folder ESLint runs in; an e2e
// project's own code sits in tests/ and *.spec.ts, so it matches too.
export const TEST_FILES = [
  '**/tests/**',
  '**/*.unit.{ts,tsx,js,jsx}',
  '**/*.test.{ts,tsx,js,jsx}',
  '**/*.spec.{ts,tsx,js,jsx}',
  '**/fixtures/**',
  '**/live/**',
];
