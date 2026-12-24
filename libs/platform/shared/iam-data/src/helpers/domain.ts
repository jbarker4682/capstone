import { pgSchema, type PgSchema } from 'drizzle-orm/pg-core';
import type { TableRead } from './grants.ts';
import type { LookupKeys } from './lookup.ts';

const DOMAIN_NAME = /^[a-z]{3,4}$/;
const ROLE_NAME = /^[a-z][a-z0-9_]*$/;

/** What one role may do in a domain: the group its reads use, and the group its writes use, absent when it has none. */
export interface RoleAccess {
  readonly read: string;
  readonly write?: string;
}

/** One business domain: one PostgreSQL schema per tenant database (contracts/schema-dsl.md). */
export interface Domain {
  readonly name: string;
  /** Domains this one may reference; every dependency points toward `iam` (data-model.md). */
  readonly dependsOn: readonly string[];
  /**
   * By one of this domain's groups, the columns it reads from tables of the domains in `dependsOn`. Their grants go in
   * this domain's migrations, so a domain never names the groups of the domains that depend on it (ADR 0073).
   */
  readonly reads: Readonly<Record<string, readonly TableRead[]>>;
  /**
   * By role key, what each role may do in this domain; empty when the domain declares none. A role absent here has no
   * access to the domain (ADR 0090). It writes no SQL: grants stay on the tables.
   */
  readonly access: ReadonlyMap<string, RoleAccess>;
  /** Re-exported by the domain's schema entry, so drizzle-kit writes `CREATE SCHEMA`. */
  readonly schema: PgSchema;
}

function checkGroup(domain: string, group: string): void {
  if (!ROLE_NAME.test(group)) {throw new TypeError(`${domain}: role ${group} must match ^[a-z][a-z0-9_]*$`);}
}

export function domain<TRole extends string>(
  name: string,
  options: {
    dependsOn?: readonly string[];
    reads?: Readonly<Record<string, readonly TableRead[]>>;
    /**
     * `roles` is iam's roles lookup; the role keys are inferred from it alone, so a key in `by` with no role row is
     * refused at typecheck (ADR 0090).
     */
    access?: {
      readonly roles: LookupKeys<TRole>;
      readonly by: Readonly<Partial<Record<NoInfer<TRole>, RoleAccess>>>;
    };
  } = {},
): Domain {
  const dependsOn = options.dependsOn ?? [];
  const reads = options.reads ?? {};
  for (const value of [name, ...dependsOn]) {
    if (!DOMAIN_NAME.test(value)) {throw new TypeError(`domain name ${value} must match ^[a-z]{3,4}$`);}
  }
  for (const group of Object.keys(reads)) {checkGroup(name, group);}
  const by: Readonly<Partial<Record<string, RoleAccess>>> = options.access?.by ?? {};
  const access = new Map<string, RoleAccess>();
  for (const [role, granted] of Object.entries(by)) {
    if (granted === undefined) {continue;}
    checkGroup(name, granted.read);
    if (granted.write !== undefined) {checkGroup(name, granted.write);}
    access.set(role, granted);
  }
  return { name, dependsOn, reads, access, schema: pgSchema(name) };
}
