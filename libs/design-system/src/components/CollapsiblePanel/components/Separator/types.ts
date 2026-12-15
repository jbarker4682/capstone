import type { Resizing, TierMark } from '../../types.ts';

export interface SeparatorProps extends Resizing {
  /**
   * DOM `id` of the collapsible panel element controlled by this resize separator.
   * @example ':r1:'
   */
  controls: string;

  /**
   * Panel label used to form the separator's accessible name (`Resize <label>`).
   * @example 'Conversations'
   */
  label: string;

  /**
   * Data attribute mark linking this separator to its generated container-query tier rules.
   */
  mark: TierMark;
}
