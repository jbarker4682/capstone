export interface DesignSystemPickerProps {
  /**
   * Storage sink where the selected design-system key is persisted; defaults to `window.localStorage`.
   */
  storage?: Pick<Storage, 'setItem'>;
}
