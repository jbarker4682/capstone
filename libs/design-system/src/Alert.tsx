import type { ReactNode } from 'react';
import { Button } from './Button.tsx';
import { ErrorIcon, InfoIcon, WarningIcon } from './icons.tsx';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export type AlertTone = 'info' | 'warning' | 'error';

export interface AlertProps {
  tone: AlertTone;
  children: ReactNode;
  action?: { label: string; onPress(): void };
}

const alert = '[data-ds] .ds-alert';

// Nocturne has no status colours, so tone uses existing tokens; the icon and a hidden tone word carry the meaning,
// never colour alone (WCAG 1.4.1). The hidden word uses the usual visually-hidden recipe; its 1px box is written in rem
// because the source rules ban px values
export const alertCss = `${alert} { display: flex; align-items: flex-start; gap: ${vars['space.2']}; padding: ${vars['space.3']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-inline-start-width: ${vars['space.1']}; border-radius: ${vars['radius.md']}; background: ${vars['theme.surface-raised']}; color: ${vars['theme.text']}; font-family: ${vars['font.family.sans']}; }
${alert}--info { border-inline-start-color: ${vars['theme.accent']}; }
${alert}--warning { border-inline-start-color: ${vars['theme.text']}; }
${alert}--error { border-inline-start-color: ${vars['theme.danger']}; }
${alert}--error .ds-icon { color: ${vars['theme.danger']}; }
${alert}-message { display: flex; flex: 1; align-items: flex-start; gap: ${vars['space.2']}; }
[data-ds] .ds-visually-hidden { position: absolute; width: 0.0625rem; height: 0.0625rem; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }`;

const TONES: Record<AlertTone, { role: 'status' | 'alert'; word: string; icon: () => ReactNode }> = {
  info: { role: 'status', word: 'Information', icon: InfoIcon },
  warning: { role: 'status', word: 'Warning', icon: WarningIcon },
  error: { role: 'alert', word: 'Error', icon: ErrorIcon },
};

export function Alert({ tone, children, action }: AlertProps) {
  useStyles('alert', alertCss);
  const { role, word, icon: Icon } = TONES[tone];
  // Only the icon and message are in the live region, so the action's label is not announced with the message
  return (
    <div className={`ds-alert ds-alert--${tone}`}>
      <div role={role} className="ds-alert-message">
        <Icon />
        <div className="ds-alert-text">
          <span className="ds-visually-hidden">{word}: </span>
          {children}
        </div>
      </div>
      {action && (
        <Button variant="secondary" onPress={action.onPress}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
