import { vars } from './generated/tokens.ts';

// Shared accessibility rules every component includes: visible keyboard focus, reduced motion, and
// forced-colors (Windows high contrast) fallbacks
export function focusRing(selector: string): string {
  return `${selector}[data-focus-visible] { outline: ${vars['focus.width']} solid ${vars['theme.focus']}; outline-offset: ${vars['focus.width']}; }`;
}

export function preferences(selector: string): string {
  return `@media (prefers-reduced-motion: reduce) { ${selector}, ${selector} * { transition: none; animation: none; } }
@media (forced-colors: active) { ${selector} { border-color: ButtonText; } ${selector}[data-focus-visible] { outline-color: Highlight; } }`;
}

export const fieldCss = `[data-ds] .ds-field { display: flex; flex-direction: column; gap: ${vars['space.1']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
[data-ds] .ds-label { font-weight: ${vars['font.weight.medium']}; }
[data-ds] .ds-description { font-size: ${vars['font.size.sm']}; color: ${vars['theme.text-muted']}; }
[data-ds] .ds-error { font-size: ${vars['font.size.sm']}; color: ${vars['theme.danger']}; }`;
