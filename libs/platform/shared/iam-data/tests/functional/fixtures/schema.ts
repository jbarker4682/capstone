import { bigint, changesOf, column, domain, domainHelperObjects, helperObjects, numeric, requiredTables, table, text, uuid } from '../../../src/helpers/index.ts';

// A domain of its own, with role names no real domain uses, so the test depends only on the helpers
const fxt = domain('fxt');

export const fxSchema = fxt.schema;

export const items = table(fxt, 'items', {
  kind: 'system',
  softDelete: true,
  grants: { fxt_writer: ['select', 'insert', 'soft-delete'] },
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    label: column(text('label').notNull(), { rules: { minLength: 1, maxLength: 50, trim: true } }),
  },
});

export const users = table(fxt, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });

export const entries = table(fxt, 'entries', {
  kind: 'user-data',
  softDelete: true,
  owner: () => users.id,
  grants: { fxt_reader: ['select'], fxt_writer: ['select', 'insert', 'update', 'soft-delete'], audit_reader: ['select'] },
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    amount: column(numeric('amount', { precision: 12, scale: 2 }).notNull(), { rules: { minValue: { value: '0', exclusive: true } } }),
  },
});

export const itemChanges = changesOf(items);
export const userChanges = changesOf(users);
export const entryChanges = changesOf(entries);

export { domainHelperObjects, helperObjects, requiredTables };
