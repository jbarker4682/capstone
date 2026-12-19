import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { QueryRefusedError } from 'platform-shared-iam-data';
import { z } from 'zod';

/** The largest page a read returns unless the caller lowers it (contracts/data-access.md `maxPageSize`). */
export const MAX_PAGE_SIZE = 200;

/** One ordering term: what to compare, which way, and the text of its value that a cursor keeps. */
export interface OrderTerm {
  readonly expr: SQL;
  readonly direction: 'asc' | 'desc';
}

export function checkPageSize(dataset: string, size: number, maxPageSize: number): void {
  if (size < 1 || size > maxPageSize) {
    throw new QueryRefusedError(dataset, 'page.size', 'page-size', `page.size must be between 1 and ${maxPageSize}`);
  }
}

/** A hash of everything that decides the rows, so a cursor is used only with the query that issued it. */
export function queryHash(kind: string, query: object): string {
  return createHash('sha256').update(JSON.stringify([kind, query])).digest('base64url');
}

const cursorBody = z.strictObject({ h: z.string(), v: z.array(z.string().nullable()) });

export function encodeCursor(hash: string, values: readonly (string | null)[]): string {
  return Buffer.from(JSON.stringify({ h: hash, v: values })).toString('base64url');
}

/** The last row's ordering values from a cursor this query issued; anything else is refused. */
export function decodeCursor(dataset: string, cursor: string, hash: string, terms: number): (string | null)[] {
  const refuse = () =>
    new QueryRefusedError(dataset, 'page.after', 'cursor', 'this page token belongs to a different query; start again without page.after');
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw refuse();
  }
  const parsed = cursorBody.safeParse(decoded);
  if (!parsed.success || parsed.data.h !== hash || parsed.data.v.length !== terms) {throw refuse();}
  return parsed.data.v;
}

// Ascending puts nulls last and descending puts them first, so "after" a null is decided explicitly
function after(term: OrderTerm, value: string | null): SQL {
  if (term.direction === 'asc') {return value === null ? sql`false` : sql`(${term.expr} > ${value} OR ${term.expr} IS NULL)`;}
  return value === null ? sql`${term.expr} IS NOT NULL` : sql`${term.expr} < ${value}`;
}

function same(term: OrderTerm, value: string | null): SQL {
  return value === null ? sql`${term.expr} IS NULL` : sql`${term.expr} = ${value}`;
}

/** Rows strictly after the cursor's row in this order: the first term past it, every earlier term equal. */
export function keysetCondition(terms: readonly OrderTerm[], values: readonly (string | null)[]): SQL {
  const branches = terms.map((term, index) => {
    const equal = terms.slice(0, index).map((earlier, position) => same(earlier, values[position] ?? null));
    return sql.join([...equal, after(term, values[index] ?? null)], sql` AND `);
  });
  return sql`(${sql.join(branches, sql` OR `)})`;
}

export function orderBy(terms: readonly OrderTerm[]): SQL[] {
  return terms.map((term) => (term.direction === 'asc' ? sql`${term.expr} ASC NULLS LAST` : sql`${term.expr} DESC NULLS FIRST`));
}
