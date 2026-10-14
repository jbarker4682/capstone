import type { Linter } from 'eslint';

export type LintConfig = Linter.Config;

export interface LintOptions {
  env?: 'node' | 'browser';
  ignores?: string[];
  overrides?: LintConfig[];
  
  /** Enable jsx-a11y rules for .jsx/.tsx files. Off when omitted. */
  jsxA11y?: 'recommended' | 'strict';
}
  