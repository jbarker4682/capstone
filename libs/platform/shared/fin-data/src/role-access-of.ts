import type { RoleKey } from 'platform-shared-iam-data';
import { baseOfGroup } from 'platform-shared-postgres';
import { fin } from './schema/domain.ts';

// Derived from fin's `domain()` access declaration, the composition point for roles in fin (ADR 0090): no role is
// named here, so a new role is a row in iam.roles plus one entry in that declaration

/** What a role may do in fin: the group its reads use, that group's login base, and whether it may write. */
export interface ResolvedAccess {
  readonly readGroup: string;
  /** The login base the role reads through (`fin_rdr`), which also keys the login's secret setting. */
  readonly readLogin: string;
  readonly writes: boolean;
}

/** Whether `value` is a role key with access in fin. */
function isRoleKey(value: string): value is RoleKey {
  return fin.access.has(value);
}

/** The roles with access in fin, in declared order. */
export const ROLE_KEYS: readonly RoleKey[] = [...fin.access.keys()].filter(isRoleKey);

/** What `role` may do in fin; undefined for a role with no access here, whatever its source. */
export function roleAccessOf(role: string): ResolvedAccess | undefined {
  const access = fin.access.get(role);
  if (access === undefined) {return undefined;}
  return { readGroup: access.read, readLogin: baseOfGroup(access.read), writes: access.write !== undefined };
}
