import type { StyleRules } from '../types.ts';

// Shared accessibility media rules every component includes: reduced motion and forced-colors (Windows high contrast)
export function preferences(selector: string): StyleRules {
  return {
    '@media (prefers-reduced-motion: reduce)': {
      [`${selector}, ${selector} *`]: {
        transition: 'none',
        animation: 'none',
      },
    },
    '@media (forced-colors: active)': {
      [selector]: {
        borderColor: 'ButtonText',
      },
      [`${selector}[data-focus-visible]`]: {
        outlineColor: 'Highlight',
      },
    },
  };
}
