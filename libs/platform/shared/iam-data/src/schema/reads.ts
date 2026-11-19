import type { TableRead } from '../helpers/index.ts';
import { apps } from './apps.ts';
import { userProfiles, users } from './users.ts';

/**
 * What the context check reads (`withDataContext`, src/context.ts): every group that opens a request context needs
 * these. A domain grants them to its own groups through `domain()`'s `reads`, so iam names no other domain's group
 * (ADR 0073).
 */
export const CONTEXT_READS: readonly TableRead[] = [
  { table: users, select: ['id', 'kind', 'deletedAt'] },
  { table: apps, select: ['id', 'deletedAt'] },
];

/** What a user column's shown value reads (`users.value` is `userProfiles.displayName`), for a domain that shows user names. */
export const USER_NAME_READS: readonly TableRead[] = [{ table: userProfiles, select: ['userId', 'displayName'] }];
