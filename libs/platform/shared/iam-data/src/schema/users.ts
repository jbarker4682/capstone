import { changesOf, column, table, text, uuid, type PgColumn } from '../helpers/index.ts';
import { iam } from './domain.ts';

/**
 * Every user a row can name, people and system users (data-model.md "iam.users"). System data: no row owner and no
 * row-level security, since services read it to check a request context's user; it holds no personal fields.
 */
export const users = table(iam, 'users', {
  kind: 'system',
  // Every *_by_user_id column of iam and of the domains depending on it references this table
  users: true,
  // References to a user show its display name. Declared, since users and userProfiles name each other and neither
  // type could be inferred first
  value: (): PgColumn => userProfiles.displayName,
  softDelete: true,
  grants: {
    fin_reader: [{ select: ['id', 'kind', 'deletedAt'] }],
    fin_writer: [{ select: ['id', 'kind', 'deletedAt'] }],
    audit_reader: ['select'],
  },
  columns: {
    id: uuid('id').primaryKey(),
    kind: column(text('kind').notNull(), { rules: { oneOf: ['person', 'system'] } }),
    /** For system users only, e.g. `db-migrate`; null for people. */
    systemName: text('system_name').unique(),
  },
});

export const userChanges = changesOf(users);

/**
 * A user's name to show, 1:1 with the user (data-model.md "iam.user_profiles"): the only personal data this spec
 * keeps (FR-052). In this file, not its own, since it and users reference each other and two files would form an
 * import cycle.
 */
export const userProfiles = table(iam, 'user_profiles', {
  kind: 'system',
  softDelete: true,
  grants: {
    fin_reader: [{ select: ['userId', 'displayName'] }],
    fin_writer: [{ select: ['userId', 'displayName'] }],
    audit_reader: ['select'],
  },
  columns: {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id),
    displayName: column(text('display_name').notNull(), { meta: { pii: 'possible' } }),
  },
});

export const userProfileChanges = changesOf(userProfiles);
