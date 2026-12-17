import { A2UI_REGISTRY } from 'runtime-agnostic-chat-contracts';
import { generate, randomSource } from 'tools-test-isolated/generate';
import { valueKindOf, type DataTableColumn } from '../format-value.ts';
import { compareValues, type SortDirection } from '../value-comparators.ts';

// Generated columns under keys no domain owns; the values are plain numbers, dates, times and words chosen for their
// order

const SEEDS = [1, 2, 3, 4, 5, 6];
const COLUMN = A2UI_REGISTRY.DataTable.schema.shape.columns.element;
const pad = (value: number) => String(value).padStart(2, '0');
const DIRECTIONS: readonly SortDirection[] = [1, -1];

/** An instant written as local time at an offset from UTC, as a database writes a timestamp with a time zone. */
function atOffset(instant: number, offsetMinutes: number): string {
  const local = new Date(instant + offsetMinutes * 60_000).toISOString().slice(0, 19);
  const size = Math.abs(offsetMinutes);
  return `${local}${offsetMinutes < 0 ? '-' : '+'}${pad(Math.floor(size / 60))}:${pad(size % 60)}`;
}

describe.each(SEEDS)('value comparators (seed %i)', (seed) => {
  const random = randomSource(seed);
  const column = (type: DataTableColumn['type'], measure: DataTableColumn['measure'] = null): DataTableColumn =>
    COLUMN.parse(generate(COLUMN, { seed: random.int(1, 2 ** 31 - 1), overrides: { '/type': () => type, '/measure': () => measure } }));
  const text = column('text');
  const amount = column('decimal', { unit: 'currency', currency: random.word(3, 3).toUpperCase() });
  const decimal = column('decimal');
  const day = column('date');
  const stamp = column('timestamp');
  const count = column('integer');

  it('orders a value by its kind: its unit when it has one, else its type', () => {
    expect(valueKindOf(amount)).toBe(amount.measure?.unit);
    expect(valueKindOf(decimal)).toBe(decimal.type);
  });

  it('compares amounts and decimals exactly from their digits', () => {
    for (const exact of [amount, decimal]) {
      expect(compareValues(exact, '9.75', '12.50')).toBeLessThan(0);
      expect(compareValues(exact, '100.00', '99.999')).toBeGreaterThan(0);
      expect(compareValues(exact, '-5', '3')).toBeLessThan(0);
      expect(compareValues(exact, '-5', '-3')).toBeLessThan(0);
      expect(compareValues(exact, '1.50', '1.5')).toBe(0);
      expect(compareValues(exact, '90071992547409930.01', '90071992547409930.02')).toBeLessThan(0);
    }
  });

  it('compares integers as numbers, exactly at any size', () => {
    const small = random.int(0, 999);
    expect(compareValues(count, small, small + random.int(1, 999))).toBeLessThan(0);
    // Past 2^53 a JavaScript number cannot tell these apart; a large integer travels as text
    const large = 2n ** 53n + BigInt(random.int(0, 999));
    expect(compareValues(count, String(large + 1n), String(large))).toBeGreaterThan(0);
    expect(compareValues(count, String(large), String(large))).toBe(0);
  });

  it('compares dates by their YYYY-MM-DD text, and text by the reader locale', () => {
    const [first, second] = [random.date(), random.date()].sort();
    if (first === undefined || second === undefined) throw new Error('expected two dates');
    expect(compareValues(day, first, second)).toBe(first === second ? 0 : -1);
    const [a, b] = [random.word(), random.word()];
    expect(compareValues(text, a, b)).toBe(a.localeCompare(b));
  });

  it('compares timestamps by instant: mixed offsets sort by time, and one moment at two offsets ties (#344)', () => {
    const instant = Date.UTC(random.int(2000, 2050), random.int(0, 11), random.int(1, 28), random.int(0, 23), random.int(0, 59));
    const hours = random.int(2, 12);
    // Written west of UTC its text reads earlier than an earlier instant written in UTC
    const west = atOffset(instant, -hours * 60);
    const hourBefore = new Date(instant - 3_600_000).toISOString();
    expect(west < hourBefore).toBe(true);
    expect(compareValues(stamp, west, hourBefore)).toBeGreaterThan(0);
    expect(compareValues(stamp, hourBefore, west)).toBeLessThan(0);
    // The same moment west of UTC, east of it, and in UTC with milliseconds
    expect(compareValues(stamp, west, atOffset(instant, random.int(1, 14) * 60))).toBe(0);
    expect(compareValues(stamp, west, new Date(instant).toISOString())).toBe(0);
  });

  it('reverses the order of values that are there when sorting descending', () => {
    expect(compareValues(amount, '9.75', '12.50', -1)).toBeGreaterThan(0);
    expect(compareValues(count, 2, 10, -1)).toBeGreaterThan(0);
    expect(compareValues(amount, '1.50', '1.5', -1)).toBe(0);
  });

  it('puts a missing value after any other in both directions, whatever the kind', () => {
    const present: readonly (readonly [DataTableColumn, string | number])[] = [
      [text, random.word()],
      [amount, random.decimal()],
      [decimal, random.decimal()],
      [day, random.date()],
      [stamp, random.timestamp()],
      [count, random.int(0, 999)],
    ];
    for (const [item, value] of present) {
      for (const direction of DIRECTIONS) {
        expect(compareValues(item, null, value, direction)).toBeGreaterThan(0);
        expect(compareValues(item, value, undefined, direction)).toBeLessThan(0);
        expect(compareValues(item, null, undefined, direction)).toBe(0);
      }
    }
  });

  it('counts a timestamp that does not parse, and an integer that is not one, as missing', () => {
    const unreadable = random.word();
    for (const direction of DIRECTIONS) {
      expect(compareValues(stamp, unreadable, random.timestamp(), direction)).toBeGreaterThan(0);
      expect(compareValues(count, `${random.int(0, 99)}.5`, random.int(0, 99), direction)).toBeGreaterThan(0);
    }
  });
});
