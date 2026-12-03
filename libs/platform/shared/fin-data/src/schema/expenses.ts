import { users } from 'platform-shared-iam-data';
import { bigint, changesOf, column, date, numeric, table, text } from 'platform-shared-iam-data/schema';
import { AUDIT_READER } from 'platform-shared-postgres';
import { categories } from './categories.ts';
import { fin, FIN_READER, FIN_WRITER } from './domain.ts';

/**
 * One user's expenses: user data, so each row has a row owner and forced row-level security (data-model.md). Roles
 * and metadata are deduced from the columns; only the overrides are stated.
 */
export const expenses = table(fin, 'expenses', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  grants: { [FIN_READER]: ['select'], [FIN_WRITER]: ['select', 'insert', 'update', 'soft-delete'], [AUDIT_READER]: ['select'] },
  // A user's expenses by date: every list and summary reads one row owner's rows in a date range
  indexes: [['ownerUserId', 'spentOn']],
  // The unit of work runs it under FIN_WRITER, the one group granted insert (ADR 0070); money is spent on a day that
  // has come, so spentOn may not be after today in the owner's time zone, which the validate trigger enforces too
  actions: [{ name: 'addExpense', kind: 'create', rules: [{ field: 'spentOn', kind: 'maxDate', bound: 'today' }] }],
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    spentOn: date('spent_on').notNull(),
    description: column(text('description').notNull(), {
      meta: { pii: 'possible' },
      rules: { minLength: 1, maxLength: 200, trim: true },
      searchable: true,
    }),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id),
    amount: column(numeric('amount', { precision: 12, scale: 2 }).notNull(), {
      meta: { measure: { unit: 'currency', currency: 'USD' } },
      rules: { minValue: { value: '0', exclusive: true } },
    }),
  },
});

export const expenseChanges = changesOf(expenses);
