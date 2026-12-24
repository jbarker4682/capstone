import { randomUUID } from 'node:crypto';

const plainName = `project-${randomUUID().slice(0, 8)}`;
const scopedName = `@scope-${randomUUID().slice(0, 8)}/project-${randomUUID().slice(0, 8)}`;

// Generated workspace project names, plain and scoped (agnostic-tests-generated-data): the rules know a workspace project
// only by the names createESLintConfig passes them
export const WORKSPACE_PROJECTS = { plain: plainName, scoped: scopedName, all: [plainName, scopedName] } as const;

export const PROJECTS_OPTIONS = [{ projects: WORKSPACE_PROJECTS.all }];
