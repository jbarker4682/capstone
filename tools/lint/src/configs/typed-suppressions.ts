// A project's own record of its type-aware findings, next to lint's eslint-suppressions.json (#255)
export const TYPED_SUPPRESSIONS = 'eslint-typed-suppressions.json';

// The flags that write a suppressions file: they always write the project's own one
const WRITING_FLAGS = ['--suppress-all', '--suppress-rule', '--prune-suppressions'];

function writes(arg: string): boolean {
  return WRITING_FLAGS.some((flag) => arg === flag || arg.startsWith(`${flag}=`));
}

/**
 * The suppressions file `eslint-typed` hands to ESLint. ESLint refuses a named file that does not exist (eslint
 * lib/cli.js), and without a name it reads lint's eslint-suppressions.json, whose entries are unused here (exit 2);
 * so a project with no findings reads one shared empty file instead of keeping its own (owner, 2026-11-19). Clean-up
 * once the last suppression is fixed: drop this and the shared file (#258).
 */
export function typedSuppressionsLocation(args: readonly string[], ownFileExists: boolean, shared: string): string {
  return ownFileExists || args.some(writes) ? TYPED_SUPPRESSIONS : shared;
}
