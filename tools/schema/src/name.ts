import type { Change } from './compare.ts';

/** The name part of `migrate()`'s file rule, `<4-digit version>_<name>.sql` (platform-shared-postgres). */
export const NAME_RULE = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

/** Past this many characters a name lists only the tables it touches, then only how many. */
export const MAX_NAME_LENGTH = 80;

function split(qualified: string): { schema: string; table: string } {
  const dot = qualified.indexOf('.');
  return dot === -1 ? { schema: '', table: qualified } : { schema: qualified.slice(0, dot), table: qualified.slice(dot + 1) };
}

function joined(items: readonly string[]): string {
  return items.join('_and_');
}

function prefixed(schema: string, rest: string): string {
  return schema === '' ? rest : `${schema}_${rest}`;
}

/** `fin_categories_and_expenses_tables`: grouped by schema, singular for one table. */
function tables(qualified: readonly string[]): string {
  const bySchema = new Map<string, string[]>();
  for (const name of [...qualified].sort()) {
    const { schema, table } = split(name);
    bySchema.set(schema, [...(bySchema.get(schema) ?? []), table]);
  }
  const groups = [...bySchema].map(([schema, names]) => prefixed(schema, joined(names)));
  return `${joined(groups)}_${qualified.length === 1 ? 'table' : 'tables'}`;
}

function columns(names: readonly string[]): string {
  return `${joined(names)}_${names.length === 1 ? 'column' : 'columns'}`;
}

function oneTable(qualified: string): string {
  const { schema, table } = split(qualified);
  return `${prefixed(schema, table)}_table`;
}

function part(change: Change): string {
  switch (change.kind) {
    case 'add-columns':
      return `add_${columns(change.columns)}_to_${oneTable(change.table)}`;
    case 'alter-columns':
      return `alter_${columns(change.columns)}_in_${oneTable(change.table)}`;
    case 'drop-columns':
      return `drop_${columns(change.columns)}_from_${oneTable(change.table)}`;
    case 'alter-table':
      return `alter_${oneTable(change.table)}`;
    case 'create-table':
    case 'drop-table':
      return '';
  }
}

function fullName(changes: readonly Change[]): string {
  const created = changes.filter((change) => change.kind === 'create-table').map((change) => change.table);
  const dropped = changes.filter((change) => change.kind === 'drop-table').map((change) => change.table);
  const parts = [
    ...(created.length > 0 ? [`create_${tables(created)}`] : []),
    ...changes.map((change) => part(change)).filter((text) => text !== ''),
    ...(dropped.length > 0 ? [`drop_${tables(dropped)}`] : []),
  ];
  return joined(parts);
}

function counted(changes: readonly Change[]): string {
  const touched = [...new Set(changes.map((change) => change.table))];
  const schemas = new Set(touched.map((name) => split(name).schema));
  const [schema] = schemas;
  return schemas.size === 1 && schema !== undefined
    ? `update_${prefixed(schema, String(touched.length))}_tables`
    : `update_${touched.length}_tables`;
}

/**
 * The name of a migration that changes only helper objects, which drizzle-kit leaves to `generate --custom`: after the
 * tables whose objects changed (`update_fin_expenses_table_helpers`), else the schemas of the domain's own objects
 * (`update_fin_schema_helpers`) (issue #140).
 */
export function helperMigrationName(tableNames: readonly string[], schemas: readonly string[]): string {
  const unique = [...new Set(tableNames)];
  const candidates =
    unique.length > 0
      ? [`update_${tables(unique)}_helpers`, `${counted(unique.map((table): Change => ({ kind: 'alter-table', table })))}_helpers`]
      : [`update_${joined([...new Set(schemas)].sort())}_schema_helpers`];
  const name = candidates.find((candidate) => candidate.length <= MAX_NAME_LENGTH) ?? candidates[candidates.length - 1] ?? '';
  if (!NAME_RULE.test(name)) {throw new RangeError(`${name} is not lowercase words joined by underscores`);}
  return name;
}

/**
 * The name of a migration that changes only lookups' rows, which drizzle-kit leaves to `generate --custom`: after the
 * lookups (`update_fin_categories_table_lookup`), else how many (`update_fin_3_tables_lookup`) (issue #120).
 */
export function lookupMigrationName(tableNames: readonly string[]): string {
  const unique = [...new Set(tableNames)];
  if (unique.length === 0) {throw new RangeError('no lookups to name');}
  const candidates = [`update_${tables(unique)}_lookup`, `${counted(unique.map((table): Change => ({ kind: 'alter-table', table })))}_lookup`];
  const name = candidates.find((candidate) => candidate.length <= MAX_NAME_LENGTH) ?? candidates[candidates.length - 1] ?? '';
  if (!NAME_RULE.test(name)) {throw new RangeError(`${name} is not lowercase words joined by underscores`);}
  return name;
}

/**
 * The migration name for a set of changes, e.g. `add_note_column_to_fin_expenses_table`. Names describe what the
 * schema shows changed; sync refuses a drop and an add in one change before naming it, since that may be a rename.
 */
export function migrationName(changes: readonly Change[]): string {
  if (changes.length === 0) {throw new RangeError('no changes to name');}
  const full = fullName(changes);
  const updated = `update_${tables([...new Set(changes.map((change) => change.table))])}`;
  const name = [full, updated].find((candidate) => candidate.length <= MAX_NAME_LENGTH) ?? counted(changes);
  if (!NAME_RULE.test(name)) {
    throw new RangeError(`${name} is not lowercase words joined by underscores; rename the table or column`);
  }
  return name;
}
