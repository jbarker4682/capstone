import type { TableDescription } from './describe.ts';

/** One table's change between the recorded tables and the schema as written now. */
export type Change =
  | { readonly kind: 'create-table'; readonly table: string }
  | { readonly kind: 'drop-table'; readonly table: string }
  | { readonly kind: 'add-columns' | 'drop-columns' | 'alter-columns'; readonly table: string; readonly columns: readonly string[] }
  | { readonly kind: 'alter-table'; readonly table: string };

function columnsOf(description: TableDescription): Map<string, string> {
  return new Map(description.columns.map((column) => [column.name, JSON.stringify(column.definition)]));
}

function tableChanges(before: TableDescription, after: TableDescription): Change[] {
  const old = columnsOf(before);
  const now = columnsOf(after);
  const added = [...now.keys()].filter((name) => !old.has(name)).sort();
  const dropped = [...old.keys()].filter((name) => !now.has(name)).sort();
  const altered = [...now.keys()].filter((name) => old.has(name) && old.get(name) !== now.get(name)).sort();
  const table = after.name;
  const changes: Change[] = [];
  if (added.length > 0) {changes.push({ kind: 'add-columns', table, columns: added });}
  if (altered.length > 0) {changes.push({ kind: 'alter-columns', table, columns: altered });}
  if (dropped.length > 0) {changes.push({ kind: 'drop-columns', table, columns: dropped });}
  if (JSON.stringify(before.other) !== JSON.stringify(after.other)) {changes.push({ kind: 'alter-table', table });}
  return changes;
}

/**
 * What changed, table by table, in a fixed order: tables created, then each existing table's column and other
 * changes (by table name), then tables dropped. Which file a table is defined in plays no part.
 */
export function compareTables(recorded: readonly TableDescription[], current: readonly TableDescription[]): Change[] {
  const before = new Map(recorded.map((table) => [table.name, table]));
  const after = new Map(current.map((table) => [table.name, table]));
  const names = (map: Map<string, TableDescription>) => [...map.keys()].sort();
  const created = names(after).filter((name) => !before.has(name));
  const dropped = names(before).filter((name) => !after.has(name));
  const altered = names(after).flatMap((name) => {
    const old = before.get(name);
    const now = after.get(name);
    return old === undefined || now === undefined ? [] : tableChanges(old, now);
  });
  return [
    ...created.map((table): Change => ({ kind: 'create-table', table })),
    ...altered,
    ...dropped.map((table): Change => ({ kind: 'drop-table', table })),
  ];
}
