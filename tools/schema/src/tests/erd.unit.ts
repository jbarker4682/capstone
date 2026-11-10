import { bigint, numeric, pgSchema, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { renderErd } from '../erd.ts';

const iam = pgSchema('iam');
const users = iam.table('users', { id: uuid('id').primaryKey() });
const fin = pgSchema('fin');
const categories = fin.table('categories', { id: text('id').primaryKey(), position: smallint('position') });
const expenses = fin.table('expenses', {
  id: bigint('id', { mode: 'bigint' }).primaryKey(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  categoryId: text('category_id')
    .notNull()
    .references(() => categories.id),
  ownerUserId: uuid('owner_user_id').references(() => users.id),
});

function lines(text: string): string[] {
  return text.split('\n');
}

describe('renderErd', () => {
  const erd = renderErd([categories, expenses]);

  it('writes one entity per table with typed, keyed columns', () => {
    expect(lines(erd)).toEqual(
      expect.arrayContaining([
        '  fin_expenses["fin.expenses"] {',
        '    bigint id PK',
        '    numeric(12,2) amount',
        '    timestamp_with_time_zone created_at',
        '    text category_id FK',
        '    uuid owner_user_id FK',
        '  fin_categories["fin.categories"] {',
      ]),
    );
  });

  it('marks a required reference as one-to-many and an optional one as zero-or-one-to-many', () => {
    expect(lines(erd)).toEqual(
      expect.arrayContaining([
        '  fin_categories ||--o{ fin_expenses : "category_id"',
        '  iam_users |o--o{ fin_expenses : "owner_user_id"',
      ]),
    );
  });

  it('shows a table from another domain as an entity without columns', () => {
    expect(erd).toContain('  iam_users["iam.users"] {\n  }');
  });

  it('is a Mermaid block titled with the domain', () => {
    expect(lines(erd)[0]).toBe('# ERD: fin');
    expect(erd).toContain('```mermaid\nerDiagram\n');
  });

  it('gives the same text whatever order the tables come in', () => {
    expect(renderErd([expenses, categories])).toBe(erd);
  });
});
