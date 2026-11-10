import { eq, sql as drizzleSql, type SQLWrapper } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import type { Queryable } from '../database.ts';
import { run, toSql } from '../run.ts';
import type { SqlStatement } from '../sql.ts';

const records = pgTable('records', { id: integer().primaryKey(), name: text().notNull() });
// Builds queries without a connection
const db = drizzle.mock();
const INPUT = "x'; DROP TABLE records; --";

function capturing(): { tx: Queryable; statements: SqlStatement[] } {
  const statements: SqlStatement[] = [];
  const tx: Queryable = {
    query: async (statement) => {
      statements.push(statement);
      return [];
    },
    execute: async () => 0,
  };
  return { tx, statements };
}

describe('run', () => {
  it.each([
    ['select', db.select().from(records).where(eq(records.name, INPUT))],
    ['insert', db.insert(records).values({ id: 1, name: INPUT })],
    ['update', db.update(records).set({ name: INPUT }).where(eq(records.id, 1))],
    ['SQL', drizzleSql`SELECT * FROM ${records} WHERE ${records.name} = ${INPUT}`],
  ])('compiles a %s query so the input is a parameter, never SQL text', async (_label, query) => {
    const { tx, statements } = capturing();
    await run(tx, query, (row) => row);
    const [statement] = statements;
    expect(statement?.text).toContain('$1');
    expect(statement?.text).not.toContain(INPUT);
    expect(statement?.values).toContain(INPUT);
  });

  it.each([
    ['a delete query', db.delete(records).where(eq(records.id, 1))],
    ['an object that only looks like a query', { getSQL: () => drizzleSql`SELECT 1` }],
  ])('refuses %s', async (_label, query: SQLWrapper) => {
    const { tx, statements } = capturing();
    await expect(run(tx, query, (row) => row)).rejects.toThrow(TypeError);
    expect(statements).toEqual([]);
  });

});

describe('toSql', () => {
  // A caller without types can still pass a string; the runtime check refuses it
  it('refuses SQL text', () => {
    expect(() => toSql('SELECT 1')).toThrow(TypeError);
  });
});
