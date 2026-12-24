import type { CatalogComponentOf } from 'runtime-agnostic-chat-contracts';

/** One column of a `DataTable`, from the tool result's metadata (contracts/a2ui-catalog.md). */
export type DataTableColumn = CatalogComponentOf<'DataTable'>['columns'][number];

/**
 * What a value's text depends on: its type and unit, which a table column, a card measure and a Form field all carry.
 * A Form field's unit is optional, since a Form saved before fields had one carries none (#243).
 */
export interface ValueFormat {
  readonly type: DataTableColumn['type'];
  readonly measure?: DataTableColumn['measure'] | undefined;
}

/** What a value is, for showing, sorting and laying it out: its unit when it has one (an amount), else its type. */
export type ValueKind = NonNullable<DataTableColumn['measure']>['unit'] | DataTableColumn['type'];

/** A value as the wire carries it (runtime-agnostic-shared-data-contracts `rowValue`). */
export type CellValue = string | number | null;

/** A value that is there: what the kind registries take, since a missing value shows and sorts the same for every kind. */
export type PresentValue = Exclude<CellValue, null>;

/** What a value's text needs besides the value: the surface's currency, and the value's own unit. */
export interface ValueContext {
  /** The surface's currency (CURRENCY_PATH), which every amount is formatted in. */
  readonly currency: string | undefined;
  readonly measure: DataTableColumn['measure'];
}

/** Shown for a missing value, so an empty cell is never mistaken for a blank one. */
export const NO_VALUE = '-';

/** The kind a value is shown, sorted and laid out as; every registry of kinds is looked up by it. */
export function valueKindOf(format: ValueFormat): ValueKind {
  return format.measure?.unit ?? format.type;
}

/**
 * An amount in the surface's currency. The wire keeps money as a decimal string; it becomes a number only here, for
 * display, which is exact to the cent for any amount under about 90 trillion.
 */
export function formatMoney(value: CellValue, currency: string | undefined): string {
  if (value === null) {return NO_VALUE;}
  const amount = Number(value);
  if (!Number.isFinite(amount)) {return String(value);}
  if (currency === undefined) {return String(value);}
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
  if (parts === null) {return value;}
  const [, year, month, day] = parts;
  if (month === undefined) {return value;}
  const date = new Date(Number(year), Number(month) - 1, day === undefined ? 1 : Number(day));
  // A month or day out of range (2026-13, 2026-02-30) rolls over in Date; shown as sent instead
  if (date.getMonth() !== Number(month) - 1 || (day !== undefined && date.getDate() !== Number(day))) {return value;}
  return new Intl.DateTimeFormat(undefined, day === undefined ? { month: 'long', year: 'numeric' } : { dateStyle: 'medium' }).format(date);
}

/** An `asOf` timestamp as the reader's local date and time. */
export function formatAsOf(asOf: string): string {
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) {return asOf;}
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/**
 * Each kind's text, through `Intl`'s formatters where the reader's locale changes it: money in the surface's currency
 * (the value's own unit otherwise), dates and times in the reader's locale. Decimals and integers show as sent: the
 * wire keeps them as exact text, which a JavaScript number would round. The value renderers show this text, and a
 * table's filter matches it, so what is found is what is shown.
 */
export const VALUE_TEXT: { readonly [Kind in ValueKind]: (value: PresentValue, context: ValueContext) => string } = {
  currency: (value, { currency, measure }) => formatMoney(value, currency ?? measure?.currency),
  decimal: String,
  integer: String,
  date: (value) => formatDate(String(value)),
  timestamp: (value) => formatAsOf(String(value)),
  text: String,
};

/** A value's text, by its kind; a missing one as the no-value mark. */
export function formatCell(format: ValueFormat, value: CellValue | undefined, currency: string | undefined): string {
  if (value === undefined || value === null) {return NO_VALUE;}
  return VALUE_TEXT[valueKindOf(format)](value, { currency, measure: format.measure ?? null });
}
