import { CheckboxButton, CheckboxField } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { CheckIcon } from '../icons/CheckIcon.tsx';
import { DashIcon } from '../icons/DashIcon.tsx';
import { CHECKBOX_CSS } from './styles.ts';
import type { CheckboxProps } from './types.ts';

export function Checkbox({ children, ...props }: CheckboxProps) {
  useStyles('checkbox', CHECKBOX_CSS);

  return (
    <CheckboxField {...props}>
      <CheckboxButton className="ds-checkbox">
        {({ isSelected, isIndeterminate }) => (
          <>
            <span className="ds-checkbox-box" aria-hidden="true">
              {isIndeterminate ? <DashIcon /> : isSelected ? <CheckIcon /> : null}
            </span>
            {children}
          </>
        )}
      </CheckboxButton>
    </CheckboxField>
  );
}
