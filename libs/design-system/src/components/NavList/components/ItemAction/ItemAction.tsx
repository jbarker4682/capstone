import { Button as AriaButton } from 'react-aria-components';
import { Button } from '../../../Button/Button.tsx';
import type { ItemActionProps } from './types.ts';

export function ItemAction({ action, itemLabel }: ItemActionProps) {
  const name = `${action.label} ${itemLabel}`;

  if (action.icon === undefined) {
    return (
      <Button variant="secondary" aria-label={name} onPress={action.onPress} {...(action.isDisabled && { isDisabled: true })}>
        {action.label}
      </Button>
    );
  }

  return (
    <AriaButton aria-label={name} onPress={action.onPress} {...(action.isDisabled && { isDisabled: true })} className="ds-nav-list-action">
      {action.icon}
    </AriaButton>
  );
}
