import { Column } from 'design-system';
import type { ReactNode } from 'react';

export interface A2UIColumnViewProps {
  /**
   * The column's children, already rendered by the surface, in order.
   * @example [<A2UIDataTableView key="table" {...tableProps} />, <A2UICardView key="card" {...cardProps} />]
   */
  readonly children: readonly ReactNode[];
}

/** A Column: its children stacked top to bottom. */
export function A2UIColumnView({ children }: A2UIColumnViewProps) {
  return <Column gap="space.3">{children}</Column>;
}
