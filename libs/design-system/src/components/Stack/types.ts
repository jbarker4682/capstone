import type { ReactNode } from 'react';
import type { SpaceToken } from '../../types.ts';

export interface StackProps {
  /**
   * The vertical stack children separated by the chosen spacing token.
   */
  children: ReactNode;

  /**
   * The space token applied between consecutive children.
   * @example 'space.3'
   */
  gap: SpaceToken;
}
