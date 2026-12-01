import { useId, type ReactElement } from 'react';
import { Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from './Button.tsx';
import { focusRing, layer, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  /** Default "Cancel". */
  cancelLabel?: string;
  onConfirm: () => void;
  /**
   * The control that opens the dialog, e.g. a Button; focus returns to it on close. Without one, the caller opens the
   * dialog with `isOpen` and hears every close through `onOpenChange`; focus returns to the element focused before
   * it opened, while that element is still on the page.
   */
  children?: ReactElement;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
}

const dialog = '[data-ds] .ds-dialog';

// Parts follow Nocturne's dialog (title, body, actions with Cancel before the primary action)
export const dialogCss = `${dialog}-backdrop { position: fixed; inset: 0; z-index: ${layer.modal}; display: grid; place-items: center; padding: ${vars['space.4']}; background: color-mix(in srgb, ${vars['theme.text']} 40%, transparent); }
${dialog} { display: flex; flex-direction: column; gap: ${vars['space.3']}; max-width: 28rem; padding: ${vars['space.4']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; background: ${vars['theme.surface']}; color: ${vars['theme.text']}; box-shadow: ${vars['theme.shadow']}; font-family: ${vars['font.family.sans']}; outline: none; }
${dialog}-title { margin: 0; font-size: ${vars['font.size.md']}; font-weight: ${vars['font.weight.medium']}; }
${dialog}-body { margin: 0; }
${dialog}-actions { display: flex; justify-content: flex-end; gap: ${vars['space.2']}; }
${focusRing(dialog)}
${preferences(dialog)}`;

/** Asks before an action that cannot be undone; Escape and Cancel close it without acting. */
export function ConfirmDialog({ title, message, confirmLabel, cancelLabel = 'Cancel', onConfirm, children, isOpen, onOpenChange }: ConfirmDialogProps) {
  useStyles('dialog', dialogCss);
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
  if (children === undefined) return overlay;
  return (
    <DialogTrigger>
      {children}
      {overlay}
    </DialogTrigger>
  );
}
