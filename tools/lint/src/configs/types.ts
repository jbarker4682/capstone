import type { Linter } from 'eslint';

export type LintConfig = Linter.Config;

export interface LintOptions {
  /**
   * Overrides the globals the project's `runtime:*` tag selects. Kept for configs written before
   * the tag was the one declaration (ADR 0030); new configs omit it.
   */
  readonly env?: 'node' | 'browser';
  readonly ignores?: readonly string[];
  readonly overrides?: readonly LintConfig[];
  
  /** Enable jsx-a11y rules for .jsx/.tsx files. Off when omitted. */
  readonly jsxA11y?: 'recommended' | 'strict';
}
  