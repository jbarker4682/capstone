import type { ReactNode } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'style' | 'children'> {
  variant?: 'primary' | 'secondary';
  children: ReactNode;
}

const button = '[data-ds] .ds-button';

export const buttonCss = `${button} { font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; font-weight: ${vars['font.weight.medium']}; padding: ${vars['space.2']} ${vars['space.4']}; border-radius: ${vars['radius.md']}; border: ${vars['border.width']} solid ${vars['theme.accent']}; cursor: pointer; transition: background-color ${vars['duration.fast']}; }
${button}--primary { background: ${vars['theme.accent']}; color: ${vars['theme.accent-text']}; }
${button}--secondary { background: ${vars['theme.surface']}; color: ${vars['theme.accent']}; }
${button}[data-disabled] { background: ${vars['theme.surface-raised']}; color: ${vars['theme.text-muted']}; border-color: ${vars['theme.disabled']}; cursor: not-allowed; }
${focusRing(button)}
${preferences(button)}`;

export function Button({ variant = 'primary', children, ...props }: ButtonProps) {
  useStyles('button', buttonCss);
  return (
    <AriaButton {...props} className={`ds-button ds-button--${variant}`}>
      {children}
    </AriaButton>
  );
}
