import { Client } from 'pg';
import { createTestDatabase } from '../../../../src/postgres/index.ts';

async function query(url: string, text: string): Promise<unknown[]> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query<Record<string, unknown>>(text)).rows;
  } finally {
    await client.end();
  }
}

test('a test file gets its own empty database, which drop removes', async () => {
  const database = await createTestDatabase();
  expect(await query(database.url, 'SELECT 1 AS one')).toEqual([{ one: 1 }]);
  expect(await query(database.url, "SELECT count(*)::int AS tables FROM pg_tables WHERE schemaname = 'public'")).toEqual([
    { tables: 0 },
  ]);
  await database.drop();
  await expect(query(database.url, 'SELECT 1')).rejects.toThrow();
});
