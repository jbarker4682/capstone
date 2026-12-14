import { SwitchButton, SwitchField } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { SWITCH_CSS } from './styles.ts';
import type { SwitchProps } from './types.ts';

export function Switch({ children, ...props }: SwitchProps) {
  useStyles('switch', SWITCH_CSS);

  return (
    <SwitchField {...props}>
      <SwitchButton className="ds-switch">
        <span className="ds-switch-track" aria-hidden="true">
          <span className="ds-switch-thumb" />
        </span>
        {children}
      </SwitchButton>
    </SwitchField>
  );
}
