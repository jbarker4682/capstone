import { changesOf, column, describeDomain, domain, groupsOf, lookup, orderDomains, table, text, uuid } from '../index.ts';

const idm = domain('idm');
const users = table(idm, 'users', {
  kind: 'system',
  users: true,
  softDelete: true,
  grants: {
    audit_reader: ['select'],
    pay_reader: [{ select: ['id', 'deletedAt'] }],
  },
  columns: { id: uuid('id').primaryKey() },
});
const userChanges = changesOf(users);

const pay = domain('pay', { dependsOn: ['idm'] });
const kinds = lookup(pay, 'kinds', {
  columns: { id: text('id').primaryKey(), label: text('label').notNull() },
  value: 'label',
  values: [{ key: 'card', value: 'Card' }],
  grants: { pay_reader: ['select'], audit_reader: ['select'] },
});
const kindChanges = changesOf(kinds);
const charges = table(pay, 'charges', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  grants: {
    pay_reader: ['select'],
    pay_writer: ['select', 'insert', 'update', 'soft-delete'],
    audit_reader: ['select'],
  },
  columns: {
    id: text('id').primaryKey(),
    memo: column(text('memo').notNull(), { meta: { pii: 'possible' } }),
  },
});
const chargeChanges = changesOf(charges);

const idmDescriptor = describeDomain(idm, '/migrations/idm', { users, userChanges });
const payDescriptor = describeDomain(pay, '/migrations/pay', {
  // Includes users from idm and non-table values to prove describeDomain picks only pay's own record tables
  users,
  kinds,
  kindChanges,
  charges,
  chargeChanges,
  extraConstant: 42,
});

describe('describeDomain', () => {
  it('derives name, dependsOn, migrations, sorted groups, user-data tables, and matched columns from exported record tables', () => {
    expect(idmDescriptor).toEqual({
      name: 'idm',
      dependsOn: [],
      migrations: '/migrations/idm',
      groups: ['audit_reader', 'pay_reader'],
      userDataTables: [],
      matchedColumns: [{ table: 'idm.users', columns: [] }],
    });
    expect(payDescriptor).toEqual({
      name: 'pay',
      dependsOn: ['idm'],
      migrations: '/migrations/pay',
      groups: ['audit_reader', 'pay_reader', 'pay_writer'],
      userDataTables: ['pay.charges'],
      matchedColumns: [
        { table: 'pay.kinds', columns: ['label'] },
        { table: 'pay.charges', columns: ['memo'] },
      ],
    });
  });
});

describe('groupsOf', () => {
  it('returns the sorted deduplicated union of group roles across descriptors', () => {
    expect(groupsOf([payDescriptor, idmDescriptor])).toEqual(['audit_reader', 'pay_reader', 'pay_writer']);
  });
});

describe('orderDomains', () => {
  const rpt = describeDomain(domain('rpt', { dependsOn: ['idm', 'pay'] }), '/migrations/rpt', {});

  it('orders domains so every dependency precedes the domain that depends on it regardless of input order', () => {
    expect(orderDomains([rpt, payDescriptor, idmDescriptor]).map((item) => item.name)).toEqual(['idm', 'pay', 'rpt']);
    expect(orderDomains([idmDescriptor, payDescriptor, rpt]).map((item) => item.name)).toEqual(['idm', 'pay', 'rpt']);
  });

  it('refuses an unknown dependency', () => {
    expect(() => orderDomains([payDescriptor])).toThrow(
      new TypeError('domain pay depends on unknown domain idm'),
    );
  });

  it('refuses a self-dependency cycle and a multi-domain cycle', () => {
    const self = describeDomain(domain('slf', { dependsOn: ['slf'] }), '/migrations/slf', {});
    expect(() => orderDomains([self])).toThrow(new TypeError('domain dependency cycle involving slf'));

    const one = describeDomain(domain('one', { dependsOn: ['two'] }), '/migrations/one', {});
    const two = describeDomain(domain('two', { dependsOn: ['one'] }), '/migrations/two', {});
    expect(() => orderDomains([one, two])).toThrow(new TypeError('domain dependency cycle involving one'));
  });

  it('refuses duplicate domain names', () => {
    expect(() => orderDomains([idmDescriptor, idmDescriptor])).toThrow(new TypeError('duplicate domain idm'));
  });
});
