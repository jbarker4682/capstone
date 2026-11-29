import type { ReactNode } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'style' | 'children'> {
  variant?: 'primary' | 'secondary';
  /** A 44px square showing only its icon child; give it an `aria-label`, its accessible name. */
  iconOnly?: boolean;
  children: ReactNode;
}

const button = '[data-ds] .ds-button';

// A flex row centres an icon with its text and spaces them by a token, not by a typed space; every button is at least
// 44px tall, the target size every control here keeps (WCAG 2.5.5)
export const buttonCss = `${button} { display: inline-flex; align-items: center; justify-content: center; gap: ${vars['space.2']}; min-height: 2.75rem; line-height: 1.5; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; font-weight: ${vars['font.weight.medium']}; padding: ${vars['space.2']} ${vars['space.4']}; border-radius: ${vars['radius.md']}; border: ${vars['border.width']} solid ${vars['theme.accent']}; cursor: pointer; }
${button}--icon { width: 2.75rem; height: 2.75rem; padding: 0; }
${button}--primary { background: ${vars['theme.accent']}; color: ${vars['theme.accent-text']}; }
${button}--secondary { background: ${vars['theme.surface']}; color: ${vars['theme.accent']}; }
${button}[data-disabled] { background: ${vars['theme.surface-raised']}; color: ${vars['theme.text-muted']}; border-color: ${vars['theme.disabled']}; cursor: not-allowed; }
${focusRing(button)}
${preferences(button)}`;

export function Button({ variant = 'primary', iconOnly = false, children, ...props }: ButtonProps) {
  useStyles('button', buttonCss);
  return (
    <AriaButton {...props} className={`ds-button ds-button--${variant}${iconOnly ? ' ds-button--icon' : ''}`}>
      {children}
    </AriaButton>
  );
}
