import { useStyles } from '../../hooks/use-styles.ts';
import { Button } from '../Button/Button.tsx';
import { TONES } from './constants.ts';
import { ALERT_CSS } from './styles.ts';
import type { AlertProps } from './types.ts';

export function Alert({ tone, children, action }: AlertProps) {
  useStyles('alert', ALERT_CSS);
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
