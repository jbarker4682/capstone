/**
 * The record name of a table, singular, for its history tables (data-model.md): `expenses` → `expense`,
 * `categories` → `category`. Table names are plural, so one that does not end in `s` is refused.
 */
export function recordName(table: string): string {
  if (table.endsWith('ies')) {return `${table.slice(0, -3)}y`;}
  if (table.endsWith('s') && table.length > 1) {return table.slice(0, -1);}
  throw new TypeError(`table name ${table} must be plural (end in s)`);
}
