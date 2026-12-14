import { vars } from '../generated/tokens.ts';
import type { StyleRules } from '../types.ts';

// Shared accessibility focus ring every interactive component includes for visible keyboard focus
export function focusRing(selector: string): StyleRules {
  return {
    [`${selector}[data-focus-visible]`]: {
      outline: `${vars['focus.width']} solid ${vars['theme.focus']}`,
      outlineOffset: vars['focus.width'],
    },
  };
}
