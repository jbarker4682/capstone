import { Button, Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { ChevronLeftIcon } from '../../../icons/ChevronLeftIcon.tsx';
import type { DrawerProps } from './types.ts';

// react-aria's modal: Escape and the backdrop close it, focus stays inside it and returns to the control that opened
// it. It is portalled to the root, outside the row, so a wider window leaves it open until it closes
export function Drawer({ label, heading, hideLabel, action, drawerOpen, onDrawerOpenChange, width, children }: DrawerProps) {
  return (
    <ModalOverlay
      isOpen={drawerOpen}
      {...(onDrawerOpenChange !== undefined && { onOpenChange: onDrawerOpenChange })}
      isDismissable
      className="ds-collapsible-drawer-backdrop"
    >
      <Modal
        className={width === undefined ? 'ds-collapsible-drawer' : 'ds-collapsible-drawer ds-collapsible-drawer--resizable'}
        {...(width !== undefined && { style: width })}
      >
        <Dialog aria-label={label} className="ds-collapsible-dialog">
          <div className="ds-collapsible-bar">
            <Button slot="close" aria-label={hideLabel} className="ds-collapsible-toggle">
              <ChevronLeftIcon />
            </Button>
            {heading !== undefined && <h2 className="ds-collapsible-heading">{heading}</h2>}
            {action !== undefined && <div className="ds-collapsible-action">{action}</div>}
          </div>
          <div className="ds-collapsible-content">{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
