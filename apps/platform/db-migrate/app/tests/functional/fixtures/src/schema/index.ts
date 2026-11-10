// Generated migrations in ../migrations/ were produced with `schema sync` (v1 -> 0000, v2 -> 0001).
import { users } from 'platform-shared-iam-data';
import {
  bigint,
  changesOf,
  domain,
  domainHelperObjects,
  helperObjects,
  lookupRows,
  lookupSql,
  requiredTables,
  table,
  text,
} from 'platform-shared-iam-data/schema';

export { domainHelperObjects, helperObjects, lookupRows, lookupSql, requiredTables };

export const fxt = domain('fxt', { dependsOn: ['iam'] });
export const fxtSchema = fxt.schema;

export const notes = table(fxt, 'notes', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  grants: {
    fxt_reader: ['select'],
    fxt_writer: ['select', 'insert', 'update', 'soft-delete'],
    audit_reader: ['select'],
  },
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    body: text('body').notNull(),
    topic: text('topic'),
  },
});

export const noteChanges = changesOf(notes);
