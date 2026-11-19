import type { PgTable } from 'drizzle-orm/pg-core';

/** `{ select: [...] }` grants SELECT on the listed column keys only. No group gets DELETE, TRUNCATE, REFERENCES, or TRIGGER. */
export type Privilege = 'select' | 'insert' | 'update' | 'soft-delete' | { readonly select: readonly string[] };
export type Grants = Readonly<Record<string, readonly Privilege[]>>;

/**
 * Columns read from a table of another domain, by column key as `{ select: [...] }` grants name them. The domain that
 * owns the table publishes them; the domain that reads them grants them to its own groups (`domain()`'s `reads`, ADR 0073).
 */
export interface TableRead {
  readonly table: PgTable;
  readonly select: readonly string[];
}

export function hasSelect(privileges: readonly Privilege[]): boolean {
  return privileges.some((privilege) => privilege === 'select' || typeof privilege === 'object');
}

/** Granted reading and nothing else, like a domain's reader group; such roles read their own records' changes (contracts/roles.md). */
export function readsOnly(privileges: readonly Privilege[]): boolean {
  return hasSelect(privileges) && privileges.every((privilege) => privilege === 'select' || typeof privilege === 'object');
}

/** Roles whose privileges pass `test`, in the order the grants list them. */
export function rolesWhere(grants: Grants, test: (privileges: readonly Privilege[], role: string) => boolean): string[] {
  return Object.entries(grants)
    .filter(([role, privileges]) => test(privileges, role))
    .map(([role]) => role);
}
