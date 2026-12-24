import { getTableName } from 'drizzle-orm';
import type { PgColumnBuilderBase, PgTable } from 'drizzle-orm/pg-core';
import { actionMetadata, columnMetadata, datePart, type ColumnMetadata } from 'runtime-agnostic-shared-data-contracts';
import {
  buildersOf,
  columnOf,
  columnSpec,
  columnSpecs,
  generatedNames,
  groupOf,
  SEEDS,
  type ColumnSpec,
} from '../../../tests/functional/support/generated-domain.ts';
import { auditDefaultMessages, auditMessageKeys } from '../audit-messages.ts';
import { changesOf, column, datasetMetadata, date, domain, integer, lookup, table, text, uuid, type ActionDeclaration, type PgColumn } from '../index.ts';
import { columnRoles, writableColumns } from '../roles.ts';
import { numericPattern } from '../rules.ts';

/** The constraints a column's metadata carries, from its spec: the declared rules, and a decimal's digits as its pattern. */
function constraintsOf(spec: ColumnSpec) {
  const { rules, digits } = spec;
  return {
    required: spec.notNull,
    minLength: rules.minLength ?? null,
    maxLength: rules.maxLength ?? null,
    trim: rules.trim ?? false,
    minValue: rules.minValue ?? null,
    maxValue: rules.maxValue ?? null,
    pattern: digits === undefined ? (rules.pattern ?? null) : numericPattern(digits.precision, digits.scale, rules),
  };
}

