import { getTableColumns, getTableName, sql as drizzleSql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { LOGIN_READS } from 'platform-shared-iam-data';
import { DatabaseQueryError, run, type Database } from 'platform-shared-postgres';
import { FIN_WRITER } from '../../src/index.ts';
import { fin as finSchema } from '../../src/schema/domain.ts';
import { finTestTenant, type FinTestTenant } from './fin-test-tenant.ts';

// The sign-in lookup reads iam's LOGIN_READS through fin's reader before any request context exists (spec 014), so the
// reader's own login selects them with no context; the writer holds only the iam columns fin's domain grants it

let fin: FinTestTenant;

beforeAll(async () => {
  fin = await finTestTenant();
});

afterAll(async () => {
  await fin.close();
});

/** Every column a list of reads names, as its table, its key, and a readable label. */
function columnsOf(reads: typeof LOGIN_READS): { table: PgTable; key: string; label: string }[] {
  return reads.flatMap(({ table, select }) => select.map((key) => ({ table, key, label: `${getTableName(table)}.${key}` })));
}

function selectColumn(db: Database, table: PgTable, key: string): Promise<unknown[]> {
  const column = getTableColumns(table)[key];
  if (column === undefined) {throw new Error(`${getTableName(table)} has no column ${key}`);}
  return run(db, drizzleSql`SELECT ${column} FROM ${table}`, (row) => row);
}

/** The database's refusal code; fails the test when the statement did not fail with a DatabaseQueryError. */
async function refusalCode(promise: Promise<unknown>): Promise<string | undefined> {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof DatabaseQueryError)) {throw new Error('expected a DatabaseQueryError');}
  return error.code;
}

it.each(columnsOf(LOGIN_READS))("fin's reader login selects $label", async ({ table, key }) => {
  await expect(selectColumn(fin.reader, table, key)).resolves.toBeInstanceOf(Array);
});

describe("fin's writer login", () => {
  const writerReads = columnsOf(finSchema.reads[FIN_WRITER] ?? []).map((item) => item.label);
  const notHeld = columnsOf(LOGIN_READS).filter((item) => !writerReads.includes(item.label));

  it('has login columns it does not hold', () => {
    expect(notHeld.length).toBeGreaterThan(0);
  });

  it.each(notHeld)('is refused $label', async ({ table, key }) => {
    expect(await refusalCode(selectColumn(fin.writer, table, key))).toBe('42501');
  });
});
