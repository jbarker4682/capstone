import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql as drizzleSql } from 'drizzle-orm';
import { pgSchema, text } from 'drizzle-orm/pg-core';
import { bootstrapTenant, createDatabase, DB_MIGRATOR_BASE, migrate, run, tenantRoleNames, type Database } from 'platform-shared-postgres';
import { migrationSql } from 'tools-schema';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import type { Matcher } from '../../src/helpers/index.ts';
import { generatedNames } from './support/generated-domain.ts';

const matched = z.object({ value: z.string() }).transform((row) => row.value);

/**
 * The behavior every Matcher must keep (ADR 0049), on a generated table of its own so the suite depends only on the
 * Matcher: a word with one letter wrong matches it, an unrelated word does not, % and _ are plain characters, and the
 * index serves the condition. Words are 8 to 10 letters, so one wrong letter changes at most 3 of their 9 or more
 * trigrams and the word stays similar.
 */
export function matcherSuite(matcher: Matcher, seed = 1): void {
  describe(`matcher ${matcher.name}, seed ${seed}`, () => {
    const names = generatedNames(seed);
    const { random } = names;
    const [schemaName, tableName, column] = [names.domain(), names.table(), names.column().name];
    const stored = Array.from({ length: 3 }, () => random.word(8, 10));
    const unrelated = random.word(8, 10);
    const schema = pgSchema(schemaName);
    const table = schema.table(tableName, { value: text(column).notNull() }, (t) => [matcher.index(tableName, t.value)]);
    const condition = (term: string) => matcher.condition(drizzleSql.identifier(column), term);
    const matches = (term: string) =>
      run(migrator, drizzleSql`SELECT ${drizzleSql.identifier(column)} AS value FROM ${table} WHERE ${condition(term)} ORDER BY 1`, (row) => matched.parse(row));

    let tenant: TestTenant;
    let migrator: Database;
    let folder: string;

    beforeAll(async () => {
      tenant = await createTestTenant({ groups: [], bootstrap: bootstrapTenant, names: tenantRoleNames });
      const login = tenant.logins[DB_MIGRATOR_BASE];
      if (login === undefined) throw new Error('the test tenant lacks a migrator login');
      migrator = createDatabase(login);
      // The table and the matcher's index as drizzle-kit writes them, applied by migrate(), which installs the
      // matcher's extension first (issue #140)
      folder = await mkdtemp(join(tmpdir(), 'matcher-'));
      await writeFile(join(folder, `0000_create_${schemaName}_${tableName}_table.sql`), await migrationSql({ schema, table }));
      const identity = { userId: randomUUID(), appId: 'platform-db-migrate-app', appVersion: '0.1.0', traceId: randomBytes(16).toString('hex') };
      await migrate(migrator, { folder, domain: schemaName, identity, extensions: [matcher.extension] });
      // Enough unrelated rows that the planner chooses the index on its own; a hex digest shares too few trigrams with
      // a word to pass the similarity threshold
      const target = drizzleSql.identifier(column);
      await run(migrator, drizzleSql`INSERT INTO ${table} (${target}) SELECT md5(i::text) FROM generate_series(1, 10000) AS i`, (row) => row);
      for (const word of stored) await run(migrator, drizzleSql`INSERT INTO ${table} (${target}) VALUES (${word})`, (row) => row);
      // The rows went in after the index, into GIN's pending list; VACUUM moves them into the index, as a build would
      await run(migrator, drizzleSql`VACUUM ANALYZE ${table}`, (row) => row);
    });

    afterAll(async () => {
      await migrator.close();
      await tenant.drop();
      await rm(folder, { recursive: true, force: true });
    });

    it('matches a word with one letter wrong', async () => {
      for (const word of stored) expect(await matches(random.misspell(word))).toContain(word);
    });

    it('does not match an unrelated word', async () => {
      expect(stored).not.toContain(unrelated);
      expect(await matches(unrelated)).toEqual([]);
    });

    it.each(['%', '_'])('treats %s as a plain character, not a wildcard', async (term) => {
      expect(await matches(term)).toEqual([]);
    });

    it('uses the index', async () => {
      const [first] = stored;
      const plan = await run(migrator, drizzleSql`EXPLAIN (FORMAT JSON) SELECT 1 FROM ${table} WHERE ${condition(random.misspell(first ?? unrelated))}`, (row) => row);
      expect(JSON.stringify(plan)).toContain(`"Index Name":"${tableName}_${column}_trgm"`);
    });
  });
}
