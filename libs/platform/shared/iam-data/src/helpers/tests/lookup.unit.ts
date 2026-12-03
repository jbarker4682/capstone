import { getTableConfig, type PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import { generatedDomain, generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { changesOf, lookup, lookupRows, lookupSql, table, text, type LookupDiff, type LookupKey, type LookupRow } from '../index.ts';

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

describe.each(SEEDS)('lookup, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const owner = generatedDomain(names);
  const label = names.column();
  const columns = (): Record<string, PgColumnBuilderBase> => ({ id: text('id').primaryKey(), [label.key]: text(label.name).notNull() });
  // One value carries a quote, which the seed SQL must double
  const values: LookupRow[] = Array.from({ length: random.int(2, 4) }, (_, index) => ({
    key: `${names.word()}${index}`,
    value: index === 0 ? `${names.word()}'${names.word()}` : `${names.word()}${index}`,
  }));
  const name = names.table();
  const defined = lookup(owner.domain, name, { columns: columns(), value: label.key, values, grants: { [owner.reader]: ['select'] } });

  it('is a soft-delete table with a unique value column', () => {
    const { columns: built, uniqueConstraints } = getTableConfig(defined);
    expect(built.some((item) => item.name === 'deleted_at')).toBe(true);
    expect(uniqueConstraints.map((item) => [item.name, item.columns.map((column) => column.name)])).toEqual([[`${name}_${label.name}_key`, [label.name]]]);
  });

  it('writes its declared rows as one INSERT, values quoted', () => {
    const rows = values.map((row) => `(${quote(row.key)}, ${quote(row.value)})`).join(', ');
    expect(lookupSql(defined)).toBe(`INSERT INTO "${owner.domain.name}"."${name}" ("id", "${label.name}") VALUES ${rows};\n`);
  });

  it('writes an upgrade as soft deletes, then updates in the given order, then one INSERT, each update on live rows only', () => {
    const generated = (index: number): LookupRow => ({ key: `${names.word()}${index}`, value: `${names.word()}'${index}` });
    const diff: LookupDiff = { removed: [generated(0)], updated: [generated(1), generated(2)], added: [generated(3), generated(4)] };
    const target = `"${owner.domain.name}"."${name}"`;
    const live = (row: LookupRow) => `WHERE "id" = ${quote(row.key)} AND "deleted_at" IS NULL;\n`;
    const expected = [
      ...diff.removed.map((row) => `UPDATE ${target} SET "deleted_at" = now() ${live(row)}`),
      ...diff.updated.map((row) => `UPDATE ${target} SET "${label.name}" = ${quote(row.value)} ${live(row)}`),
      `INSERT INTO ${target} ("id", "${label.name}") VALUES ${diff.added.map((row) => `(${quote(row.key)}, ${quote(row.value)})`).join(', ')};\n`,
    ];
    expect(lookupSql(defined, diff)).toBe(expected.join(''));
  });

  it('writes nothing for an empty upgrade, or for an upgrade of a table that is not a lookup', () => {
    const empty: LookupDiff = { added: [], updated: [], removed: [] };
    expect(lookupSql(defined, empty)).toBe('');
    const plain = table(owner.domain, names.table(), { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
    expect(lookupSql(plain, { ...empty, added: values })).toBe('');
  });

  it('refuses no values, an empty value, and a key or value declared twice', () => {
    const define = (rows: readonly LookupRow[]) => () => lookup(owner.domain, names.table(), { columns: columns(), value: label.key, values: rows, grants: {} });
    const [key, other, value] = [names.word(), `${names.word()}x`, names.word()];
    expect(define([])).toThrow(TypeError);
    expect(define([{ key, value: '' }])).toThrow(TypeError);
    expect(define([{ key, value }, { key, value: `${value}x` }])).toThrow(TypeError);
    expect(define([{ key, value }, { key: other, value }])).toThrow(TypeError);
  });

  it('lists its declared rows, in declared order', () => {
    expect(lookupRows(defined)).toEqual(values);
  });

  it('carries its declared key type, leaving its rows as declared', () => {
    // A key type narrower than string, as literal keys give; generated, so no real key is named
    type Key = `${string}_key`;
    const keyed: LookupRow<Key>[] = values.map((row) => ({ key: `${row.key}_key`, value: row.value }));
    const typed = lookup(owner.domain, names.table(), { columns: columns(), value: label.key, values: keyed, grants: {} });
    expectTypeOf<LookupKey<typeof typed>>().toEqualTypeOf<Key>();
    expect(lookupRows(typed)).toEqual(keyed);
  });

  it('has no rows or SQL for a table that is not a lookup, or a change table, which tools-schema asks about too', () => {
    const plain = table(owner.domain, names.table(), { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
    for (const other of [plain, changesOf(defined)]) {
      expect(lookupRows(other)).toEqual([]);
      expect(lookupSql(other)).toBe('');
    }
  });

  it('names the value column by one of its column keys', () => {
    // Never called: the assertion is that this does not compile (typecheck-unit)
    const wrongValue = () =>
      // @ts-expect-error value is a key of columns
      lookup(owner.domain, names.table(), { columns: { id: text('id').primaryKey() }, value: names.word(), values, grants: {} });
    expect(typeof wrongValue).toBe('function');
  });
});
