import { NO_CROSS_PROJECT_REEXPORT } from '../no-cross-project-reexport.ts';
import { PROJECTS_OPTIONS, WORKSPACE_PROJECTS } from './mocks/workspace-projects.mock.ts';
import { ruleTester } from './rule-tester.ts';

const { plain, scoped } = WORKSPACE_PROJECTS;
const REEXPORT = [{ messageId: 'reexport' }];
// The documented generator-entry exception names its concrete project (contracts/enforcement-matrix.md section 3.2)
const SCHEMA_HELPERS = 'platform-shared-iam-data/schema';
const SCHEMA_OPTIONS = [{ projects: [...WORKSPACE_PROJECTS.all, 'platform-shared-iam-data'] }];

ruleTester.run('capstone/no-cross-project-reexport', NO_CROSS_PROJECT_REEXPORT, {
  valid: [
    { code: "export { first } from './first.ts';", options: PROJECTS_OPTIONS },
    { code: "export * from '../second.ts';", options: PROJECTS_OPTIONS },
    { code: "export type { Page } from '@playwright/test';", options: PROJECTS_OPTIONS },
    { code: "export * from 'axe-core';", options: PROJECTS_OPTIONS },
    { code: 'export const first = 1;', options: PROJECTS_OPTIONS },
    { code: `export { first } from '${plain}-other';`, options: PROJECTS_OPTIONS },
    { code: `export { helperObjects } from '${SCHEMA_HELPERS}';`, filename: 'src/schema/index.ts', options: SCHEMA_OPTIONS },
  ],
  invalid: [
    { code: `export { first } from '${plain}';`, options: PROJECTS_OPTIONS, errors: REEXPORT },
    { code: `export * from '${scoped}/subpath';`, options: PROJECTS_OPTIONS, errors: REEXPORT },
    { code: `export type { First } from '${scoped}';`, options: PROJECTS_OPTIONS, errors: REEXPORT },
    { code: `export * as first from '${plain}/subpath';`, options: PROJECTS_OPTIONS, errors: REEXPORT },
    { code: `export { helperObjects } from '${SCHEMA_HELPERS}';`, filename: 'src/index.ts', options: SCHEMA_OPTIONS, errors: REEXPORT },
    { code: `export { first } from '${plain}';`, filename: 'src/schema/index.ts', options: PROJECTS_OPTIONS, errors: REEXPORT },
  ],
});