describe.each(SEEDS)('a generated domain, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const owner = domain(names.domain());

  // users and profiles name each other, so the users table's value column is declared, not inferred
  const profileKey = names.column();
  const display = names.column();
  const users = table(owner, names.table(), {
    kind: 'system',
    users: true,
    value: (): PgColumn => columnOf(profiles, display.key),
    grants: {},
    columns: { id: uuid('id').primaryKey() },
  });
  const profileColumns: Record<string, PgColumnBuilderBase> = {
    [profileKey.key]: uuid(profileKey.name)
      .primaryKey()
      .references(() => users.id),
    [display.key]: column(text(display.name).notNull(), { meta: { pii: 'possible' } }),
  };
  const profiles = table(owner, names.table(), { kind: 'system', grants: {}, columns: profileColumns });

  // A lookup: its value column, searchable, is what a reference to it shows and matches
  const label = names.column();
  const labelMax = random.int(10, 30);
  const rows = Array.from({ length: random.int(1, 4) }, (_, index) => ({ key: `${names.word()}${index}`, value: `${names.word()}${index}` }));
  const lookupColumns: Record<string, PgColumnBuilderBase> = {
    id: text('id').primaryKey(),
    [label.key]: column(text(label.name).notNull(), { rules: { maxLength: labelMax }, searchable: true }),
  };
  const lookupTable = lookup(owner, names.table(), { columns: lookupColumns, value: label.key, values: rows, grants: {} });

  // A user-data table with every type, a reference to the lookup, a number marked a dimension, and a key-only reference
  const plainText = columnSpec(names, { type: 'text', listed: false });
  const searchableText = columnSpec(names, { type: 'text', listed: false, searchable: true });
  const specs = [plainText, searchableText, ...columnSpecs(names)];
  const [reference, code, keyOnly] = [names.column(), names.column(), names.column()];
  const ownedColumns: Record<string, PgColumnBuilderBase> = {
    id: text('id').primaryKey(),
    ...buildersOf(specs),
    [reference.key]: text(reference.name)
      .notNull()
      .references(() => columnOf(lookupTable, 'id')),
    [code.key]: column(integer(code.name), { meta: { role: 'dimension' } }),
    // A foreign key to a table that declares no value column is only a key
    [keyOnly.key]: uuid(keyOnly.name).references(() => columnOf(profiles, profileKey.key)),
  };
  const owned = table(owner, names.table(), { kind: 'user-data', owner: () => users.id, softDelete: true, grants: {}, columns: ownedColumns });
  // Before any metadata is read: the metadata says whether the table has history
  changesOf(owned);

  const roles = new Map(columnRoles(owned).map((info) => [info.key, info]));
  const metadata = datasetMetadata(owned).columns;
  const byKey = new Map(metadata.map((item) => [item.key, item]));

  describe('columnRoles', () => {
    it('deduces keys, dimensions, measures, and the audit roles of the helper-added columns', () => {
      const expected: [string, string][] = [
        ['id', 'key'],
        ['ownerUserId', 'key'],
        [keyOnly.key, 'key'],
        [reference.key, 'dimension'],
        [code.key, 'dimension'],
        ...specs.flatMap((spec): [string, string][] => {
          if (spec.type === 'text' || spec.type === 'date') {return [[spec.key, 'dimension']];}
          return spec.type === 'decimal' ? [[spec.key, 'measure']] : [];
        }),
        ['createdAt', 'audit_time'],
        ['updatedAt', 'audit_time'],
        ['createdByUserId', 'audit_user'],
        ['updatedByUserId', 'audit_user'],
        ['deletedAt', 'internal'],
        ['deletedByUserId', 'internal'],
        ['createdByAppId', 'internal'],
        ['updatedByAppVersion', 'internal'],
        ['deletedByDbRole', 'internal'],
      ];
      for (const [key, role] of expected) {expect({ key, role: roles.get(key)?.role }).toEqual({ key, role });}
    });

    it("resolves a reference to the referenced table's value column", () => {
      expect(roles.get(reference.key)?.value).toBe(columnOf(lookupTable, label.key));
      expect(roles.get('createdByUserId')?.value).toBe(columnOf(profiles, display.key));
      expect(roles.get(keyOnly.key)?.value).toBeUndefined();
    });
  });

  describe('datasetMetadata', () => {
    it('lists only visible columns, in table order, each a valid ColumnMetadata', () => {
      const audit = ['createdAt', 'createdByUserId', 'updatedAt', 'updatedByUserId'];
      expect(metadata.map((item) => item.key)).toEqual([...specs.map((spec) => spec.key), reference.key, code.key, ...audit]);
      for (const item of metadata) {expect(columnMetadata.parse(item)).toEqual(item);}
    });

    it("derives each column's constraints, value set, and personal-data mark from its declaration", () => {
      for (const spec of specs) {
        expect({ key: spec.key, ...byKey.get(spec.key) }).toMatchObject({
          key: spec.key,
          type: spec.type,
          values: spec.rules.oneOf ?? null,
          pii: spec.meta.pii ?? null,
          constraints: constraintsOf(spec),
        });
      }
    });

    it('gives operators by type, grouping to dimensions, and aggregates to measures', () => {
      const dated = specs.find((spec) => spec.type === 'date');
      const decimal = specs.find((spec) => spec.type === 'decimal');
      expect(byKey.get(dated?.key ?? '')).toMatchObject({ role: 'dimension', filters: ['eq', 'range'], group: [...datePart.options], aggregates: [] });
      // like only where the matcher indexes the column entered: a searchable one, or a reference to one (ADR 0099)
      expect(byKey.get(plainText.key)).toMatchObject({ role: 'dimension', filters: ['eq', 'in', 'contains'], group: true });
      expect(byKey.get(searchableText.key)).toMatchObject({ role: 'dimension', filters: ['eq', 'in', 'contains', 'like'], group: true });
      expect(byKey.get(reference.key)).toMatchObject({ filters: ['eq', 'in', 'contains', 'like'] });
      expect(byKey.get(decimal?.key ?? '')).toMatchObject({
        role: 'measure',
        filters: ['eq', 'in', 'range'],
        group: false,
        aggregates: ['sum', 'avg', 'min', 'max'],
        measure: decimal?.meta.measure ?? null,
      });
      expect(byKey.get(code.key)).toMatchObject({ type: 'integer', group: true, aggregates: [] });
      expect(byKey.get('createdAt')).toMatchObject({ role: 'audit_time', type: 'timestamp', group: false, sortable: true });
    });

    it("shows a reference as its value column's type, value set, and constraints", () => {
      expect(byKey.get(reference.key)).toMatchObject({ role: 'dimension', type: 'text', values: rows.map((row) => row.value), pii: null });
      expect(byKey.get(reference.key)?.constraints).toEqual({
        required: true,
        minLength: null,
        maxLength: labelMax,
        trim: false,
        minValue: null,
        maxValue: null,
        pattern: null,
      });
    });

    it("shows a user column as the user's display name, an open set marked personal", () => {
      expect(byKey.get('createdByUserId')).toMatchObject({ role: 'audit_user', type: 'text', values: null, pii: 'possible' });
    });

    it("gives each domain column its table's message key, a lookup's too, and each audit column the shared key every table gives it", () => {
      const shared: readonly string[] = Object.values(auditMessageKeys.Data.Audit);
      const lookupMetadata = datasetMetadata(lookupTable).columns;
      const tables: readonly { readonly built: PgTable; readonly columns: readonly ColumnMetadata[] }[] = [
        { built: owned, columns: metadata },
        { built: lookupTable, columns: lookupMetadata },
      ];
      for (const { built, columns } of tables) {
        for (const item of columns) {
          const audit = item.role === 'audit_time' || item.role === 'audit_user';
          expect(audit ? shared : [`data.${getTableName(built)}.${item.key}`], item.key).toContain(item.messageKey);
        }
      }
      const auditKeys = (columns: readonly ColumnMetadata[]) =>
        Object.fromEntries(columns.filter((item) => shared.includes(item.messageKey)).map((item) => [item.key, item.messageKey]));
      expect(Object.keys(auditKeys(metadata)).length).toBeGreaterThan(0);
      expect(auditKeys(lookupMetadata)).toEqual(auditKeys(metadata));
      expect(new Set(Object.values(auditKeys(metadata))).size).toBe(Object.keys(auditKeys(metadata)).length);
    });

    it('has the en-US text of every shared audit key', () => {
      for (const key of Object.values(auditMessageKeys.Data.Audit)) {expect(auditDefaultMessages[key], key).toEqual(expect.any(String));}
    });

    it('says the table has history once its change table is made, and not for one without', () => {
      expect(datasetMetadata(owned).history).toBe(true);
      const bare = table(owner, names.table(), { kind: 'system', grants: {}, columns: { id: uuid('id').primaryKey() } });
      expect(datasetMetadata(bare).history).toBe(false);
    });
  });

  describe('actions', () => {
    const day = columnSpec(names, { type: 'date', notNull: true, ruled: false });
    const body = columnSpec(names, { type: 'text', ruled: false });
    const declared: readonly ActionDeclaration[] = [
      { name: names.action(), kind: 'create', rules: [{ field: day.key, kind: 'maxDate', bound: 'today' }] },
      { name: names.action(), kind: 'system-create' },
    ];
    const actionColumns: Record<string, PgColumnBuilderBase> = {
      id: uuid('id').primaryKey().defaultRandom(),
      [day.key]: date(day.name).notNull(),
      ...buildersOf([body]),
    };
    const ruled = table(owner, names.table(), {
      kind: 'user-data',
      owner: () => users.id,
      grants: { [groupOf(owner, 'writer')]: ['select', 'insert'] },
      columns: actionColumns,
      actions: declared,
    });

    it('publishes each create action, filling every writable column, with its rules; never a system-create action', () => {
      const fieldKeys = writableColumns(ruled).map((info) => info.key);
      const expected = declared.flatMap((action) => (action.kind === 'create' ? [{ name: action.name, kind: action.kind, fieldKeys, rules: action.rules ?? [] }] : []));
      const { actions } = datasetMetadata(ruled);
      expect(actions).toEqual(expected);
      for (const action of actions) {expect(actionMetadata.parse(action)).toEqual(action);}
    });

    it('publishes no action for a table that declares none', () => {
      expect(datasetMetadata(owned).actions).toEqual([]);
    });
  });
});
