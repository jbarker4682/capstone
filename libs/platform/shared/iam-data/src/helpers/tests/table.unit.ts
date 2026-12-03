import { getTableConfig, type PgColumnBuilderBase, type PgTable } from 'drizzle-orm/pg-core';
import type { ActionRule } from 'runtime-agnostic-shared-data-contracts';
import {
  builderOf,
  buildersOf,
  columnOf,
  columnSpec,
  columnSpecs,
  generatedDomain,
  generatedNames,
  SEEDS,
  type ColumnSpec,
} from '../../../tests/functional/support/generated-domain.ts';
import { column, date, domain, recordInfo, table, text, uuid, type ActionDeclaration, type ColumnRules, type Grants } from '../index.ts';
import { actionEntry } from '../records.ts';

// The helper-added columns are the helpers' published contract (data-model.md), so their names are stated here
const IDENTITY = ['created_at', 'created_by_user_id', 'created_by_app_id', 'created_by_app_version', 'created_by_db_role'];
const UPDATED = ['updated_at', 'updated_by_user_id', 'updated_by_app_id', 'updated_by_app_version', 'updated_by_db_role'];
const DELETED = ['deleted_at', 'deleted_by_user_id', 'deleted_by_app_id', 'deleted_by_app_version', 'deleted_by_db_role'];

// Each of these rules is a clause of the column's CHECK; trim only changes how a length is counted
const CLAUSE_RULES: readonly (keyof ColumnRules)[] = ['minLength', 'maxLength', 'minValue', 'maxValue', 'pattern', 'oneOf'];
const checked = (spec: ColumnSpec) => CLAUSE_RULES.some((rule) => spec.rules[rule] !== undefined);

/** Each foreign key as `column → table`. */
function references(defined: PgTable): string[] {
  return getTableConfig(defined).foreignKeys.map((key) => {
    const reference = key.reference();
    return `${reference.columns.map((item) => item.name).join()} → ${getTableConfig(reference.foreignTable).name}`;
  });
}

const idColumn = () => ({ id: uuid('id').primaryKey() });

describe.each(SEEDS)('domain, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;

  it('takes a name of three or four lower-case letters, and refuses one too short, too long, capitalized, or with a digit', () => {
    expect(domain(random.word(3, 4)).schema.schemaName).toMatch(/^[a-z]{3,4}$/);
    for (const name of [random.word(1, 2), random.word(5, 9), random.word(3, 4).toUpperCase(), `${random.word(2, 3)}${random.int(0, 9)}`]) {
      expect(() => domain(name)).toThrow(TypeError);
    }
  });

  it('refuses a dependency name that breaks the same rule, and creates the schema', () => {
    const name = random.word(3, 4);
    expect(() => domain(name, { dependsOn: [random.word(3, 4).toUpperCase()] })).toThrow(TypeError);
    expect(domain(name, { dependsOn: [random.word(3, 4)] }).schema.schemaName).toBe(name);
  });
});

