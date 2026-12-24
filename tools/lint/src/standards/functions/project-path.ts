import { relative, sep } from 'node:path';
import type { Rule } from 'eslint';

// The linted file's path inside its project: Nx runs `eslint .` in the project folder, so ESLint's cwd is the project
// root. A leading slash lets folder patterns match at the root too (`/src/classes/`).
export function projectPath(context: Rule.RuleContext): string {
  return `/${relative(context.cwd, context.filename).split(sep).join('/')}`;
}
