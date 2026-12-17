import type { DataTableColumn } from 'design-system';
import type { MockRow } from './mocks/types.ts';

/** A column that sorts on the row's raw value and shows it formatted. */
export interface SampleColumn extends DataTableColumn {
  /**
   * Formats a mock row's value for display in the table cell.
   * @example (row) => `$${row.price}`
   */
  show: (row: MockRow) => string;

  /**
   * Extracts the raw sortable scalar from a mock row.
   * @example (row) => row.price
   */
  value: (row: MockRow) => string | number;
}
