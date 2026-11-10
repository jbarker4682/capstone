// The fin schema entry, read by tools-schema and drizzle-kit (contracts/schema-dsl.md)
import { fin } from './domain.ts';

export { domainHelperObjects, helperObjects, lookupRows, lookupSql, requiredTables } from 'platform-shared-iam-data/schema';
export const finSchema = fin.schema;
export { categories, categoryChanges } from './categories.ts';
export { expenseChanges, expenses } from './expenses.ts';
