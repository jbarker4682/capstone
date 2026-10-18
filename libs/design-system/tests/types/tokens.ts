import { vars, type TokenId } from '../../src/index.ts';

// Typechecked by typecheck-functional: token names are a closed, typed set
export const known: TokenId = 'theme.accent';
export const variable: 'var(--ds-theme-accent)' = vars['theme.accent'];
// @ts-expect-error unknown token names do not exist
export const unknown = vars['theme.nope'];
