import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { column, date, domain, integer, numeric, recordInfo, table, text, uuid } from '../index.ts';

const fxt = domain('fxt');
const users = table(fxt, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });

function config(softDelete: boolean) {
  const columns = { id: text('id').primaryKey(), note: column(text('note').notNull(), { rules: { maxLength: 20 } }) };
  const defined = softDelete
    ? table(fxt, 'items', { kind: 'system', softDelete: true, grants: {}, columns })
    : table(fxt, 'items', { kind: 'system', grants: {}, columns });
  return getTableConfig(defined);
}

/** Each foreign key as `column → table`. */
function references(defined: PgTable): string[] {
  return getTableConfig(defined).foreignKeys.map((key) => {
    const reference = key.reference();
    return `${reference.columns.map((item) => item.name).join()} → ${getTableConfig(reference.foreignTable).name}`;
  });
}

describe('domain', () => {
  it.each([['fx'], ['finance'], ['Fin'], ['f1n']])('refuses the name %j', (name) => {
    expect(() => domain(name)).toThrow(TypeError);
  });

  it('refuses a bad dependency name and creates the schema', () => {
    expect(() => domain('fin', { dependsOn: ['IAM'] })).toThrow(TypeError);
    expect(domain('fin', { dependsOn: ['iam'] }).schema.schemaName).toBe('fin');
  });
});

