import type { AxeResults } from 'axe-core';

type Violations = AxeResults['violations'];

export function formatViolations(violations: Violations): string {
  return violations
    .map((v) => `  ${v.id} (${v.impact ?? 'n/a'}): ${v.help} — ${v.nodes.length} node(s)`)
    .join('\n');
}

// Matcher body shared by Vitest (tools-test-isolated) and Playwright (tools-test-e2e) `expect.extend`.
export function toHaveNoViolations(results: Pick<AxeResults, 'violations'>): { pass: boolean; message: () => string } {
  const { violations } = results;
  return {
    pass: violations.length === 0,
    message: () =>
      violations.length === 0
        ? 'expected accessibility violations, found none'
        : `expected no accessibility violations, found ${violations.length}:\n${formatViolations(violations)}`,
  };
}
