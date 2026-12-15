import { useId } from 'react';
import { Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { Button } from '../Button/Button.tsx';
import { DIALOG_CSS } from './styles.ts';
import type { ConfirmDialogProps } from './types.ts';

/** Asks before an action that cannot be undone; Escape and Cancel close it without acting. */
export function ConfirmDialog({
  cancelLabel = 'Cancel',
  children,
  confirmLabel,
  isOpen,
  message,
  title,
  onConfirm,
  onOpenChange,
}: ConfirmDialogProps) {
  useStyles('dialog', DIALOG_CSS);
  const messageId = useId();

  const overlay = (
    <ModalOverlay
      className="ds-dialog-backdrop"
      {...(isOpen !== undefined && { isOpen })}
      {...(onOpenChange !== undefined && { onOpenChange })}
    >
      <Modal>
        <Dialog role="alertdialog" aria-describedby={messageId} className="ds-dialog">
          {({ close }) => (
            <>
              <Heading slot="title" className="ds-dialog-title">
                {title}
              </Heading>
              <p id={messageId} className="ds-dialog-body">
                {message}
              </p>
              <div className="ds-dialog-actions">
                <Button variant="secondary" onPress={close}>
                  {cancelLabel}
                </Button>
                <Button
                  onPress={() => {
                    onConfirm();
                    close();
                  }}
                >
                  {confirmLabel}
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );

  if (children === undefined) {
    return overlay;
  }

  return (
    <DialogTrigger>
      {children}
      {overlay}
    </DialogTrigger>
  );
}
