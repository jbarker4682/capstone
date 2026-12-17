import type { DataTableColumn } from 'design-system';
import type { ValueKind } from './format-value.ts';

/** How the design system's `DataTable` lays out one column. */
type DataTableColumnHints = Readonly<Pick<DataTableColumn, 'numeric' | 'nowrap'>>;

/**
 * Each kind's column layout (#349): numbers align at their end so their digits line up, and every kind but text keeps
 * to one line, so a long text column wraps instead of crushing a date or an amount.
 */
export const TABLE_COLUMN_HINTS: { readonly [Kind in ValueKind]: DataTableColumnHints } = {
  currency: { numeric: true, nowrap: true },
  decimal: { numeric: true, nowrap: true },
  integer: { numeric: true, nowrap: true },
  date: { nowrap: true },
  timestamp: { nowrap: true },
  text: {},
};
