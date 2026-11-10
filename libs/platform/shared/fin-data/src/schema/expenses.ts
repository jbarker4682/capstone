import { users } from 'platform-shared-iam-data';
import { bigint, changesOf, column, date, numeric, table, text } from 'platform-shared-iam-data/schema';
import { categories } from './categories.ts';
import { fin } from './domain.ts';

/**
 * One user's expenses: user data, so each row has a row owner and forced row-level security (data-model.md). Roles
 * and metadata are deduced from the columns; only the overrides are stated.
 */
export const expenses = table(fin, 'expenses', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  grants: { fin_reader: ['select'], fin_writer: ['select', 'insert', 'update', 'soft-delete'], audit_reader: ['select'] },
  // A user's expenses by date: every list and summary reads one row owner's rows in a date range
  indexes: [['ownerUserId', 'spentOn']],
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    spentOn: date('spent_on').notNull(),
    description: column(text('description').notNull(), {
      meta: { pii: 'possible' },
      rules: { minLength: 1, maxLength: 200, trim: true },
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
