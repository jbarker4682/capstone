import { is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import type { Domain } from './domain.ts';
import { helperObjects } from './helper-sql.ts';
import { isChangeTable } from './history.ts';
import { matchedColumns } from './matched-columns.ts';
import { findRecord } from './records.ts';

/** Everything the migration job, a test tenant, or a catalog check needs about a domain, derived from its schema module. */
export interface DomainDescriptor {
  readonly name: string;
  readonly dependsOn: readonly string[];
  readonly migrations: string;
  readonly groups: readonly string[];
  readonly userDataTables: readonly string[];
  readonly matchedColumns: readonly { readonly table: string; readonly columns: readonly string[] }[];
}

/**
 * Builds a domain descriptor from its `domain()` definition, migration folder path, and schema module exports.
 * Reads every record table exported by `exported`, so a new table or grant is picked up without a separate list.
 */
export function describeDomain(
  domain: Domain,
  migrations: string,
  exported: Record<string, unknown>,
): DomainDescriptor {
  const tables = Object.values(exported).filter(
    (value): value is PgTable => is(value, PgTable) && !isChangeTable(value) && findRecord(value)?.domain.name === domain.name,
  );
  const objects = tables.flatMap((table) => helperObjects(table));
  const groups = [
    ...new Set(
      objects.flatMap(({ key }) => (key.kind === 'table-grant' || key.kind === 'column-grant' ? [key.role] : [])),
    ),
  ].sort();
  const userDataTables = objects
    .flatMap(({ key }) => (key.kind === 'force-rls' ? [`${key.schema}.${key.table}`] : []))
    .sort();
  const ownTables = Object.fromEntries(tables.map((table, index) => [String(index), table]));
  return {
    name: domain.name,
    dependsOn: domain.dependsOn,
    migrations,
    groups,
    userDataTables,
    matchedColumns: matchedColumns(ownTables),
  };
}

/** Collects the unique group roles across `domains`, in alphabetical order. */
export function groupsOf(domains: readonly DomainDescriptor[]): string[] {
  return [...new Set(domains.flatMap((domain) => domain.groups))].sort();
}

/**
 * Orders `domains` so every domain in `dependsOn` comes before the domain that depends on it (`iam` first).
 * Refuses duplicate domain names, unknown dependencies, and dependency cycles.
 */
export function orderDomains(domains: readonly DomainDescriptor[]): DomainDescriptor[] {
  const byName = new Map<string, DomainDescriptor>();
  for (const domain of domains) {
    if (byName.has(domain.name)) throw new TypeError(`duplicate domain ${domain.name}`);
    byName.set(domain.name, domain);
  }
  const state = new Map<string, 'visiting' | 'visited'>();
  const ordered: DomainDescriptor[] = [];
  const visit = (domain: DomainDescriptor): void => {
    const current = state.get(domain.name);
    if (current === 'visited') return;
    if (current === 'visiting') throw new TypeError(`domain dependency cycle involving ${domain.name}`);
    state.set(domain.name, 'visiting');
    for (const dependency of domain.dependsOn) {
      const target = byName.get(dependency);
      if (target === undefined) throw new TypeError(`domain ${domain.name} depends on unknown domain ${dependency}`);
      visit(target);
    }
    state.set(domain.name, 'visited');
    ordered.push(domain);
  };
  for (const domain of domains) visit(domain);
  return ordered;
}
