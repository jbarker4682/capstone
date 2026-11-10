import type { DatasetPlan } from './datasets.ts';
import { QueryRefusedError } from './errors.ts';

const INTEGER_KEY = /^\d{1,19}$/;
const INTEGER_TYPES: ReadonlySet<string> = new Set(['smallint', 'integer', 'bigint']);

/** A row's handle: the base64url of its primary key as text, unsigned (contracts/data-access.md "Row handle"). */
export function encodeRowRef(key: string): string {
  return Buffer.from(key).toString('base64url');
}

/**
 * The primary key a handle names, as text, or a refusal before any SQL. Only a handle this library could have issued
 * is accepted: canonical base64url, not empty, and digits for an integer key. Whether the row exists or the acting
 * user may reach it is the database's answer, not this one's.
 */
export function decodeRowRef(plan: DatasetPlan, ref: string): string {
  const key = Buffer.from(ref, 'base64url').toString('utf8');
  const integer = INTEGER_TYPES.has(plan.primaryKey.getSQLType());
  if (key === '' || encodeRowRef(key) !== ref || (integer && !INTEGER_KEY.test(key))) {
    throw new QueryRefusedError(plan.name, 'ref', 'malformed-ref', 'ref is not a row handle of this dataset');
  }
  return key;
}