describe.each(SEEDS)('table, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const owner = generatedDomain(names);
  const usersName = getTableConfig(owner.users).name;

  function defined(softDelete: boolean) {
    // Text without a value list or a searchable mark, so no column is one the matcher indexes
    const specs = columnSpecs(names, 2, { listed: false });
    const columns: Record<string, PgColumnBuilderBase> = { ...idColumn(), ...buildersOf(specs) };
    const name = names.table();
    const built = softDelete
      ? table(owner.domain, name, { kind: 'system', softDelete: true, grants: {}, columns })
      : table(owner.domain, name, { kind: 'system', grants: {}, columns });
    return { specs, name, built, config: getTableConfig(built) };
  }

  it('adds the identity columns, required and filled by default, and indexes created_at, not an unmarked text column', () => {
    const { name, config } = defined(false);
    expect(config.schema).toBe(owner.domain.name);
    const identity = config.columns.filter((item) => item.name.startsWith('created_'));
    expect(identity.map((item) => item.name)).toEqual(IDENTITY);
    expect(identity.every((item) => item.notNull && item.hasDefault)).toBe(true);
    expect(config.indexes.map((item) => item.config.name)).toEqual([`${name}_created_at_idx`]);
    expect(config.columns.some((item) => item.name.startsWith('deleted_'))).toBe(false);
  });

  it("adds the matcher's index on a searchable text dimension only (issue #140, ADR 0099)", () => {
    const [searchable, plain] = [names.column(), names.column()];
    const name = names.table();
    const columns = { ...idColumn(), [searchable.key]: column(text(searchable.name), { searchable: true }), [plain.key]: text(plain.name) };
    const built = table(owner.domain, name, { kind: 'system', grants: {}, columns });
    expect(getTableConfig(built).indexes.map((item) => item.config.name)).toEqual([`${name}_created_at_idx`, `${name}_${searchable.name}_trgm`]);
  });

  it('adds the update columns, nullable, with their all-or-none check, and one check per ruled column', () => {
    const { specs, name, config } = defined(false);
    const updated = config.columns.filter((item) => item.name.startsWith('updated_'));
    expect(updated.map((item) => item.name)).toEqual(UPDATED);
    expect(updated.some((item) => item.notNull)).toBe(false);
    const ruled = specs.filter(checked).map((spec) => `${name}_${spec.name}_check`);
    expect(config.checks.map((item) => item.name).sort()).toEqual([...ruled, `${name}_updated_all_or_none`].sort());
  });

  it('adds the deleted columns, nullable, with their all-or-none check, only with softDelete', () => {
    const { specs, name, config } = defined(true);
    const deleted = config.columns.filter((item) => item.name.startsWith('deleted_'));
    expect(deleted.map((item) => item.name)).toEqual(DELETED);
    expect(deleted.some((item) => item.notNull)).toBe(false);
    const ruled = specs.filter(checked).map((spec) => `${name}_${spec.name}_check`);
    expect(config.checks.map((item) => item.name).sort()).toEqual([...ruled, `${name}_deleted_all_or_none`, `${name}_updated_all_or_none`].sort());
  });

  it("points every user column at the domain's users table", () => {
    expect(references(defined(true).built).sort()).toEqual(['created_by_user_id', 'deleted_by_user_id', 'updated_by_user_id'].map((item) => `${item} → ${usersName}`));
  });

  it('finds the users table in a domain this one depends on', () => {
    const dependent = domain(names.domain(), { dependsOn: [owner.domain.name] });
    const built = table(dependent, names.table(), { kind: 'system', grants: {}, columns: idColumn() });
    expect(references(built).sort()).toEqual([`created_by_user_id → ${usersName}`, `updated_by_user_id → ${usersName}`]);
  });

  it('refuses a user column in a domain with no users table, and a second users table', () => {
    const orphans = table(domain(names.domain()), names.table(), { kind: 'system', grants: {}, columns: idColumn() });
    expect(() => references(orphans)).toThrow(TypeError);
    expect(() => table(owner.domain, names.table(), { kind: 'system', users: true, grants: {}, columns: idColumn() })).toThrow(TypeError);
  });

  it('refuses a column the helpers add, a role name off the rule, soft-delete without softDelete, and a capitalized table name', () => {
    const extra = names.column();
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: {}, columns: { ...idColumn(), createdAt: text(extra.name) } })).toThrow(TypeError);
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: {}, columns: { ...idColumn(), updatedAt: text(extra.name) } })).toThrow(TypeError);
    const offRule = `${random.word(3, 5).toUpperCase()}-${random.word(3, 5)}`;
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: { [offRule]: ['select'] }, columns: idColumn() })).toThrow(TypeError);
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: { [owner.writer]: ['soft-delete'] }, columns: idColumn() })).toThrow(TypeError);
    expect(() => table(owner.domain, names.table().toUpperCase(), { kind: 'system', grants: {}, columns: idColumn() })).toThrow(TypeError);
  });

  it('takes value bounds on number columns only', () => {
    const bound = { value: String(random.int(0, 50)), exclusive: random.bool() };
    const unbounded: readonly ColumnSpec['type'][] = ['text', 'date', 'timestamp'];
    for (const type of unbounded) {
      const spec = columnSpec(names, { type, ruled: false });
      const columns: Record<string, PgColumnBuilderBase> = { ...idColumn(), [spec.key]: builderOf({ ...spec, rules: { minValue: bound } }) };
      expect(() => table(owner.domain, names.table(), { kind: 'system', grants: {}, columns })).toThrow(/number columns/);
    }
    const numbers = [columnSpec(names, { type: 'decimal', ruled: true }), columnSpec(names, { type: 'integer', ruled: true })];
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: {}, columns: { ...idColumn(), ...buildersOf(numbers) } })).not.toThrow();
  });

  it('gives a user-data table its row owner, indexed and referencing the users table', () => {
    const name = names.table();
    const built = table(owner.domain, name, { kind: 'user-data', owner: () => owner.users.id, grants: {}, columns: idColumn() });
    const config = getTableConfig(built);
    expect(config.columns.find((item) => item.name === 'owner_user_id')).toMatchObject({ notNull: true, hasDefault: true });
    expect(config.indexes.map((item) => item.config.name)).toContain(`${name}_owner_user_id_idx`);
    expect(references(built)).toContain(`owner_user_id → ${usersName}`);
    expect(getTableConfig(owner.users).columns.some((item) => item.name === 'owner_user_id')).toBe(false);
  });

  it('adds the listed indexes, named after their columns, a helper-added row owner included', () => {
    const [first, second] = [columnSpec(names, { ruled: false }), columnSpec(names, { ruled: false })];
    const ownedColumns: Record<string, PgColumnBuilderBase> = { ...idColumn(), ...buildersOf([first]) };
    const sharedColumns: Record<string, PgColumnBuilderBase> = { ...idColumn(), ...buildersOf([second]) };
    const owned = names.table();
    const shared = names.table();
    const ownedTable = table(owner.domain, owned, { kind: 'user-data', owner: () => owner.users.id, grants: {}, indexes: [['ownerUserId', first.key]], columns: ownedColumns });
    const sharedTable = table(owner.domain, shared, { kind: 'system', grants: {}, indexes: [[second.key, 'createdAt']], columns: sharedColumns });
    const columnsOf = (built: PgTable, name: string) =>
      getTableConfig(built)
        .indexes.find((item) => item.config.name === name)
        ?.config.columns.map((item) => ('name' in item ? item.name : undefined));
    expect(columnsOf(ownedTable, `${owned}_owner_user_id_${first.name}_idx`)).toEqual(['owner_user_id', first.name]);
    expect(columnsOf(sharedTable, `${shared}_${second.name}_created_at_idx`)).toEqual([second.name, 'created_at']);
  });

  it('refuses an index on a key that is not a column of the table', () => {
    const built = table(owner.domain, names.table(), {
      kind: 'system',
      grants: {},
      // @ts-expect-error index keys are the table's column keys
      indexes: [[names.word()]],
      columns: idColumn(),
    });
    expect(() => getTableConfig(built)).toThrow(TypeError);
  });

  it('refuses a table name that is not plural, and a table without a single primary-key column', () => {
    expect(() => table(owner.domain, `${names.word()}x`, { kind: 'system', grants: {}, columns: idColumn() })).toThrow(TypeError);
    const spec = columnSpec(names, { ruled: false });
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: {}, columns: buildersOf([spec]) })).toThrow(TypeError);
  });

  it('requires a row owner on a user-data table, and a kind on every table', () => {
    // Never called: the assertion is that these do not compile (typecheck-unit)
    const withoutOwner = () =>
      // @ts-expect-error a user-data table names the users table its rows belong to
      table(owner.domain, names.table(), { kind: 'user-data', grants: {}, columns: idColumn() });
    const withoutKind = () =>
      // @ts-expect-error kind is required, so every table states whether it holds user data
      table(owner.domain, names.table(), { grants: {}, columns: idColumn() });
    expect([typeof withoutOwner, typeof withoutKind]).toEqual(['function', 'function']);
  });

  it('gives recordInfo the primary-key column and whether rows are soft-deleted', () => {
    const built = defined(true).built;
    expect(recordInfo(built)).toEqual({ primaryKey: columnOf(built, 'id'), softDelete: true });
  });
});

