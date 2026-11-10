/** `{ select: [...] }` grants SELECT on the listed column keys only. No group gets DELETE, TRUNCATE, REFERENCES, or TRIGGER. */
export type Privilege = 'select' | 'insert' | 'update' | 'soft-delete' | { readonly select: readonly string[] };
export type Grants = Readonly<Record<string, readonly Privilege[]>>;

/** The iam group that reads every user's rows and every history table (contracts/roles.md). */
export const AUDIT_READER = 'audit_reader';

/** The group every tenant's migrator login belongs to; it owns every table and runs the history triggers. */
export const DB_MIGRATOR = 'db_migrator';

export function hasSelect(privileges: readonly Privilege[]): boolean {
  return privileges.some((privilege) => privilege === 'select' || typeof privilege === 'object');
}

/** Granted reading and nothing else, like `fin_reader`; such roles read their own records' changes (contracts/roles.md). */
export function readsOnly(privileges: readonly Privilege[]): boolean {
  return hasSelect(privileges) && privileges.every((privilege) => privilege === 'select' || typeof privilege === 'object');
}

/** Roles whose privileges pass `test`, in the order the grants list them. */
export function rolesWhere(grants: Grants, test: (privileges: readonly Privilege[], role: string) => boolean): string[] {
  return Object.entries(grants)
    .filter(([role, privileges]) => test(privileges, role))
    .map(([role]) => role);
}
