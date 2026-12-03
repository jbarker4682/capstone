import { EMPTY_RECORD, formatRecord, parseRecord, type DomainRecord, type RecordedHelper, type RecordedTable } from '../record.ts';

const helper: RecordedHelper = { key: { kind: 'force-rls', schema: 'fx', table: 'items' }, sha256: 'abc' };
const table: RecordedTable = { name: 'fx.items', columns: [], other: {}, createdIn: '0000_create_fx_items_table.sql', helpers: [helper] };
const record: DomainRecord = {
  migrations: [{ file: '0000_create_fx_items_table.sql', sha256: 'def' }],
  helpers: [{ key: { kind: 'schema-usage', schema: 'fx', role: 'fx_reader' }, sha256: 'ghi' }],
  tables: [table],
};
const recordText = (entry: unknown) => JSON.stringify({ ...EMPTY_RECORD, tables: [entry] });

describe('parseRecord', () => {
  it("reads back the migrations, the domain's helpers, each table's helpers, and a lookup's rows and retired rows", () => {
    const lookup = { ...table, name: 'fx.kinds', lookupRows: [{ key: 'a', value: 'A' }], retiredLookupRows: [{ key: 'b', value: 'B' }] };
    const both = { ...record, tables: [table, lookup] };
    expect(parseRecord(formatRecord(both))).toEqual({ ...both, tables: [table, lookup] });
  });

  it('leaves out retiredLookupRows when the record has none, so older records read back unchanged', () => {
    const [parsed] = parseRecord(recordText({ ...table, lookupRows: [{ key: 'a', value: 'A' }] })).tables;
    expect(parsed).not.toHaveProperty('retiredLookupRows');
  });

  it('refuses retiredLookupRows that is not a list of string keys and values', () => {
    expect(() => parseRecord(recordText({ ...table, retiredLookupRows: 'a' }))).toThrow('retiredLookupRows is not a list');
    expect(() => parseRecord(recordText({ ...table, retiredLookupRows: [{ value: 'A' }] }))).toThrow('has a lookup row without string key and value');
  });

  it('refuses a record without the migrations list', () => {
    expect(() => parseRecord(JSON.stringify({ helpers: [], tables: [] }))).toThrow('migrations is not a list');
  });

  it('refuses a helper key of an unknown kind or with a name the removal SQL could not quote', () => {
    expect(() => parseRecord(recordText({ ...table, helpers: [{ key: { kind: 'view', schema: 'fx' }, sha256: 'a' }] }))).toThrow('unknown key kind');
    expect(() => parseRecord(recordText({ ...table, helpers: [{ key: { kind: 'force-rls', schema: 'fx"', table: 'items' }, sha256: 'a' }] }))).toThrow(
      'key.schema must match',
    );
  });

  it('refuses lookupRows that is not a list', () => {
    expect(() => parseRecord(recordText({ ...table, lookupRows: 'a' }))).toThrow('lookupRows is not a list');
  });

  it('refuses a lookup row without string key and value', () => {
    expect(() => parseRecord(recordText({ ...table, lookupRows: [{ key: 'a' }] }))).toThrow('has a lookup row without string key and value');
  });
});
