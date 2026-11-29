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

// A calendar date as the wire sends it: a year, a year and month, or a full date (no time, so no time zone)
const CALENDAR_DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

/**
 * A `date` value in the reader's locale: a full date as a medium date, a year and month as the month and year, a year
 * as is, anything else as sent. It is built from its parts as a local date, so it never moves a day: a bare
 * `new Date('2026-11-22')` is UTC midnight, the 21st west of UTC.
 */
export function formatDate(value: string): string {
  const parts = CALENDAR_DATE.exec(value);
  if (parts === null) return value;
  const [, year, month, day] = parts;
  if (month === undefined) return value;
  const date = new Date(Number(year), Number(month) - 1, day === undefined ? 1 : Number(day));
  // A month or day out of range (2026-13, 2026-02-30) rolls over in Date; shown as sent instead
  if (date.getMonth() !== Number(month) - 1 || (day !== undefined && date.getDate() !== Number(day))) return value;
  return new Intl.DateTimeFormat(undefined, day === undefined ? { month: 'long', year: 'numeric' } : { dateStyle: 'medium' }).format(date);
}

/** A value's text: money in the surface's currency, dates and times in the reader's locale, the rest as sent. */
export function formatCell(column: ValueFormat, value: CellValue | undefined, currency: string | undefined): string {
  if (value === undefined || value === null) return NO_VALUE;
  // The surface's currency first (CURRENCY_PATH formats every amount in it); the column's own unit otherwise
  if (column.type === 'decimal' && column.measure?.unit === 'currency') return formatMoney(value, currency ?? column.measure.currency);
  if (column.type === 'timestamp') return formatAsOf(String(value));
  if (column.type === 'date') return formatDate(String(value));
  return String(value);
}

/** An `asOf` timestamp as the reader's local date and time. */
export function formatAsOf(asOf: string): string {
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) return asOf;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
