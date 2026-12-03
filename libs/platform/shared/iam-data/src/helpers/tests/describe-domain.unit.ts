import type { PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import { AUDIT_READER, groupName, orchestratorBase, roleBase } from 'platform-shared-postgres';
import { generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { changesOf, column, describeDomain, domain, groupsOf, lookup, orchestrationsOf, orderDomains, table, text, uuid } from '../index.ts';

describe.each(SEEDS)('generated domains, seed %i', (seed) => {
  const names = generatedNames(seed);
  const folder = (name: string) => `/${names.word()}/${name}`;

  const base = domain(names.domain());
  const usersName = names.table();
  const users = table(base, usersName, {
    kind: 'system',
    users: true,
    softDelete: true,
    grants: { [AUDIT_READER]: ['select'] },
    columns: { id: uuid('id').primaryKey() },
  });
  const userChanges = changesOf(users);
  // A generated roles lookup in the base, whose one key the dependent domain gives access (ADR 0090)
  const roleKey = names.word();
  const roleLabel = names.column();
  const roleColumns: Record<string, PgColumnBuilderBase> = { id: text('id').primaryKey(), [roleLabel.key]: text(roleLabel.name).notNull() };
  const roles = lookup(base, names.table(), { columns: roleColumns, value: roleLabel.key, values: [{ key: roleKey, value: names.word() }], grants: {} });

  // The dependent domain grants its own group the base columns it reads; the base names no group of a domain that
  // depends on it (ADR 0073)
  const dependentName = names.domain();
  const [reader, writer] = [groupName(roleBase(dependentName, 'reader')), groupName(roleBase(dependentName, 'writer'))];
  const dependent = domain(dependentName, {
    dependsOn: [base.name],
    reads: { [reader]: [{ table: users, select: ['id', 'deletedAt'] }] },
    access: { roles, by: { [roleKey]: { read: reader, write: writer } } },
  });
  const label = names.column();
  const lookupName = names.table();
  const lookupColumns: Record<string, PgColumnBuilderBase> = { id: text('id').primaryKey(), [label.key]: text(label.name).notNull() };
  const lookupTable = lookup(dependent, lookupName, {
    columns: lookupColumns,
    value: label.key,
    values: [{ key: names.word(), value: names.word() }],
    grants: { [reader]: ['select'], [AUDIT_READER]: ['select'] },
  });
  const dimension = names.column();
  const ownedName = names.table();
  // Searchable, unlike the lookup's label, so the matched columns show one table with a column and one without
  const ownedColumns: Record<string, PgColumnBuilderBase> = {
    id: text('id').primaryKey(),
    [dimension.key]: column(text(dimension.name).notNull(), { meta: { pii: 'possible' }, searchable: true }),
  };
  const owned = table(dependent, ownedName, {
    kind: 'user-data',
    owner: () => users.id,
    softDelete: true,
    grants: { [reader]: ['select'], [writer]: ['select', 'insert', 'update', 'soft-delete'], [AUDIT_READER]: ['select'] },
    columns: ownedColumns,
  });

  const [baseFolder, dependentFolder] = [folder(base.name), folder(dependentName)];
  const baseDescriptor = describeDomain(base, baseFolder, { users, userChanges });
  const dependentDescriptor = describeDomain(dependent, dependentFolder, {
    // The base's users and a value that is no table, to show describeDomain picks only the domain's own record tables
    users,
    lookupTable,
    lookupChanges: changesOf(lookupTable),
    owned,
    ownedChanges: changesOf(owned),
    extraConstant: names.random.int(0, 99),
  });

  describe('describeDomain', () => {
    it('derives name, dependsOn, migrations, sorted groups, user-data tables, matched columns and role access', () => {
      expect(baseDescriptor).toEqual({
        name: base.name,
        dependsOn: [],
        migrations: baseFolder,
        groups: [AUDIT_READER],
        writeGroups: [],
        userDataTables: [],
        matchedColumns: [{ table: `${base.name}.${usersName}`, columns: [] }],
        access: new Map(),
      });
      expect(dependentDescriptor).toEqual({
        name: dependentName,
        dependsOn: [base.name],
        migrations: dependentFolder,
        groups: [AUDIT_READER, reader, writer].sort(),
        writeGroups: [writer],
        userDataTables: [`${dependentName}.${ownedName}`],
        matchedColumns: [
          { table: `${dependentName}.${lookupName}`, columns: [] },
          { table: `${dependentName}.${ownedName}`, columns: [dimension.name] },
        ],
        access: new Map([[roleKey, { read: reader, write: writer }]]),
      });
    });
  });

  describe('groupsOf', () => {
    it('returns the sorted deduplicated union of group roles across descriptors', () => {
      expect(groupsOf([dependentDescriptor, baseDescriptor])).toEqual([AUDIT_READER, reader, writer].sort());
    });
  });

  describe('orchestrationsOf', () => {
    it('names the group for a set of domains, whose members are the write groups of those domains', () => {
      const orchestrator = orchestratorBase([dependentName, base.name]);
      expect(orchestrationsOf([baseDescriptor, dependentDescriptor], [[dependentName, base.name]])).toEqual([
        { base: orchestrator, group: groupName(orchestrator), members: [...baseDescriptor.writeGroups, ...dependentDescriptor.writeGroups].sort() },
      ]);
    });

    it('refuses a domain it was not given, and a set of fewer than two domains', () => {
      expect(() => orchestrationsOf([dependentDescriptor], [[dependentName, base.name]])).toThrow(new TypeError(`orchestration names unknown domain ${base.name}`));
      expect(() => orchestrationsOf([dependentDescriptor], [[dependentName]])).toThrow(TypeError);
    });
  });

  describe('orderDomains', () => {
    const topName = names.domain();
    const top = describeDomain(domain(topName, { dependsOn: [base.name, dependentName] }), folder(topName), {});

    it('orders domains so every dependency precedes the domain that depends on it regardless of input order', () => {
      const expected = [base.name, dependentName, topName];
      expect(orderDomains([top, dependentDescriptor, baseDescriptor]).map((item) => item.name)).toEqual(expected);
      expect(orderDomains([baseDescriptor, dependentDescriptor, top]).map((item) => item.name)).toEqual(expected);
    });

    it('refuses an unknown dependency', () => {
      expect(() => orderDomains([dependentDescriptor])).toThrow(new TypeError(`domain ${dependentName} depends on unknown domain ${base.name}`));
    });

    it('refuses a self-dependency cycle and a multi-domain cycle', () => {
      const selfName = names.domain();
      const self = describeDomain(domain(selfName, { dependsOn: [selfName] }), folder(selfName), {});
      expect(() => orderDomains([self])).toThrow(new TypeError(`domain dependency cycle involving ${selfName}`));
      const [oneName, twoName] = [names.domain(), names.domain()];
      const one = describeDomain(domain(oneName, { dependsOn: [twoName] }), folder(oneName), {});
      const two = describeDomain(domain(twoName, { dependsOn: [oneName] }), folder(twoName), {});
      expect(() => orderDomains([one, two])).toThrow(new TypeError(`domain dependency cycle involving ${oneName}`));
    });

    it('refuses duplicate domain names', () => {
      expect(() => orderDomains([baseDescriptor, baseDescriptor])).toThrow(new TypeError(`duplicate domain ${base.name}`));
    });
  });
});
