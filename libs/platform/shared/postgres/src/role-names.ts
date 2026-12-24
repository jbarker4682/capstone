/**
 * Every PostgreSQL group and login name (ADR 0070), built here from abbreviations defined once and never typed by
 * hand. A group is `<base>_grp` and a tenant's login `<tenant>_<base>_lgn`. A base is two or more short segments
 * joined by `_` (`fin_wrtr`, `chat_fin_orc`), each at most five characters, so names stay far below PostgreSQL's
 * 63-byte limit; the limit is still checked, since PostgreSQL would silently truncate a longer name.
 */

const ACCESS = { reader: 'rdr', writer: 'wrtr', migrator: 'mgrtr' } as const;

/** What a group's logins may do. */
export type Access = keyof typeof ACCESS;

const ORCHESTRATOR = 'orc';
const GROUP_SUFFIX = '_grp';
const LOGIN_SUFFIX = '_lgn';
// A base's segment: an owner, or an abbreviation
const SEGMENT = /^[a-z][a-z0-9]{0,4}$/;
// A group's owner: a domain (`fin`, `chat`) or another owner (`audit`, `db`)
const OWNER = /^[a-z][a-z0-9]{1,4}$/;
const TENANT = /^[a-z][a-z0-9]{1,4}$/;
// NAMEDATALEN - 1; every name here is ASCII, so characters are bytes
const MAX_NAME_LENGTH = 63;

/** What a tenant name must be: also a database name and every login's prefix, so callers check it before any file or SQL. */
export const TENANT_NAME_RULE = 'lowercase, ^[a-z][a-z0-9]{1,4}$, not pg';

/** Whether `name` can be a tenant. `pg` would start every login with `pg_`, which PostgreSQL reserves. */
export function isTenantName(name: string): boolean {
  return TENANT.test(name) && name !== 'pg';
}

function limited(name: string): string {
  if (name.length > MAX_NAME_LENGTH) {throw new TypeError(`${name} is longer than ${MAX_NAME_LENGTH} bytes`);}
  return name;
}

function checkedBase(base: string): string {
  const segments = base.split('_');
  if (segments.length < 2 || !segments.every((segment) => SEGMENT.test(segment))) {
    throw new TypeError(`role base ${base} must be two or more ^[a-z][a-z0-9]{0,4}$ segments joined by _`);
  }
  return base;
}

function checkedOwner(owner: string): string {
  if (!OWNER.test(owner)) {throw new TypeError(`role owner ${owner} must match ^[a-z][a-z0-9]{1,4}$`);}
  return owner;
}

/** The base of an owner's group for one kind of access: `fin_wrtr` for the fin domain's writers. */
export function roleBase(owner: string, access: Access): string {
  return `${checkedOwner(owner)}_${ACCESS[access]}`;
}

/** The base of the orchestrator for a set of two or more domains (`chat_fin_orc`): sorted, so a set has one name. */
export function orchestratorBase(domains: readonly string[]): string {
  const sorted = [...new Set(domains)].sort();
  if (sorted.length < 2) {throw new TypeError('an orchestrator bridges two or more domains');}
  return checkedBase(`${sorted.map(checkedOwner).join('_')}_${ORCHESTRATOR}`);
}

/** `fin_wrtr_grp`: the group role for a base. */
export function groupName(base: string): string {
  return limited(`${checkedBase(base)}${GROUP_SUFFIX}`);
}

/** The base of a group name: `fin_wrtr` for `fin_wrtr_grp`. */
export function baseOfGroup(group: string): string {
  if (!group.endsWith(GROUP_SUFFIX)) {throw new TypeError(`group ${group} must end in ${GROUP_SUFFIX}`);}
  return checkedBase(group.slice(0, -GROUP_SUFFIX.length));
}

/** `fin_wrtr_lgn`: a login's name without its tenant, which also names the file and parameter holding its password. */
export function loginSuffix(base: string): string {
  return `${checkedBase(base)}${LOGIN_SUFFIX}`;
}

/** `demo_fin_wrtr_lgn`: a tenant's login for a base. Logins are server-wide, so the tenant keeps them apart. */
export function loginName(tenant: string, base: string): string {
  if (!isTenantName(tenant)) {throw new TypeError(`tenant must be ${TENANT_NAME_RULE}`);}
  return limited(`${tenant}_${loginSuffix(base)}`);
}

/** The base of every tenant's migrator login and its group. */
export const DB_MIGRATOR_BASE = roleBase('db', 'migrator');

/** The bases of a tenant's logins: the migrator's, then one per group, in order. */
export function loginBases(groups: readonly string[]): string[] {
  const bases = [DB_MIGRATOR_BASE, ...groups.map(baseOfGroup)];
  if (new Set(bases).size !== bases.length) {throw new TypeError(`groups name a login twice: ${groups.join(', ')}`);}
  return bases;
}

/**
 * The names a test tenant needs (tools-test-isolated `createTestTenant`): passed in with `bootstrapTenant`, because a
 * tool project cannot import a platform library.
 */
export const tenantRoleNames = { loginBases, loginName } as const;
