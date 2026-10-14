// @types/eslint-plugin-jsx-a11y depends on eslint@^9, which would install a second ESLint.
// This file stays a script (no top-level import) so the ambient module is visible to tsc.
declare module 'eslint-plugin-jsx-a11y' {
  import type { Linter } from 'eslint';

  const plugin: {
    flatConfigs: {
      recommended: Linter.Config;
      strict: Linter.Config;
    };
  };
  
  export default plugin;
}
