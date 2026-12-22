import type { Rule } from 'eslint';

// Standing rules (Pillar 6, typescript-jsdoc-readability): read-only constants are UPPER_CASE
export const UPPER_CASE_NAME = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

// The option of the rules that need the workspace's project names (createESLintConfig passes them)
export const PROJECTS_SCHEMA: Rule.RuleMetaData['schema'] = [
  {
    type: 'object',
    properties: { projects: { type: 'array', items: { type: 'string' } } },
    additionalProperties: false,
  },
];
