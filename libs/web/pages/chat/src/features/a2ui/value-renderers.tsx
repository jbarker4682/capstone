import type { ReactElement } from 'react';
import { NO_VALUE, VALUE_TEXT, valueKindOf, type CellValue, type PresentValue, type ValueContext, type ValueFormat, type ValueKind } from './format-value.ts';

/** Shows one value of a kind as an element; every view that shows a value looks its kind's up (#349). */
type ValueRenderer = (value: PresentValue, context: ValueContext) => ReactElement;

// The element each kind is shown in, so the machine-readable value travels with the shown text: a number in `<data>`
// with the value as sent, a date or time in `<time>` with it as its `dateTime`, text in a `<span>`. `data-value-type`
// names the kind, so a stylesheet can style one without any view naming it
const inData =
  (kind: ValueKind): ValueRenderer =>
  (value, context) => (
    <data value={String(value)} data-value-type={kind}>
      {VALUE_TEXT[kind](value, context)}
    </data>
  );

const inTime =
  (kind: ValueKind): ValueRenderer =>
  (value, context) => (
    <time dateTime={String(value)} data-value-type={kind}>
      {VALUE_TEXT[kind](value, context)}
    </time>
  );

const inSpan =
  (kind: ValueKind): ValueRenderer =>
  (value, context) => <span data-value-type={kind}>{VALUE_TEXT[kind](value, context)}</span>;

/** Each kind's renderer; the table, the card, a sent Form and a row's history all show values through it. */
const VALUE_RENDERERS:{ readonly [Kind in ValueKind]: ValueRenderer } = {
  currency: inData('currency'),
  decimal: inData('decimal'),
  integer: inData('integer'),
  date: inTime('date'),
  timestamp: inTime('timestamp'),
  text: inSpan('text'),
};

/**
 * A value as its kind's element. A missing one is the plain no-value mark, the same for every kind, with no
 * `aria-label`: a screen reader reads the mark, and a label on an element with no role fails axe.
 */
export function renderValue(format: ValueFormat, value: CellValue | undefined, currency: string | undefined): ReactElement | string {
  if (value === undefined || value === null) {return NO_VALUE;}
  return VALUE_RENDERERS[valueKindOf(format)](value, { currency, measure: format.measure ?? null });
}
