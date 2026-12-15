import { Button as AriaButton } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { BUTTON_CSS } from './styles.ts';
import type { ButtonProps } from './types.ts';

export function Button({ variant = 'primary', iconOnly = false, children, ...props }: ButtonProps) {
  useStyles('button', BUTTON_CSS);

  return (
    <AriaButton {...props} className={`ds-button ds-button--${variant}${iconOnly ? ' ds-button--icon' : ''}`}>
      {children}
    </AriaButton>
  );
}
