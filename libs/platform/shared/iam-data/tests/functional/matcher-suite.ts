import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql as drizzleSql } from 'drizzle-orm';
import { pgSchema, text } from 'drizzle-orm/pg-core';
import { bootstrapTenant, createDatabase, migrate, run, sql, type Database } from 'platform-shared-postgres';
import { migrationSql } from 'tools-schema';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import type { Matcher } from '../../src/helpers/index.ts';

const word = z.object({ word: z.string() }).transform((row) => row.word);

/**
 * The behavior every Matcher must keep (ADR 0049), on a table of its own so the suite depends only on the Matcher:
 * a typo matches, an unrelated word does not, % and _ are plain characters, and the index serves the condition.
 */
export function matcherSuite(matcher: Matcher): void {
  describe(`matcher ${matcher.name}`, () => {
    let tenant: TestTenant;
    let migrator: Database;
    let folder: string;
    const condition = (term: string) => matcher.condition(drizzleSql.identifier('word'), term);
    const matches = (term: string) =>
      run(migrator, drizzleSql`SELECT word FROM mtch.words WHERE ${condition(term)} ORDER BY word`, (row) => word.parse(row));

    beforeAll(async () => {
      tenant = await createTestTenant({ groups: [], bootstrap: bootstrapTenant });
      const login = tenant.logins.migrator;
      if (login === undefined) throw new Error('the test tenant lacks a migrator login');
      migrator = createDatabase(login);
      // The table and the matcher's index as drizzle-kit writes them, applied by migrate(), which installs the
      // matcher's extension first (issue #140)
      const mtch = pgSchema('mtch');
      const words = mtch.table('words', { word: text('word').notNull() }, (t) => [matcher.index('words', t.word)]);
      folder = await mkdtemp(join(tmpdir(), 'matcher-'));
      await writeFile(join(folder, '0000_create_mtch_words_table.sql'), await migrationSql({ mtch, words }));
      const identity = { userId: randomUUID(), appId: 'platform-db-migrate-app', appVersion: '0.1.0', traceId: randomBytes(16).toString('hex') };
      await migrate(migrator, { folder, domain: 'mtch', identity, extensions: [matcher.extension] });
      // Enough unrelated rows that the planner chooses the index on its own; hex digests share no trigram with the words
      await migrator.execute(sql`INSERT INTO mtch.words (word) SELECT md5(i::text) FROM generate_series(1, 10000) AS i`);
      await migrator.execute(sql`INSERT INTO mtch.words (word) VALUES ('grocery'), ('rent'), ('electricity')`);
      // The rows went in after the index, into GIN's pending list; VACUUM moves them into the index, as a build would
      await migrator.execute(sql`VACUUM ANALYZE mtch.words`);
    });

    afterAll(async () => {
      await migrator.close();
      await tenant.drop();
      await rm(folder, { recursive: true, force: true });
    });

    it('matches a typo', async () => {
      expect(await matches('grocey')).toContain('grocery');
    });

    it('does not match an unrelated word', async () => {
      expect(await matches('mortgage')).toEqual([]);
    });

    it.each(['%', '_'])('treats %s as a plain character, not a wildcard', async (term) => {
      expect(await matches(term)).toEqual([]);
    });

    it('uses the index', async () => {
      const plan = await run(
        migrator,
        drizzleSql`EXPLAIN (FORMAT JSON) SELECT word FROM mtch.words WHERE ${condition('grocey')}`,
        (row) => row,
      );
      expect(JSON.stringify(plan)).toContain('"Index Name":"words_word_trgm"');
    });
  });
}
