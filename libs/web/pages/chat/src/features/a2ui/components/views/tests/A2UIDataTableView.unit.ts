import { randomSource } from 'tools-test-isolated/generate';
import type { BoundRow } from '../../../view-rows.ts';
import { historySourceOf, tableRows } from '../A2UIDataTableView.tsx';

// Generated sources, handles and values: a table offers history by what the service sent, never by a dataset's name

const SEEDS = [1, 2, 3, 4, 5, 6];

describe.each(SEEDS)('historySourceOf (seed %i)', (seed) => {
  const random = randomSource(seed);
  const source = random.key();
  const column = random.key();
  const rows: BoundRow[] = Array.from({ length: random.int(1, 5) }, () => ({ [column]: random.word(), ref: random.key() }));
  const index = random.int(0, rows.length - 1);

  it("names the table's history source when every row carries its handle", () => {
    expect(historySourceOf({ historySource: source }, rows)).toBe(source);
  });

  it('names none for a table without one, whatever its rows', () => {
    expect(historySourceOf({ historySource: null }, rows)).toBeUndefined();
  });

  it('names none when any row has no handle, as a summary group has none, or a handle that is not text', () => {
    const without = rows.map((row, at) => (at === index ? Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'ref')) : row));
    expect(historySourceOf({ historySource: source }, without)).toBeUndefined();
    const numbered = rows.map((row, at) => (at === index ? { ...row, ref: random.int(0, 999) } : row));
    expect(historySourceOf({ historySource: source }, numbered)).toBeUndefined();
  });

  it('names none for a table with no rows', () => {
    expect(historySourceOf({ historySource: source }, [])).toBeUndefined();
  });
});

describe.each(SEEDS)('tableRows (seed %i)', (seed) => {
  const random = randomSource(seed);
  const [text, number, missing] = [random.key(), random.key(), random.key()];
  const rows = Array.from({ length: random.int(0, 5) }, () => ({ [text]: random.word(), [number]: random.int(-99, 99), [missing]: null }));

  it('takes rows whose values are text, numbers or missing, as bound', () => {
    expect(tableRows(rows)).toEqual(rows);
  });

  it.each<[string, () => unknown]>([
    ['a value that is not a row list', () => ({ [text]: random.word() })],
    ['a row that is not an object', () => [random.word()]],
    ['a cell holding an object', () => [{ [text]: { [random.key()]: random.word() } }]],
    ['a cell holding a true or false', () => [{ [text]: random.bool() }]],
  ])('refuses %s', (_what, bound) => {
    expect(tableRows(bound())).toBeUndefined();
  });
});
