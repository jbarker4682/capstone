import type { Linter } from 'eslint';

// Where the long tail of today's production and tooling code starts, so only the outliers are flagged (#255 plan,
// docs/issues/255-code-analysis-sonarqube/reviews/plan/04-claude.md P1). ESLint's defaults are 20, 4, 3 and 10.
export const COMPLEXITY_LIMITS: Readonly<Record<string, number>> = {
  complexity: 15,
  'max-depth': 3,
  'max-params': 4,
  'max-nested-callbacks': 3,
};

export function complexityRules(): Linter.RulesRecord {
  return Object.fromEntries(Object.entries(COMPLEXITY_LIMITS).map(([rule, max]): [string, Linter.RuleEntry] => [rule, ['error', max]]));
}
