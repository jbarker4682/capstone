// ESLint's JavaScript ruleset
import js from '@eslint/js';

// TypeScript parser and ruleset
import tseslint from 'typescript-eslint';

import { defineConfig } from 'eslint/config';

// declares global variables that exist per JS environment (e.g. window, document, etc... for browser)
import globals from 'globals';

import type { LintOptions, LintConfig } from './types';

import jsxA11y from 'eslint-plugin-jsx-a11y';

export function createESLintConfig(opts: LintOptions = {}): LintConfig[] {
  const env = opts.env === 'browser' ? globals.browser : globals.node;
  const { ignores, overrides, jsxA11y: a11yLevel } = opts;
  return defineConfig(
    js.configs.recommended,
    tseslint.configs.recommended,
    {
      // Parameters prefixed with "_" are intentionally unused: a callback must match a required
      // signature, or an earlier positional parameter is skipped to reach a later one
      rules: {
        '@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_' }],
      },
    },
    { languageOptions: { globals: env } },
    { ignores: ['dist/**', 'coverage/**', '.out-tsc/**', ...(ignores ?? [])] },
    ...(a11yLevel
      ? [{ files: ['**/*.{jsx,tsx}'], ...jsxA11y.flatConfigs[a11yLevel] }]
      : []),
    ...(overrides ?? []),
  ) as LintConfig[];
}