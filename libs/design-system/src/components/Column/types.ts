import type { ReactNode } from 'react';
import type { SpaceToken } from '../../types.ts';

export interface ColumnProps {
  /**
   * The column's children, laid out top to bottom.
   * @example [<Card key="first" level={2} title="First" />, <Card key="second" level={2} title="Second" />]
   */
  readonly children: ReactNode;

  /**
   * The space token applied between consecutive children.
   * @example 'space.3'
   */
  readonly gap: SpaceToken;
}
