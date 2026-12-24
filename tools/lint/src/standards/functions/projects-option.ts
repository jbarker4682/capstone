import type { Rule } from 'eslint';

// The workspace project names a rule receives as `{ projects }` from createESLintConfig (PROJECTS_SCHEMA); ESLint has
// already validated the option against the schema, so a missing option is the only other case: no projects
export function projectsOption(context: Rule.RuleContext): ReadonlySet<string> {
  const options: readonly unknown[] = context.options;
  const [option] = options;
  if (typeof option !== 'object' || option === null || !('projects' in option)) {
    return new Set();
  }
  const listed: readonly unknown[] = Array.isArray(option.projects) ? option.projects : [];
  return new Set(listed.filter((name): name is string => typeof name === 'string'));
}
