import { sql } from 'drizzle-orm';
import { check, index, pgSchema, text } from 'drizzle-orm/pg-core';
import { compareTables } from '../compare.ts';
import { describeTable } from '../describe.ts';

const fin = pgSchema('fin');

const v1 = fin.table('expenses', { id: text('id').primaryKey(), amount: text('amount').notNull(), memo: text('memo') });

describe('compareTables', () => {
  it('finds a created table', () => {
    expect(compareTables([], [describeTable(v1)])).toEqual([{ kind: 'create-table', table: 'fin.expenses' }]);
  });

  it('finds nothing when the table is unchanged', () => {
    expect(compareTables([describeTable(v1)], [describeTable(v1)])).toEqual([]);
  });

  it('finds added, changed, and removed columns', () => {
    const v2 = fin.table('expenses', { id: text('id').primaryKey(), amount: text('amount'), note: text('note') });
    expect(compareTables([describeTable(v1)], [describeTable(v2)])).toEqual([
      { kind: 'add-columns', table: 'fin.expenses', columns: ['note'] },
      { kind: 'alter-columns', table: 'fin.expenses', columns: ['amount'] },
      { kind: 'drop-columns', table: 'fin.expenses', columns: ['memo'] },
    ]);
  });

  it('finds a changed check or index as a table change', () => {
    const checked = fin.table(
      'expenses',
      { id: text('id').primaryKey(), amount: text('amount').notNull(), memo: text('memo') },
      (table) => [check('amount_set', sql`${table.amount} <> ''`), index('expenses_memo').on(table.memo)],
    );
    expect(compareTables([describeTable(v1)], [describeTable(checked)])).toEqual([
      { kind: 'alter-table', table: 'fin.expenses' },
    ]);
  });

  it('finds a dropped table', () => {
    expect(compareTables([describeTable(v1)], [])).toEqual([{ kind: 'drop-table', table: 'fin.expenses' }]);
  });

  it('does not depend on the order columns are declared in', () => {
    const reordered = fin.table('expenses', { memo: text('memo'), amount: text('amount').notNull(), id: text('id').primaryKey() });
    expect(compareTables([describeTable(v1)], [describeTable(reordered)])).toEqual([]);
  });
});
