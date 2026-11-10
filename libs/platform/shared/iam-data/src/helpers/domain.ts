import { pgSchema, type PgSchema } from 'drizzle-orm/pg-core';

const DOMAIN_NAME = /^[a-z]{3,4}$/;

/** One business domain: one PostgreSQL schema per tenant database (contracts/schema-dsl.md). */
export interface Domain {
  readonly name: string;
  /** Domains this one may reference; every dependency points toward `iam` (data-model.md). */
  readonly dependsOn: readonly string[];
  /** Re-exported by the domain's schema entry, so drizzle-kit writes `CREATE SCHEMA`. */
  readonly schema: PgSchema;
}

export function domain(name: string, options: { dependsOn?: readonly string[] } = {}): Domain {
  const dependsOn = options.dependsOn ?? [];
  for (const value of [name, ...dependsOn]) {
    if (!DOMAIN_NAME.test(value)) throw new TypeError(`domain name ${value} must match ^[a-z]{3,4}$`);
  }
  return { name, dependsOn, schema: pgSchema(name) };
}
