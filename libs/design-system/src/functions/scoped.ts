import { SCOPE } from '../constants.ts';

export function scoped(css: string): string {
  return css.replaceAll('[data-ds]', SCOPE);
}
