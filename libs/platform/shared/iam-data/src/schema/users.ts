import { AUDIT_READER } from 'platform-shared-postgres';
import { changesOf, column, table, text, uuid, type PgColumn } from '../helpers/index.ts';
import { iam } from './domain.ts';
import { roles } from './roles.ts';
import { titles } from './titles.ts';

/**
 * What a login looks like (data-model.md "iam.user_profiles"): lowercase `first.last` for people, `system.<name>` for
 * system users. db-migrate's persona list reuses it, so the pattern has one home.
 */
export const LOGIN_RULE = '^[a-z][a-z0-9._-]{1,62}$';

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
    [AUDIT_READER]: ['select'],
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
 * A user's profile, 1:1 with the user (data-model.md "iam.user_profiles"): the login a sign-in resolves, the role key
 * (`iam.roles`) and title (`iam.titles`), the display name, and a person's first and last names, the only personal
 * data kept (FR-052). In this file, not its own, since it and users reference each other and two files would form an
 * import cycle.
 */
export const userProfiles = table(iam, 'user_profiles', {
  kind: 'system',
  softDelete: true,
  grants: {
    [AUDIT_READER]: ['select'],
  },
  columns: {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id),
    displayName: column(text('display_name').notNull(), { meta: { pii: 'possible' }, searchable: true }),
    login: column(text('login').notNull().unique(), { meta: { pii: 'possible' }, rules: { pattern: LOGIN_RULE } }),
    roleId: text('role_id')
      .notNull()
      .references(() => roles.id),
    titleId: text('title_id')
      .notNull()
      .references(() => titles.id),
    firstName: column(text('first_name'), { meta: { pii: 'possible' } }),
    lastName: column(text('last_name'), { meta: { pii: 'possible' } }),
  },
});

export const userProfileChanges = changesOf(userProfiles);
