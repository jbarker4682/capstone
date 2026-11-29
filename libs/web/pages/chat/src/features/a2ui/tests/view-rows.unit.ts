import { chatCatalog } from 'runtime-agnostic-chat-contracts';
import { generate, randomSource } from 'tools-test-isolated/generate';
import { formatCell, formatDate, formatMoney, NO_VALUE, type DataTableColumn } from '../format-value.ts';
import { compareValues, viewRows, type BoundRow } from '../view-rows.ts';

// Generated columns under keys no domain owns; the values are plain numbers, dates and words chosen for their order

const SEEDS = [1, 2, 3, 4, 5, 6];
const COLUMN = chatCatalog.DataTable.schema.shape.columns.element;

describe.each(SEEDS)('table rows in client mode (seed %i)', (seed) => {
  const random = randomSource(seed);
  const used = new Set(['ref']);
  const fresh = () => {
    let key = random.key();
    while (used.has(key)) key = random.key();
    used.add(key);
    return key;
  };
  const column = (type: DataTableColumn['type'], measure: DataTableColumn['measure'] = null): DataTableColumn =>
    COLUMN.parse(generate(COLUMN, { seed: random.int(1, 2 ** 31 - 1), overrides: { '/key': fresh, '/type': () => type, '/measure': () => measure } }));
  const currency = random.word(3, 3).toUpperCase();
  const text = column('text');
  const amount = column('decimal', { unit: 'currency', currency });
  const day = column('date');
  const count = column('integer');
  const columns = [text, amount, day, count];
  const [a, b, c, d] = [fresh(), fresh(), fresh(), fresh()];
  const rows: BoundRow[] = [
    { ref: 'a', [text.key]: a, [amount.key]: '12.50', [day.key]: '2026-10-03', [count.key]: 2 },
    { ref: 'b', [text.key]: b, [amount.key]: '9.75', [day.key]: '2026-10-01', [count.key]: 10 },
    { ref: 'c', [text.key]: c, [amount.key]: '100.00', [day.key]: '2026-10-02', [count.key]: 1 },
    { ref: 'd', [text.key]: d, [amount.key]: null, [day.key]: '2026-10-04', [count.key]: null },
  ];
  const view = { filter: '', pageIndex: 0, pageSize: 20, currency };
  const refs = (shown: readonly BoundRow[]) => shown.map((row) => row['ref']);

  describe('compareValues', () => {
    it('compares decimals exactly from their digits', () => {
      expect(compareValues(amount, '9.75', '12.50')).toBeLessThan(0);
      expect(compareValues(amount, '100.00', '99.999')).toBeGreaterThan(0);
      expect(compareValues(amount, '-5', '3')).toBeLessThan(0);
      expect(compareValues(amount, '-5', '-3')).toBeLessThan(0);
      expect(compareValues(amount, '1.50', '1.5')).toBe(0);
      expect(compareValues(amount, '90071992547409930.01', '90071992547409930.02')).toBeLessThan(0);
    });

    it('compares integers as numbers, dates as their ISO text, text by locale', () => {
      expect(compareValues(count, 2, 10)).toBeLessThan(0);
      expect(compareValues(day, '2026-10-01', '2026-10-03')).toBeLessThan(0);
      expect(compareValues(text, a, b)).toBe(a.localeCompare(b));
    });

    it('puts a missing value after any other, whatever the type', () => {
      for (const item of columns) {
        expect(compareValues(item, null, '1')).toBeGreaterThan(0);
        expect(compareValues(item, '1', undefined)).toBeLessThan(0);
        expect(compareValues(item, null, undefined)).toBe(0);
      }
    });
  });

  describe('viewRows', () => {
    it('sorts by the column type, keeping missing values last in both directions', () => {
      expect(refs(viewRows(rows, columns, { ...view, sort: { column: amount.key, direction: 'ascending' } }).rows)).toEqual(['b', 'a', 'c', 'd']);
      expect(refs(viewRows(rows, columns, { ...view, sort: { column: amount.key, direction: 'descending' } }).rows)).toEqual(['c', 'a', 'b', 'd']);
      expect(refs(viewRows(rows, columns, { ...view, sort: { column: count.key, direction: 'descending' } }).rows)).toEqual(['b', 'a', 'c', 'd']);
      expect(refs(viewRows(rows, columns, { ...view, sort: { column: day.key, direction: 'ascending' } }).rows)).toEqual(['b', 'c', 'a', 'd']);
    });

    it('filters on the shown text of every cell, ignoring case', () => {
      expect(refs(viewRows(rows, columns, { ...view, filter: b.toUpperCase() }).rows)).toEqual(['b']);
      const shownAmount = formatCell(amount, '100.00', currency);
      expect(refs(viewRows(rows, columns, { ...view, filter: shownAmount }).rows)).toEqual(['c']);
    });

    it('pages the matches and moves back to the last page when the filter leaves fewer', () => {
      const paged = viewRows(rows, columns, { ...view, pageSize: 3, pageIndex: 1 });
      expect(refs(paged.rows)).toEqual(['d']);
      expect(paged.matched).toBe(4);
      const filtered = viewRows(rows, columns, { ...view, pageSize: 3, pageIndex: 1, filter: a });
      expect(filtered).toEqual({ rows: [rows[0]], matched: 1, pageIndex: 0 });
    });
  });

  describe('formatCell', () => {
    it("formats money in the surface's currency, falling back to the column's unit", () => {
      const other = random.word(3, 3).toUpperCase();
      expect(formatCell(amount, '12.50', other)).toBe(new Intl.NumberFormat(undefined, { style: 'currency', currency: other }).format(12.5));
      expect(formatCell(amount, '12.50', undefined)).toBe(formatMoney('12.50', currency));
    });

    // Dates and times have their own tests (format-value.unit.ts); here only which column takes which format
    it('formats only a money column as money and a date column as a date, and shows missing values as a placeholder and others as sent', () => {
      expect(formatCell(column('decimal'), '12.50', currency)).toBe('12.50');
      expect(formatCell(amount, null, currency)).toBe(NO_VALUE);
      expect(formatCell(day, undefined, currency)).toBe(NO_VALUE);
      expect(formatCell(day, '2026-10-01', currency)).toBe(formatDate('2026-10-01'));
      expect(formatCell(count, 3, currency)).toBe('3');
    });
  });
});
