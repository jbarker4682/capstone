import { columnMetadata } from 'runtime-agnostic-shared-data-contracts';
import { column, datasetMetadata, date, domain, integer, lookup, numeric, table, text, uuid, type PgColumn } from '../index.ts';
import { columnRoles } from '../roles.ts';

// A domain with every kind of column the deduction rules cover
const fxt = domain('fxt');
const users = table(fxt, 'users', {
  kind: 'system',
  users: true,
  // Declared, since users and profiles name each other and neither type could be inferred first
  value: (): PgColumn => profiles.displayName,
  grants: {},
  columns: { id: uuid('id').primaryKey() },
});
const profiles = table(fxt, 'profiles', {
  kind: 'system',
  grants: {},
  columns: {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id),
    displayName: column(text('display_name').notNull(), { meta: { pii: 'possible' }, rules: { maxLength: 100 } }),
  },
});
const labels = lookup(fxt, 'labels', {
  columns: { id: text('id').primaryKey(), label: column(text('label').notNull(), { rules: { maxLength: 30 } }) },
  value: 'label',
  values: [
    { key: 'food', value: 'Food' },
    { key: 'other', value: 'Other' },
  ],
  grants: {},
});
const entries = table(fxt, 'entries', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  grants: {},
  columns: {
    id: text('id').primaryKey(),
    spentOn: date('spent_on').notNull(),
    description: column(text('description').notNull(), {
      meta: { pii: 'possible' },
      rules: { minLength: 1, maxLength: 200, trim: true },
    }),
    labelId: text('label_id')
      .notNull()
      .references(() => labels.id),
    amount: column(numeric('amount', { precision: 12, scale: 2 }).notNull(), {
      meta: { measure: { unit: 'currency', currency: 'USD' } },
      rules: { minValue: { value: '0', exclusive: true }, maxValue: { value: '1000000', exclusive: false } },
    }),
    note: column(text('note'), { rules: { oneOf: ['a', 'b'] } }),
    code: column(integer('code'), { meta: { role: 'dimension' } }),
    // A foreign key to a table that declares no value column is only a key
    profileId: uuid('profile_id').references(() => profiles.userId),
  },
});

const roles = new Map(columnRoles(entries).map((info) => [info.key, info]));
const metadata = datasetMetadata(entries);
const byKey = new Map(metadata.map((item) => [item.key, item]));

describe('columnRoles', () => {
  it.each([
    ['id', 'key'],
    ['ownerUserId', 'key'],
    ['profileId', 'key'],
    ['spentOn', 'dimension'],
    ['description', 'dimension'],
    ['labelId', 'dimension'],
    ['code', 'dimension'],
    ['amount', 'measure'],
    ['createdAt', 'audit_time'],
    ['updatedAt', 'audit_time'],
    ['deletedAt', 'audit_time'],
    ['createdByUserId', 'audit_user'],
    ['deletedByUserId', 'audit_user'],
    ['createdByAppId', 'internal'],
    ['updatedByAppVersion', 'internal'],
    ['deletedByDbRole', 'internal'],
  ])('deduces %s as %s', (key, role) => {
    expect(roles.get(key)?.role).toBe(role);
  });

  it("resolves a reference to the referenced table's value column", () => {
    expect(roles.get('labelId')?.value).toBe(labels.label);
    expect(roles.get('createdByUserId')?.value).toBe(profiles.displayName);
    expect(roles.get('profileId')?.value).toBeUndefined();
  });
});

describe('datasetMetadata', () => {
  it('lists only visible columns, in table order, each a valid ColumnMetadata', () => {
    expect(metadata.map((item) => item.key)).toEqual([
      'spentOn',
      'description',
      'labelId',
      'amount',
      'note',
      'code',
      'createdAt',
      'createdByUserId',
      'updatedAt',
      'updatedByUserId',
      'deletedAt',
      'deletedByUserId',
    ]);
    for (const item of metadata) expect(columnMetadata.parse(item)).toEqual(item);
  });

  it('gives operators by type, grouping to dimensions, and aggregates to measures', () => {
    expect(byKey.get('spentOn')).toMatchObject({ type: 'date', filters: ['eq', 'range'], group: ['month', 'year'], aggregates: [] });
    expect(byKey.get('description')).toMatchObject({ type: 'text', filters: ['eq', 'in', 'contains', 'like'], group: true });
    expect(byKey.get('amount')).toMatchObject({
      type: 'decimal',
      filters: ['eq', 'in', 'range'],
      group: false,
      aggregates: ['sum', 'avg', 'min', 'max'],
      measure: { unit: 'currency', currency: 'USD' },
    });
    expect(byKey.get('code')).toMatchObject({ type: 'integer', group: true, aggregates: [] });
    expect(byKey.get('createdAt')).toMatchObject({ role: 'audit_time', type: 'timestamp', group: false, sortable: true });
  });

  it("shows a reference as its value column's type and value set", () => {
    expect(byKey.get('labelId')).toMatchObject({ role: 'dimension', type: 'text', values: ['Food', 'Other'], pii: null });
    expect(byKey.get('labelId')?.constraints).toEqual({
      required: true,
      minLength: null,
      maxLength: 30,
      trim: false,
      minValue: null,
      maxValue: null,
      pattern: null,
    });
  });

  it("shows a user column as the user's display name, an open set marked personal", () => {
    expect(byKey.get('createdByUserId')).toMatchObject({ role: 'audit_user', type: 'text', values: null, pii: 'possible' });
  });

  it('gives an inline value list as the value set', () => {
    expect(byKey.get('note')).toMatchObject({ values: ['a', 'b'], constraints: { required: false } });
  });

  it('derives constraints from the column and the same rules as its check', () => {
    expect(byKey.get('description')?.constraints).toEqual({
      required: true,
      minLength: 1,
      maxLength: 200,
      trim: true,
      minValue: null,
      maxValue: null,
      pattern: null,
    });
    expect(byKey.get('amount')?.constraints).toEqual({
      required: true,
      minLength: null,
      maxLength: null,
      trim: false,
      minValue: { value: '0', exclusive: true },
      maxValue: { value: '1000000', exclusive: false },
      pattern: '^\\d{1,10}(\\.\\d{1,2})?$',
    });
  });
});
