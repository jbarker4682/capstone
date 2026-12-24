import { keyId, removalSql, tableOf, type HelperKey, type HelperObject } from './helper-objects.ts';
import { sha256, type RecordedHelper } from './record.ts';

/** Whose objects these are: a table, by qualified name, or the domain (`undefined`). */
export type Owner = string | undefined;

export type OwnedObject = HelperObject & { readonly owner: Owner };
export type OwnedKey = { readonly key: HelperKey; readonly owner: Owner };

/** What sync writes for the helper objects: the new ones, the changed ones, and the removed ones by recorded key. */
export type HelperChanges = {
  readonly added: readonly OwnedObject[];
  readonly changed: readonly OwnedObject[];
  readonly removed: readonly OwnedKey[];
};

/** What drizzle-kit drops in the same migration; PostgreSQL drops their triggers and grants with them. */
export type Dropped = {
  readonly tables: ReadonlySet<string>;
  readonly columns: ReadonlyMap<string, ReadonlySet<string>>;
};

/** The keys more than one object has: a generator bug, so sync refuses before writing anything. */
export function duplicateKeys(objects: readonly HelperObject[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { key } of objects) {
    const id = keyId(key);
    if (seen.has(id)) {repeated.add(id);}
    seen.add(id);
  }
  return [...repeated].sort();
}

export function diffHelpers(
  recorded: readonly { readonly owner: Owner; readonly helpers: readonly RecordedHelper[] }[],
  current: readonly OwnedObject[],
): HelperChanges {
  const before = new Map(recorded.flatMap(({ owner, helpers }) => helpers.map((helper) => [keyId(helper.key), { ...helper, owner }] as const)));
  const now = new Set(current.map(({ key }) => keyId(key)));
  const added = current.filter(({ key }) => !before.has(keyId(key)));
  const changed = current.filter(({ key, sql }) => {
    const old = before.get(keyId(key));
    return old !== undefined && old.sha256 !== sha256(sql);
  });
  const removed = [...before.entries()].filter(([id]) => !now.has(id)).map(([, { key, owner }]) => ({ key, owner }));
  return { added, changed, removed };
}

export function hasChanges(changes: HelperChanges): boolean {
  return changes.added.length + changes.changed.length + changes.removed.length > 0;
}

const isGrant = (key: HelperKey) => key.kind === 'table-grant' || key.kind === 'column-grant' || key.kind === 'schema-usage';
const isCreated = (key: HelperKey, kind: HelperKey['kind']) => key.kind === kind;

/** Whether drizzle-kit's own statements in this migration already removed the object with its table or column. */
function goneWithKit(key: HelperKey, dropped: Dropped): boolean {
  const table = tableOf(key);
  if (table === undefined) {return false;}
  if (dropped.tables.has(table)) {return true;}
  return key.kind === 'column-grant' && (dropped.columns.get(table)?.has(key.column) ?? false);
}

/**
 * The helper statements of one migration, in an order PostgreSQL accepts (issue #140, experiments.md 4):
 * functions are created or replaced before the triggers that call them, removed triggers are dropped before the
 * functions they called, revokes come before grants, and FORCE with the grants. A revoked table-wide privilege also
 * takes the role's column grants of that privilege (experiments.md 5), so those that remain are granted again. A
 * domain only revokes usage on its own schemas: the shared sys schema's usage is never revoked.
 */
export function helperStatements(
  changes: HelperChanges,
  current: readonly HelperObject[],
  dropped: Dropped,
  ownSchemas: ReadonlySet<string>,
): string[] {
  const written = [...changes.added, ...changes.changed];
  const removed = changes.removed.map(({ key }) => key).filter((key) => !goneWithKit(key, dropped));
  const writtenIds = new Set(written.map(({ key }) => keyId(key)));
  const regranted = removed.flatMap((key) =>
    key.kind !== 'table-grant'
      ? []
      : current.filter(
          (object) =>
            object.key.kind === 'column-grant' &&
            object.key.schema === key.schema &&
            object.key.table === key.table &&
            object.key.role === key.role &&
            object.key.privilege === key.privilege &&
            !writtenIds.has(keyId(object.key)),
        ),
  );
  const revoked = removed.filter(
    (key) => (isGrant(key) || key.kind === 'force-rls') && (key.kind !== 'schema-usage' || ownSchemas.has(key.schema)),
  );
  return [
    ...written.filter(({ key }) => isCreated(key, 'function')).map(({ sql }) => sql),
    ...written.filter(({ key }) => isCreated(key, 'trigger')).map(({ sql }) => sql),
    ...removed.filter((key) => key.kind === 'trigger').map(removalSql),
    ...removed.filter((key) => key.kind === 'function').map(removalSql),
    ...revoked.map(removalSql),
    ...regranted.map(({ sql }) => sql),
    ...written.filter(({ key }) => isGrant(key) || key.kind === 'force-rls').map(({ sql }) => sql),
  ];
}