describe('table', () => {
  it('adds the identity columns, required and filled by default, and indexes created_at and the text dimension', () => {
    const { columns, indexes, schema } = config(false);
    expect(schema).toBe('fxt');
    const identity = columns.filter((item) => item.name.startsWith('created_'));
    expect(identity.map((item) => item.name)).toEqual([
      'created_at',
      'created_by_user_id',
      'created_by_app_id',
      'created_by_app_version',
      'created_by_db_role',
    ]);
    expect(identity.every((item) => item.notNull && item.hasDefault)).toBe(true);
    // note is a text dimension, so the matcher indexes it (issue #140)
    expect(indexes.map((item) => item.config.name)).toEqual(['items_created_at_idx', 'items_note_trgm']);
    expect(columns.some((item) => item.name.startsWith('deleted_'))).toBe(false);
  });

  it('adds the update columns to every table, nullable, with their all-or-none check', () => {
    const { columns, checks } = config(false);
    const updated = columns.filter((item) => item.name.startsWith('updated_'));
    expect(updated.map((item) => item.name)).toEqual([
      'updated_at',
      'updated_by_user_id',
      'updated_by_app_id',
      'updated_by_app_version',
      'updated_by_db_role',
    ]);
    expect(updated.some((item) => item.notNull)).toBe(false);
    expect(checks.map((item) => item.name).sort()).toEqual(['items_note_check', 'items_updated_all_or_none']);
  });

  it('adds the deleted columns, nullable, with their all-or-none check, only with softDelete', () => {
    const { columns, checks } = config(true);
    const deleted = columns.filter((item) => item.name.startsWith('deleted_'));
    expect(deleted.map((item) => item.name)).toEqual([
      'deleted_at',
      'deleted_by_user_id',
      'deleted_by_app_id',
      'deleted_by_app_version',
      'deleted_by_db_role',
    ]);
    expect(deleted.some((item) => item.notNull)).toBe(false);
    expect(checks.map((item) => item.name).sort()).toEqual(['items_deleted_all_or_none', 'items_note_check', 'items_updated_all_or_none']);
  });

  it("points every user column at the domain's users table", () => {
    const items = table(fxt, 'items', { kind: 'system', softDelete: true, grants: {}, columns: { id: text('id').primaryKey() } });
    expect(references(items).sort()).toEqual([
      'created_by_user_id → users',
      'deleted_by_user_id → users',
      'updated_by_user_id → users',
    ]);
  });

  it('finds the users table in a domain this one depends on', () => {
    const fxu = domain('fxu', { dependsOn: ['fxt'] });
    const notes = table(fxu, 'notes', { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
    expect(references(notes).sort()).toEqual(['created_by_user_id → users', 'updated_by_user_id → users']);
  });

  it('refuses a user column in a domain with no users table, and a second users table', () => {
    const fxn = domain('fxn');
    const orphans = table(fxn, 'orphans', { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
    expect(() => references(orphans)).toThrow(TypeError);
    expect(() => table(fxt, 'people', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } })).toThrow(TypeError);
  });

  it('refuses a column the helpers add, a bad role, and soft-delete without softDelete', () => {
    const columns = { id: text('id').primaryKey() };
    expect(() => table(fxt, 'items', { kind: 'system', grants: {}, columns: { createdAt: text('x') } })).toThrow(TypeError);
    expect(() => table(fxt, 'items', { kind: 'system', grants: {}, columns: { updatedAt: text('x') } })).toThrow(TypeError);
    expect(() => table(fxt, 'items', { kind: 'system', grants: { 'Fx-Reader': ['select'] }, columns })).toThrow(TypeError);
    expect(() => table(fxt, 'items', { kind: 'system', grants: { fxt_writer: ['soft-delete'] }, columns })).toThrow(TypeError);
    expect(() => table(fxt, 'Items', { kind: 'system', grants: {}, columns })).toThrow(TypeError);
  });

  it('takes value bounds on number columns only', () => {
    const bound = { value: '0', exclusive: false };
    const id = text('id').primaryKey();
    const note = column(text('note'), { rules: { minValue: bound } });
    expect(() => table(fxt, 'items', { kind: 'system', grants: {}, columns: { id, note } })).toThrow(/number columns/);
    const total = column(numeric('total', { precision: 6, scale: 2 }), { rules: { minValue: bound, maxValue: bound } });
    const count = column(integer('count'), { rules: { maxValue: bound } });
    expect(() => table(fxt, 'items', { kind: 'system', grants: {}, columns: { id: text('id').primaryKey(), total, count } })).not.toThrow();
  });

  it('gives a user-data table its row owner, indexed and referencing the users table', () => {
    const entries = table(fxt, 'entries', {
      kind: 'user-data',
      owner: () => users.id,
      grants: {},
      columns: { id: text('id').primaryKey() },
    });
    const { columns, indexes } = getTableConfig(entries);
    const owner = columns.find((item) => item.name === 'owner_user_id');
    expect(owner).toMatchObject({ notNull: true, hasDefault: true });
    expect(indexes.map((item) => item.config.name)).toContain('entries_owner_user_id_idx');
    expect(references(entries)).toContain('owner_user_id → users');
    expect(getTableConfig(users).columns.some((item) => item.name === 'owner_user_id')).toBe(false);
  });

  it('adds the listed indexes, named after their columns, a helper-added row owner included', () => {
    const entries = table(fxt, 'entries', {
      kind: 'user-data',
      owner: () => users.id,
      grants: {},
      indexes: [['ownerUserId', 'spentOn']],
      columns: { id: text('id').primaryKey(), spentOn: date('spent_on').notNull() },
    });
    const items = table(fxt, 'items', {
      kind: 'system',
      grants: {},
      indexes: [['note', 'createdAt']],
      columns: { id: text('id').primaryKey(), note: text('note') },
    });
    const columnsOf = (defined: typeof entries | typeof items, name: string) =>
      getTableConfig(defined)
        .indexes.find((item) => item.config.name === name)
        ?.config.columns.map((item) => ('name' in item ? item.name : undefined));
    expect(columnsOf(entries, 'entries_owner_user_id_spent_on_idx')).toEqual(['owner_user_id', 'spent_on']);
    expect(columnsOf(items, 'items_note_created_at_idx')).toEqual(['note', 'created_at']);
  });

  it('refuses an index on a key that is not a column of the table', () => {
    const items = table(fxt, 'items', {
      kind: 'system',
      grants: {},
      // @ts-expect-error index keys are the table's column keys
      indexes: [['missing']],
      columns: { id: text('id').primaryKey() },
    });
    expect(() => getTableConfig(items)).toThrow(TypeError);
  });

  it('refuses a table name that is not plural or a primary key of more than one column', () => {
    expect(() => table(fxt, 'history', { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } })).toThrow(TypeError);
    expect(() => table(fxt, 'notes', { kind: 'system', grants: {}, columns: { note: text('note') } })).toThrow(TypeError);
  });

  it('requires a row owner on a user-data table', () => {
    // Never called: the assertion is that this does not compile (typecheck-unit)
    const withoutOwner = () =>
      // @ts-expect-error a user-data table names the users table its rows belong to
      table(fxt, 'entries', { kind: 'user-data', grants: {}, columns: { id: text('id').primaryKey() } });
    expect(typeof withoutOwner).toBe('function');
  });

  it('requires a kind', () => {
    // Never called: the assertion is that this does not compile (typecheck-unit)
    const withoutKind = () =>
      // @ts-expect-error kind is required, so every table states whether it holds user data
      table(fxt, 'items', { grants: {}, columns: { id: text('id').primaryKey() } });
    expect(typeof withoutKind).toBe('function');
  });
});

describe('recordInfo', () => {
  it('gives the primary-key column and whether rows are soft-deleted', () => {
    const items = table(fxt, 'items', { kind: 'system', softDelete: true, grants: {}, columns: { id: text('id').primaryKey() } });
    expect(recordInfo(items)).toEqual({ primaryKey: items.id, softDelete: true });
  });
});