describe.each(SEEDS)('actions, seed %i', (seed) => {
  const names = generatedNames(seed);
  const owner = generatedDomain(names);

  it('registers each action with its table, its kind, and the one group granted insert', () => {
    const grants: Grants = { [owner.reader]: ['select'], [owner.writer]: ['select', 'insert'] };
    const declared: readonly ActionDeclaration[] = [
      { name: names.action(), kind: 'create' },
      { name: names.action(), kind: 'system-create' },
    ];
    const built = table(owner.domain, names.table(), { kind: 'system', grants, columns: idColumn(), actions: declared });
    const [inserting] = Object.entries(grants).flatMap(([role, privileges]) => (privileges.includes('insert') ? [role] : []));
    for (const action of declared) {
      const entry = actionEntry(action.name);
      expect(entry?.table).toBe(built);
      expect({ name: entry?.name, kind: entry?.kind, group: entry?.group }).toEqual({ ...action, group: inserting });
    }
    expect(actionEntry(names.action())).toBeUndefined();
  });

  it('refuses an action on a table where no group, or more than one, is granted insert', () => {
    const actions: readonly ActionDeclaration[] = [{ name: names.action(), kind: 'create' }];
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: { [owner.writer]: ['select'] }, columns: idColumn(), actions })).toThrow(
      /exactly one group granted insert, found 0/,
    );
    const both: Grants = { [owner.reader]: ['insert'], [owner.writer]: ['insert'] };
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants: both, columns: idColumn(), actions })).toThrow(/exactly one group granted insert, found 2/);
  });

  it('refuses an action name another table already declared', () => {
    const grants: Grants = { [owner.writer]: ['insert'] };
    const name = names.action();
    table(owner.domain, names.table(), { kind: 'system', grants, columns: idColumn(), actions: [{ name, kind: 'create' }] });
    expect(() => table(owner.domain, names.table(), { kind: 'system', grants, columns: idColumn(), actions: [{ name, kind: 'system-create' }] })).toThrow(
      new RegExp(`action ${name} is declared twice`),
    );
  });

  describe('rules', () => {
    const grants: Grants = { [owner.writer]: ['select', 'insert'] };
    const day = columnSpec(names, { type: 'date', notNull: true, ruled: false });
    const others = columnSpecs(names, 0, { ruled: false }).filter((spec) => spec.type !== 'date');
    const columns = (): Record<string, PgColumnBuilderBase> => ({ ...idColumn(), [day.key]: date(day.name).notNull(), ...buildersOf(others) });
    const maxDate = (field: string): ActionRule[] => [{ field, kind: 'maxDate', bound: 'today' }];

    it("keeps a create action's rules on its entry, and none for an action that declares none", () => {
      const [ruled, plain] = [names.action(), names.action()];
      const rules = maxDate(day.key);
      table(owner.domain, names.table(), {
        kind: 'system',
        grants,
        columns: columns(),
        actions: [
          { name: ruled, kind: 'create', rules },
          { name: plain, kind: 'system-create' },
        ],
      });
      expect(actionEntry(ruled)?.rules).toEqual(rules);
      expect(actionEntry(plain)?.rules).toEqual([]);
    });

    it('refuses a rule on a system-create action', () => {
      const actions: readonly ActionDeclaration[] = [{ name: names.action(), kind: 'system-create', rules: maxDate(day.key) }];
      expect(() => table(owner.domain, names.table(), { kind: 'system', grants, columns: columns(), actions })).toThrow(/system-create action, which takes no rules/);
    });

    it('refuses a rule naming a column of any other type, the primary key, or no column', () => {
      for (const field of [...others.map((spec) => spec.key), 'id', names.column().key]) {
        const actions: readonly ActionDeclaration[] = [{ name: names.action(), kind: 'create', rules: maxDate(field) }];
        expect(() => table(owner.domain, names.table(), { kind: 'system', grants, columns: columns(), actions })).toThrow(
          new RegExp(`names ${field}, which is not a writable date column`),
        );
      }
    });
  });
});
