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
import { AUDIT_READER, groupName, roleBase } from 'platform-shared-postgres';

export { domainHelperObjects, helperObjects, lookupRows, lookupSql, requiredTables };

export const fxt = domain('fxt', { dependsOn: ['iam'] });
export const fxtSchema = fxt.schema;

export const notes = table(fxt, 'notes', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  // The fixture domain's own groups, built as every group name is (ADR 0070)
  grants: {
    [groupName(roleBase(fxt.name, 'reader'))]: ['select'],
    [groupName(roleBase(fxt.name, 'writer'))]: ['select', 'insert', 'update', 'soft-delete'],
    [AUDIT_READER]: ['select'],
  },
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    body: text('body').notNull(),
    topic: text('topic'),
  },
});

export const noteChanges = changesOf(notes);
