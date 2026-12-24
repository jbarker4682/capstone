import { valueKindOf, type CellValue, type PresentValue, type ValueFormat, type ValueKind } from './format-value.ts';

/** 1 sorts ascending, -1 descending. */
export type SortDirection = 1 | -1;

/**
 * Orders two values of one kind in `direction`. A missing value, or one its kind cannot read, sorts after every other
 * in both directions, so the rows without a value stay at the end.
 */
type ValueComparator = (a: CellValue | undefined, b: CellValue | undefined, direction: SortDirection) => number;

// A comparator over what a kind reads from each value; what it cannot read (undefined) counts as missing
function orderBy<Key>(read: (value: PresentValue) => Key | undefined, compare: (a: Key, b: Key) => number): ValueComparator {
  const keyOf = (value: CellValue | undefined) => (value === undefined || value === null ? undefined : read(value));
  return (a, b, direction) => {
    const [x, y] = [keyOf(a), keyOf(b)];
    if (x === undefined || y === undefined) {return Number(x === undefined) - Number(y === undefined);}
    const order = compare(x, y);
    // A tie stays 0 either way, never -0
    return order === 0 ? 0 : direction * order;
  };
}

// Decimals arrive as strings and are compared exactly from their digits, never through a JavaScript number
function compareDecimal(a: string, b: string): number {
  const negative = (text: string) => text.startsWith('-');
  if (negative(a) !== negative(b)) {return negative(a) ? -1 : 1;}
  const sign = negative(a) ? -1 : 1;
  const [aWhole = '', aFraction = ''] = a.replace(/^[-+]/, '').split('.');
  const [bWhole = '', bFraction = ''] = b.replace(/^[-+]/, '').split('.');
  const whole = (text: string) => text.replace(/^0+(?=\d)/, '');
  const [aw, bw] = [whole(aWhole), whole(bWhole)];
  if (aw.length !== bw.length) {return sign * (aw.length - bw.length);}
  if (aw !== bw) {return sign * (aw < bw ? -1 : 1);}
  const width = Math.max(aFraction.length, bFraction.length);
  const [af, bf] = [aFraction.padEnd(width, '0'), bFraction.padEnd(width, '0')];
  return af === bf ? 0 : sign * (af < bf ? -1 : 1);
}

// Compared, never subtracted: a difference of two large numbers can round to 0
const compareOrdered = <Ordered extends number | bigint | string>(a: Ordered, b: Ordered): number => (a < b ? -1 : a > b ? 1 : 0);

// The moment a timestamp names, whatever offset it is written in; one that does not parse counts as missing
function instantOf(value: PresentValue): number | undefined {
  const instant = Date.parse(String(value));
  return Number.isNaN(instant) ? undefined : instant;
}

// An integer exactly at any size, since a large one travels as text; one that is not an integer counts as missing
function integerOf(value: PresentValue): bigint | undefined {
  try {
    return BigInt(value);
  } catch {
    return undefined;
  }
}

/**
 * Each kind's order (#349): amounts and decimals exactly from their digits, integers as numbers, dates as their
 * `YYYY-MM-DD` text (whose text order is their time order), timestamps by instant, so two offsets of one moment tie
 * and mixed offsets sort by time (#344), and text by the reader's locale.
 */
const VALUE_COMPARATORS:{ readonly [Kind in ValueKind]: ValueComparator } = {
  currency: orderBy(String, compareDecimal),
  decimal: orderBy(String, compareDecimal),
  integer: orderBy(integerOf, compareOrdered),
  date: orderBy(String, compareOrdered),
  timestamp: orderBy(instantOf, compareOrdered),
  text: orderBy(String, (a, b) => a.localeCompare(b)),
};

/** Orders two values of a column by its kind's comparator; ascending unless `direction` says otherwise. */
export function compareValues(format: ValueFormat, a: CellValue | undefined, b: CellValue | undefined, direction: SortDirection = 1): number {
  return VALUE_COMPARATORS[valueKindOf(format)](a, b, direction);
}
