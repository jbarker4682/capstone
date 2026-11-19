import { pgSchema, type PgSchema } from 'drizzle-orm/pg-core';
import type { TableRead } from './grants.ts';

const DOMAIN_NAME = /^[a-z]{3,4}$/;
const ROLE_NAME = /^[a-z][a-z0-9_]*$/;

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
  /** Re-exported by the domain's schema entry, so drizzle-kit writes `CREATE SCHEMA`. */
  readonly schema: PgSchema;
}

export function domain(
  name: string,
  options: { dependsOn?: readonly string[]; reads?: Readonly<Record<string, readonly TableRead[]>> } = {},
): Domain {
  const dependsOn = options.dependsOn ?? [];
  const reads = options.reads ?? {};
  for (const value of [name, ...dependsOn]) {
    if (!DOMAIN_NAME.test(value)) throw new TypeError(`domain name ${value} must match ^[a-z]{3,4}$`);
  }
  for (const group of Object.keys(reads)) {
    if (!ROLE_NAME.test(group)) throw new TypeError(`${name}: role ${group} must match ^[a-z][a-z0-9_]*$`);
  }
  return { name, dependsOn, reads, schema: pgSchema(name) };
}
