import { changesOf, lookup, text } from 'platform-shared-iam-data/schema';
import { fin } from './domain.ts';

/**
 * Expense categories, declared in code with their rows (data-model.md "fin.categories"): shared lookup data, no row
 * owner, no row-level security. References show the label; display order is the UI's.
 */
export const categories = lookup(fin, 'categories', {
  columns: { id: text('id').primaryKey(), label: text('label').notNull() },
  value: 'label',
  values: [
    { key: 'food', value: 'Food' },
    { key: 'transport', value: 'Transport' },
    { key: 'housing', value: 'Housing' },
    { key: 'utilities', value: 'Utilities' },
    { key: 'entertainment', value: 'Entertainment' },
    { key: 'health', value: 'Health' },
    { key: 'other', value: 'Other' },
  ],
  grants: { fin_reader: ['select'], fin_writer: ['select'], audit_reader: ['select'] },
});

export const categoryChanges = changesOf(categories);
