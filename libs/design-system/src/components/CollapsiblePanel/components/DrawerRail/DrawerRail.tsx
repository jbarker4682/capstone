import { Button } from 'react-aria-components';
import { ChevronRightIcon } from '../../../icons/ChevronRightIcon.tsx';
import type { DrawerRailProps } from './types.ts';

// The closed panel's look, standing in for the panel where the row has no room for it open; its button opens the
// drawer instead of the panel, so the user's own open or closed choice stays as it was
export function DrawerRail({ label, showLabel, rail, drawerOpen, onDrawerOpenChange, mark }: DrawerRailProps) {
  return (
    <div className="ds-collapsible-drawer-rail" {...mark}>
      <aside aria-label={label} className="ds-collapsible-area">
        <div className="ds-collapsible-bar">
          <Button
            aria-label={showLabel}
            aria-expanded={drawerOpen}
            aria-haspopup="dialog"
            onPress={() => onDrawerOpenChange?.(true)}
            className="ds-collapsible-toggle"
          >
            <ChevronRightIcon />
          </Button>
        </div>
        {rail !== undefined && <div className="ds-collapsible-rail">{rail}</div>}
      </aside>
    </div>
  );
}
