import { is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { groupName, orchestratorBase } from 'platform-shared-postgres';
import type { Domain, RoleAccess } from './domain.ts';
import { rolesWhere, type Privilege } from './grants.ts';
import { helperObjects } from './helper-sql.ts';
import { isChangeTable } from './history.ts';
import { matchedColumns } from './matched-columns.ts';
import { findRecord, tableRecord } from './records.ts';

/** Everything the migration job, a test tenant, or a catalog check needs about a domain, derived from its schema module. */
export interface DomainDescriptor {
  readonly name: string;
  readonly dependsOn: readonly string[];
  readonly migrations: string;
  readonly groups: readonly string[];
  /** The groups granted `insert`, `update` or `soft-delete` on any of the domain's tables, sorted (ADR 0070). */
  readonly writeGroups: readonly string[];
  readonly userDataTables: readonly string[];
  readonly matchedColumns: readonly { readonly table: string; readonly columns: readonly string[] }[];
  /** By role key, what each role may do in the domain, as its `domain()` call declares (ADR 0090). */
  readonly access: ReadonlyMap<string, RoleAccess>;
}

/** One orchestrator group for a set of domains: its base, its name, and the write groups it may switch to. */
export interface Orchestration {
  readonly base: string;
  readonly group: string;
  readonly members: readonly string[];
}

const WRITES: ReadonlySet<Privilege> = new Set<Privilege>(['insert', 'update', 'soft-delete']);

function writesAny(privileges: readonly Privilege[]): boolean {
  return privileges.some((privilege) => WRITES.has(privilege));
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
  const writeGroups = [...new Set(tables.flatMap((table) => rolesWhere(tableRecord(table).grants, writesAny)))].sort();
  const userDataTables = objects
    .flatMap(({ key }) => (key.kind === 'force-rls' ? [`${key.schema}.${key.table}`] : []))
    .sort();
  const ownTables = Object.fromEntries(tables.map((table, index) => [String(index), table]));
  return {
    name: domain.name,
    dependsOn: domain.dependsOn,
    migrations,
    groups,
    writeGroups,
    userDataTables,
    matchedColumns: matchedColumns(ownTables),
    access: domain.access,
  };
}

/** Collects the unique group roles across `domains`, in alphabetical order. */
export function groupsOf(domains: readonly DomainDescriptor[]): string[] {
  return [...new Set(domains.flatMap((domain) => domain.groups))].sort();
}

/**
 * The orchestrator group for each set of domains (`[['chat', 'fin']]` gives `chat_fin_orc_grp`), whose members are the
 * write groups of the domains in the set, derived from their grants, so no member list is written by hand (ADR 0070).
 * Refuses a domain not in `domains`; `orchestratorBase` refuses a set of fewer than two.
 */
export function orchestrationsOf(domains: readonly DomainDescriptor[], domainSets: readonly (readonly string[])[]): Orchestration[] {
  const byName = new Map(domains.map((domain) => [domain.name, domain]));
  return domainSets.map((set) => {
    const members = set.flatMap((name) => {
      const domain = byName.get(name);
      if (domain === undefined) {throw new TypeError(`orchestration names unknown domain ${name}`);}
      return domain.writeGroups;
    });
    const base = orchestratorBase(set);
    return { base, group: groupName(base), members: [...new Set(members)].sort() };
  });
}

/**
 * Orders `domains` so every domain in `dependsOn` comes before the domain that depends on it (`iam` first).
 * Refuses duplicate domain names, unknown dependencies, and dependency cycles.
 */
export function orderDomains(domains: readonly DomainDescriptor[]): DomainDescriptor[] {
  const byName = new Map<string, DomainDescriptor>();
  for (const domain of domains) {
    if (byName.has(domain.name)) {throw new TypeError(`duplicate domain ${domain.name}`);}
    byName.set(domain.name, domain);
  }
  const state = new Map<string, 'visiting' | 'visited'>();
  const ordered: DomainDescriptor[] = [];
  const visit = (domain: DomainDescriptor): void => {
    const current = state.get(domain.name);
    if (current === 'visited') {return;}
    if (current === 'visiting') {throw new TypeError(`domain dependency cycle involving ${domain.name}`);}
    state.set(domain.name, 'visiting');
    for (const dependency of domain.dependsOn) {
      const target = byName.get(dependency);
      if (target === undefined) {throw new TypeError(`domain ${domain.name} depends on unknown domain ${dependency}`);}
      visit(target);
    }
    state.set(domain.name, 'visited');
    ordered.push(domain);
  };
  for (const domain of domains) {visit(domain);}
  return ordered;
}
