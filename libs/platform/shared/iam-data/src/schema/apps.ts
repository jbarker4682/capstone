import { changesOf, table, text } from '../helpers/index.ts';
import { iam } from './domain.ts';

/** The services a request context may name, by stable service name (data-model.md "iam.apps"). */
export const apps = table(iam, 'apps', {
  kind: 'system',
  softDelete: true,
  grants: {
    fin_reader: [{ select: ['id', 'deletedAt'] }],
    fin_writer: [{ select: ['id', 'deletedAt'] }],
    audit_reader: ['select'],
  },
  columns: {
    id: text('id').primaryKey(),
    description: text('description').notNull(),
  },
});

export const appChanges = changesOf(apps);
