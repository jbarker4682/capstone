import type { ReactElement } from 'react';

export interface ConfirmDialogProps {
  /**
   * Label for the primary confirmation button.
   * @example 'Delete conversation'
   */
  confirmLabel: string;

  /**
   * Body copy explaining what confirming will do.
   * @example 'This conversation and its answers will be removed.'
   */
  message: string;

  /**
   * Dialog heading text.
   * @example 'Delete conversation?'
   */
  title: string;

  /**
   * Callback invoked when the user confirms the irreversible action.
   */
  onConfirm: () => void;

  /**
   * Label for the cancel button.
   * Defaults to `'Cancel'`.
   * @example 'Keep'
   */
  cancelLabel?: string;

  /**
   * Trigger element (such as a `Button`) that opens the dialog and receives focus on close.
   * When omitted, control visibility with `isOpen` and `onOpenChange`.
   */
  children?: ReactElement;

  /**
   * Controlled open state when no trigger child is passed.
   * @example true
   */
  isOpen?: boolean;

  /**
   * Callback invoked when the controlled dialog opens or closes.
   */
  onOpenChange?: (isOpen: boolean) => void;
}
