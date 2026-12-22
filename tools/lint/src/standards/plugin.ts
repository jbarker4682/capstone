import type { ESLint, Linter } from 'eslint';
import { INTERFACE_HYGIENE } from './rules/interface-hygiene.ts';
import { NO_CROSS_PROJECT_REEXPORT } from './rules/no-cross-project-reexport.ts';
import { NO_FILLER_SUFFIXES } from './rules/no-filler-suffixes.ts';
import { NO_OPTION_BRANCHING } from './rules/no-option-branching.ts';
import { NO_REFACTOR_ALIAS } from './rules/no-refactor-alias.ts';
import { ROLE_LAYOUT_AND_FILENAME } from './rules/role-layout-and-filename.ts';
import { UPPER_CASE_CONSTANTS } from './rules/upper-case-constants.ts';

// The Rung 3b standing-rule checks (spec 016 contracts/enforcement-matrix.md section 3), registered as `capstone/*`
export const CAPSTONE_PLUGIN = {
  meta: { name: 'capstone' },
  rules: {
    'interface-hygiene': INTERFACE_HYGIENE,
    'no-cross-project-reexport': NO_CROSS_PROJECT_REEXPORT,
    'no-filler-suffixes': NO_FILLER_SUFFIXES,
    'no-option-branching': NO_OPTION_BRANCHING,
    'no-refactor-alias': NO_REFACTOR_ALIAS,
    'role-layout-and-filename': ROLE_LAYOUT_AND_FILENAME,
    'upper-case-constants': UPPER_CASE_CONSTANTS,
  },
} satisfies ESLint.Plugin;

// Every capstone rule at 'error', never 'warn' (section 5); the two that tell workspace projects from third-party
// packages get the workspace's project names
export function capstoneRules(projects: readonly string[]): Linter.RulesRecord {
  const workspace: Linter.RuleEntry = ['error', { projects: [...projects] }];
  return {
    'capstone/interface-hygiene': 'error',
    'capstone/no-cross-project-reexport': workspace,
    'capstone/no-filler-suffixes': 'error',
    'capstone/no-option-branching': 'error',
    'capstone/no-refactor-alias': workspace,
    'capstone/role-layout-and-filename': 'error',
    'capstone/upper-case-constants': 'error',
  };
}
