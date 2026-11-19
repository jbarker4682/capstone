import { isAbsolute } from 'node:path';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { AUDIT_READER } from 'platform-shared-postgres';
import { expenses, FIN_READER, FIN_WRITER, finDatasets, finDomain } from '../index.ts';

describe('platform-shared-fin-data', () => {
  it('has a dataset for each record table, none for lookups or change tables', () => {
    expect(Object.keys(finDatasets)).toEqual(['expenses']);
  });

  it('exposes the visible expense columns, keys and internal columns left out', () => {
    expect((finDatasets['expenses']?.columns ?? []).map((item) => item.key)).toEqual([
      'spentOn',
      'description',
      'categoryId',
      'amount',
      'createdAt',
      'createdByUserId',
      'updatedAt',
      'updatedByUserId',
      'deletedAt',
      'deletedByUserId',
    ]);
  });

  it('shows the category by its label, with the lookup values as its value set', () => {
    const category = (finDatasets['expenses']?.columns ?? []).find((item) => item.key === 'categoryId');
    expect(category).toMatchObject({
      role: 'dimension',
      type: 'text',
      values: ['Food', 'Transport', 'Housing', 'Utilities', 'Entertainment', 'Health', 'Other'],
    });
  });

  it('marks the amount a measure in US dollars and the description possibly personal', () => {
    const columns = finDatasets['expenses']?.columns ?? [];
    expect(columns.find((item) => item.key === 'amount')).toMatchObject({ role: 'measure', measure: { unit: 'currency', currency: 'USD' } });
    expect(columns.find((item) => item.key === 'description')).toMatchObject({ role: 'dimension', pii: 'possible' });
  });

  // The published action contract (spec 012 data-model.md, contracts/mcp-server.md): addExpense fills every writable
  // column, and its date may not be after today
  it('publishes addExpense with its writable columns and its not-after-today rule', () => {
    const expensesDataset = finDatasets['expenses'];
    const writable = (expensesDataset?.columns ?? []).filter((item) => item.role === 'dimension' || item.role === 'measure').map((item) => item.key);
    expect(expensesDataset?.actions).toEqual([
      { name: 'addExpense', kind: 'create', fieldKeys: writable, rules: [{ field: 'spentOn', kind: 'maxDate', bound: 'today' }] },
    ]);
  });

  it('indexes expenses by row owner and date', () => {
    const index = getTableConfig(expenses).indexes.find((item) => item.config.name === 'expenses_owner_user_id_spent_on_idx');
    expect(index?.config.columns.map((item) => ('name' in item ? item.name : undefined))).toEqual(['owner_user_id', 'spent_on']);
  });

  it('describes its domain, dependencies, migration folder, groups, user-data tables, and matched columns', () => {
    expect(finDomain.name).toBe('fin');
    expect(finDomain.dependsOn).toEqual(['iam']);
    expect(isAbsolute(finDomain.migrations)).toBe(true);
    expect(finDomain.groups).toEqual([AUDIT_READER, FIN_READER, FIN_WRITER].sort());
    expect(finDomain.userDataTables).toEqual(['fin.expenses']);
    expect(finDomain.matchedColumns).toEqual([
      { table: 'fin.categories', columns: ['label'] },
      { table: 'fin.expenses', columns: ['description'] },
    ]);
  });
});
