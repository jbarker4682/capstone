import type { ReactNode } from 'react';
import { Switch as AriaSwitch, type SwitchProps as AriaSwitchProps } from 'react-aria-components';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface SwitchProps extends Omit<AriaSwitchProps, 'className' | 'style' | 'children'> {
  /** The visible label. */
  children: ReactNode;
}

const control = '[data-ds] .ds-switch';

export const switchCss = `${control} { display: inline-flex; align-items: center; gap: ${vars['space.2']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; cursor: pointer; }
${control} .ds-switch-track { display: inline-flex; align-items: center; box-sizing: border-box; width: calc(${vars['space.4']} * 2 + ${vars['space.1']}); height: calc(${vars['space.4']} + ${vars['space.1']}); padding: calc(${vars['space.1']} / 2); border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.full']}; background: ${vars['theme.surface-raised']}; transition: background-color ${vars['duration.fast']}; }
${control} .ds-switch-thumb { width: ${vars['space.3']}; height: ${vars['space.3']}; border-radius: ${vars['radius.full']}; background: ${vars['theme.text-muted']}; transition: transform ${vars['duration.fast']}; }
${control}[data-selected] .ds-switch-track { background: ${vars['theme.accent']}; border-color: ${vars['theme.accent']}; }
${control}[data-selected] .ds-switch-thumb { background: ${vars['theme.accent-text']}; transform: translateX(${vars['space.4']}); }
${control}[data-disabled] { color: ${vars['theme.text-muted']}; cursor: not-allowed; }
${control}[data-focus-visible] .ds-switch-track { outline: ${vars['focus.width']} solid ${vars['theme.focus']}; outline-offset: ${vars['focus.width']}; }
${focusRing(control)}
${preferences(control)}`;

export function Switch({ children, ...props }: SwitchProps) {
  useStyles('switch', switchCss);
  return (
    <AriaSwitch {...props} className="ds-switch">
      <span className="ds-switch-track" aria-hidden="true">
        <span className="ds-switch-thumb" />
      </span>
      {children}
    </AriaSwitch>
  );
}
