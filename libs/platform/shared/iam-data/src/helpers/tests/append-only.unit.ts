import { getTableConfig, type PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import { AUDIT_READER, type Queryable } from 'platform-shared-postgres';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { generatedDomain, generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { userProfiles } from '../../schema/index.ts';
import { auditDomain, changesOf, helperObjects, integer, jsonb, requiredTables, table, text, uuid } from '../index.ts';

const uuidOf = (seed: number) => z.uuid().parse(generate(z.uuid(), { seed })).toLowerCase();

describe.each(SEEDS)('an appendOnly table, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const owner = generatedDomain(names);
  const schema = owner.domain.name;
  const [group, ordinal, blob] = [names.column(), names.column(), names.column()];
  const name = names.table();
  const columns: Record<string, PgColumnBuilderBase> = {
    id: uuid('id').primaryKey().defaultRandom(),
    [group.key]: uuid(group.name).notNull(),
    [ordinal.key]: integer(ordinal.name).notNull(),
    [blob.key]: jsonb(blob.name).notNull(),
    // An append-only table's rows carry their own trace: the helpers' contract
    traceId: text('trace_id').notNull(),
  };
  const appended = table(owner.domain, name, {
    kind: 'user-data',
    owner: () => owner.users.id,
    appendOnly: true,
    grants: { [owner.writer]: ['select', 'insert'], [AUDIT_READER]: ['select'] },
    unique: [[group.key, ordinal.key]],
    columns,
  });
  const traced = () => ({ id: uuid('id').primaryKey(), traceId: text('trace_id').notNull() });

  it('has the identity and owner columns, no update or deleted columns, and its unique key', () => {
    const { columns: built, uniqueConstraints, checks } = getTableConfig(appended);
    const builtNames = built.map((item) => item.name);
    expect(builtNames).toContain('created_by_user_id');
    expect(builtNames).toContain('owner_user_id');
    expect(builtNames.some((item) => item.startsWith('updated_') || item.startsWith('deleted_'))).toBe(false);
    expect(uniqueConstraints.map((item) => item.getName())).toEqual([`${name}_${group.name}_${ordinal.name}_key`]);
    expect(checks.map((item) => item.name)).not.toContain(`${name}_updated_all_or_none`);
  });

  it('refuses UPDATE and DELETE for every role, forces row-level security, and has no update or change trigger', () => {
    const sql = helperObjects(appended)
      .map((object) => object.sql)
      .join('\n');
    expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "${schema}"."${name}" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();`);
    expect(sql).toContain(`ALTER TABLE "${schema}"."${name}" FORCE ROW LEVEL SECURITY;`);
    expect(sql).not.toContain('set_updated');
    expect(sql).not.toContain('record_change');
    // The identity trigger sets only the columns the table has
    expect(sql).not.toContain('NEW.updated_at');
  });

  it('needs no change table, and changesOf refuses one', () => {
    expect(requiredTables(appended)).toEqual([]);
    expect(() => changesOf(appended)).toThrow(/appendOnly table has no change table/);
  });

  it('cannot be soft-deleted', () => {
    // Never called: the assertion is that this does not compile (typecheck-unit)
    const withSoftDelete = () =>
      // @ts-expect-error an appendOnly table's rows are never changed, so it cannot be soft-deleted
      table(owner.domain, names.table(), { kind: 'user-data', owner: () => owner.users.id, appendOnly: true, softDelete: true, grants: {}, columns: traced() });
    expect(typeof withSoftDelete).toBe('function');
  });

  it('refuses an update grant', () => {
    expect(() =>
      table(owner.domain, names.table(), {
        kind: 'user-data',
        owner: () => owner.users.id,
        appendOnly: true,
        grants: { [owner.writer]: ['select', 'insert', 'update'] },
        columns: traced(),
      }),
    ).toThrow(/granted update on an appendOnly table/);
  });

  it('refuses a table without a traceId column, since each row is its own audit record', () => {
    expect(() =>
      table(owner.domain, names.table(), { kind: 'user-data', owner: () => owner.users.id, appendOnly: true, grants: {}, columns: { id: uuid('id').primaryKey() } }),
    ).toThrow(/needs a traceId column/);
  });

  describe('auditDomain', () => {
    const traceId = Array.from({ length: 32 }, () => random.pick([...'0123456789abcdef'])).join('');
    const at = `${random.date()}T12:00:00.000000+00:00`;
    const identity = { userId: uuidOf(seed + 1000), userName: names.word(), appId: names.word(), appVersion: `${random.int(0, 9)}.${random.int(0, 9)}.${random.int(0, 9)}`, dbRole: owner.writer };
    const event = (recordId: string) => ({ at, schema, table: name, recordId, action: 'created', identity, traceId, spanId: null, values: {} });

    it('orders events of the same instant by their uuid ids, as text, with a null span', async () => {
      const ids = [uuidOf(seed + 2000), uuidOf(seed + 3000)];
      const rows = ids.map((id) => ({ id, event: event(id) }));
      const tx: Queryable = {
        query: <T>(_statement: unknown, parse: (row: unknown) => T) => Promise.resolve(rows.map(parse)),
        execute: () => Promise.reject(new Error('the audit reader only reads')),
      };
      const events = await auditDomain(tx, { tables: { [name]: appended }, profiles: userProfiles }, { traceId });
      expect(events.map((item) => item.recordId)).toEqual([...ids].sort());
      expect(events.every((item) => item.spanId === null)).toBe(true);
    });
  });
});
