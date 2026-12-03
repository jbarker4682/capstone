import { changesOf, column, lookup, text } from 'platform-shared-iam-data/schema';
import { AUDIT_READER } from 'platform-shared-postgres';
import { fin, FIN_READER, FIN_WRITER } from './domain.ts';

/**
 * Expense categories, declared in code with their rows (data-model.md "fin.categories"): shared lookup data, no row
 * owner, no row-level security. References show the label; display order is the UI's.
 */
export const categories = lookup(fin, 'categories', {
  columns: { id: text('id').primaryKey(), label: column(text('label').notNull(), { searchable: true }) },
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
  grants: { [FIN_READER]: ['select'], [FIN_WRITER]: ['select'], [AUDIT_READER]: ['select'] },
});

export const categoryChanges = changesOf(categories);
