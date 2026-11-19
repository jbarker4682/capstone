import type { CatalogComponentOf } from 'runtime-agnostic-chat-contracts';

/** One column of a `DataTable`, from the tool result's metadata (contracts/a2ui-catalog.md). */
export type DataTableColumn = CatalogComponentOf<'DataTable'>['columns'][number];

/** What a value's text depends on: its type and unit, which a table column and a card measure both carry. */
export type ValueFormat = Pick<DataTableColumn, 'type' | 'measure'>;

/** A value as the wire carries it (runtime-agnostic-shared-data-contracts `rowValue`). */
export type CellValue = string | number | null;

/** Shown for a missing value, so an empty cell is never mistaken for a blank one. */
export const NO_VALUE = '-';

/**
 * An amount in the surface's currency. The wire keeps money as a decimal string; it becomes a number only here, for
 * display, which is exact to the cent for any amount under about 90 trillion.
 */
export function formatMoney(value: CellValue, currency: string | undefined): string {
  if (value === null) return NO_VALUE;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  if (currency === undefined) return String(value);
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
}

/** A value's text: money in the surface's currency, everything else as the wire gives it. */
export function formatCell(column: ValueFormat, value: CellValue | undefined, currency: string | undefined): string {
  if (value === undefined || value === null) return NO_VALUE;
  // The surface's currency first (CURRENCY_PATH formats every amount in it); the column's own unit otherwise
  if (column.type === 'decimal' && column.measure?.unit === 'currency') return formatMoney(value, currency ?? column.measure.currency);
  return String(value);
}

/** An `asOf` timestamp as the reader's local date and time. */
export function formatAsOf(asOf: string): string {
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) return asOf;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
