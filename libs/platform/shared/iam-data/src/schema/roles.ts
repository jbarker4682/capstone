import { AUDIT_READER } from 'platform-shared-postgres';
import { changesOf, column, lookup, text, type LookupKey } from '../helpers/index.ts';
import { iam } from './domain.ts';

/**
 * What a role key looks like (data-model.md "iam.roles"). The signed context and the tests of each domain's role
 * access reuse it, so the pattern has one home.
 */
export const ROLE_KEY_RULE = '^[a-z][a-z0-9_]{1,31}$';

/**
 * The roles a user can have (data-model.md "iam.roles"): these rows are which roles exist, and `user_profiles.role_id`
 * references them. A role a person can hold also needs access in at least one domain's `domain()` call; `system`
 * has none, so only system users hold it. The install test fails until both exist (ADR 0090).
 */
export const roles = lookup(iam, 'roles', {
  columns: {
    id: column(text('id').primaryKey(), { rules: { pattern: ROLE_KEY_RULE } }),
    label: text('label').notNull(),
  },
  value: 'label',
  values: [
    { key: 'member', value: 'Member' },
    { key: 'auditor', value: 'Auditor' },
    { key: 'system', value: 'System' },
  ],
  grants: { [AUDIT_READER]: ['select'] },
});

/** A role key, derived from the rows `roles` declares: a key with no row fails typecheck. */
export type RoleKey = LookupKey<typeof roles>;

export const roleChanges = changesOf(roles);
