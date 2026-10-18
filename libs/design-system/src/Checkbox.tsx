import type { ReactNode } from 'react';
import { Checkbox as AriaCheckbox, type CheckboxProps as AriaCheckboxProps } from 'react-aria-components';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { Check, Dash } from './icons.tsx';
import { useStyles } from './styles.ts';

export interface CheckboxProps extends Omit<AriaCheckboxProps, 'className' | 'style' | 'children'> {
  /** The visible label. */
  children: ReactNode;
}

const checkbox = '[data-ds] .ds-checkbox';

export const checkboxCss = `${checkbox} { display: inline-flex; align-items: center; gap: ${vars['space.2']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; cursor: pointer; }
${checkbox} .ds-checkbox-box { display: inline-grid; place-items: center; box-sizing: border-box; width: ${vars['space.4']}; height: ${vars['space.4']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.sm']}; background: ${vars['theme.surface']}; color: ${vars['theme.accent-text']}; transition: background-color ${vars['duration.fast']}; }
${checkbox}[data-selected] .ds-checkbox-box, ${checkbox}[data-indeterminate] .ds-checkbox-box { background: ${vars['theme.accent']}; border-color: ${vars['theme.accent']}; }
${checkbox}[data-disabled] { color: ${vars['theme.text-muted']}; cursor: not-allowed; }
${checkbox}[data-focus-visible] .ds-checkbox-box { outline: ${vars['focus.width']} solid ${vars['theme.focus']}; outline-offset: ${vars['focus.width']}; }
${focusRing(checkbox)}
${preferences(checkbox)}`;

export function Checkbox({ children, ...props }: CheckboxProps) {
  useStyles('checkbox', checkboxCss);
  return (
    <AriaCheckbox {...props} className="ds-checkbox">
      {({ isSelected, isIndeterminate }) => (
        <>
          <span className="ds-checkbox-box" aria-hidden="true">
            {isIndeterminate ? <Dash /> : isSelected ? <Check /> : null}
          </span>
          {children}
        </>
      )}
    </AriaCheckbox>
  );
}
