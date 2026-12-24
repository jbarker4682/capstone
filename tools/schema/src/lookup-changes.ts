import type { LookupRow } from './load-schema.ts';

/** What changed in one lookup's declared rows since its last migration: the rows to add, to update, and to retire. */
export type LookupDiff = {
  readonly added: readonly LookupRow[];
  /** Each row with its new value, in an order whose updates never collide on the unique value column. */
  readonly updated: readonly LookupRow[];
  /** Each row as the last migration left it. */
  readonly removed: readonly LookupRow[];
};

export type LookupChanges = {
  readonly diff: LookupDiff;
  readonly hasChanges: boolean;
  /** The rows retired so far, this sync's removals included, which tables.json keeps (issue #120). */
  readonly nextRetired: readonly LookupRow[];
  readonly problems: readonly string[];
};

const byKey = (a: LookupRow, b: LookupRow) => a.key.localeCompare(b.key);

/**
 * Orders the updates so a row takes a value only after the row that held it has moved on (`a: X -> Y` after
 * `b: Y -> Z`), since the value column is unique. A cycle (two values swapped in one sync) has no such order.
 */
function orderUpdates(updated: readonly LookupRow[], oldValues: ReadonlyMap<string, string>): { ordered: LookupRow[]; cycle: string[] } {
  const holderOf = new Map(updated.map((row) => [oldValues.get(row.key), row]));
  const ordered: LookupRow[] = [];
  const done = new Set<string>();
  const path: string[] = [];
  let cycle: string[] = [];
  const visit = (row: LookupRow): void => {
    if (done.has(row.key) || cycle.length > 0) {return;}
    const at = path.indexOf(row.key);
    if (at !== -1) {
      cycle = path.slice(at).sort((a, b) => a.localeCompare(b));
      return;
    }
    path.push(row.key);
    const holder = holderOf.get(row.value);
    if (holder !== undefined) {visit(holder);}
    path.pop();
    done.add(row.key);
    ordered.push(row);
  };
  for (const row of [...updated].sort(byKey)) {visit(row);}
  return { ordered, cycle };
}

/**
 * Compares a lookup's declared rows with the rows its migrations applied, by key, whatever the order: a new key is
 * added, a key whose value changed is updated, and a key no longer declared is retired by a soft delete. A retired
 * row keeps its key and value (the primary key and the unique value column cover soft-deleted rows, and a soft delete
 * cannot be undone), so neither can be declared again.
 */
export function diffLookupRows(
  table: string,
  recorded: readonly LookupRow[],
  retired: readonly LookupRow[],
  current: readonly LookupRow[],
): LookupChanges {
  const before = new Map(recorded.map((row) => [row.key, row.value]));
  const now = new Set(current.map((row) => row.key));
  const added = current.filter((row) => !before.has(row.key)).sort(byKey);
  const changed = current.filter((row) => before.has(row.key) && before.get(row.key) !== row.value);
  const removed = recorded.filter((row) => !now.has(row.key)).sort(byKey);
  const nextRetired = [...retired, ...removed].sort(byKey);

  const problems: string[] = [];
  const retiredKeys = new Set(retired.map((row) => row.key));
  for (const row of added) {
    if (retiredKeys.has(row.key)) {problems.push(`${table}: key ${row.key} was retired by an earlier migration and cannot be declared again`);}
  }
  const retiredValues = new Map(nextRetired.map((row) => [row.value, row.key]));
  for (const row of [...added, ...changed].sort(byKey)) {
    const holder = retiredValues.get(row.value);
    if (holder !== undefined) {problems.push(`${table}: value ${row.value} belongs to retired key ${holder} and cannot be used again`);}
  }
  const { ordered, cycle } = orderUpdates(changed, before);
  if (cycle.length > 0) {
    problems.push(`${table}: keys ${cycle.join(', ')} trade values in one sync; change them in two syncs`);
  }

  const diff = { added, updated: ordered, removed };
  return { diff, hasChanges: added.length + ordered.length + removed.length > 0, nextRetired, problems };
}
