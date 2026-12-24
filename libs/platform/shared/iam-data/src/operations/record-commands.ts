import { getTableName, sql, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { run, type Queryable } from 'platform-shared-postgres';
import { fieldMessageKeys, fieldMessages, fieldRefusal, formatDefault } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import type { ValueSchema } from '../helpers/index.ts';
import type { DatasetPlan, WritableColumn } from './datasets.ts';
import { NotFoundError, QueryRefusedError } from './errors.ts';
import { rowByKey, type DatasetRow } from './row-by-key.ts';

/** Checked values by column key; a reference holds its value (`Food`), not its key. */
export type RecordValues = Readonly<Record<string, unknown>>;

const keyRow = z.object({ k: z.string() });

/** What a refusal names: the dataset or table, the keys a caller may write, and a column's listed values. */
interface ValueTarget {
  readonly name: string;
  readonly keys: readonly string[];
  readonly allowed: (key: string) => readonly string[];
}

const FIELDS = fieldMessageKeys.Contracts.Data.Fields;

// The model and the logs read the English detail; a user reads the descriptor. A fieldSchema issue carries its own;
// another schema's (drizzle-zod's, for a field no rule narrows) gets the sanitized one, never the library's words
function refusal(target: ValueTarget, issue: z.core.$ZodIssue, input: unknown): QueryRefusedError {
  if (issue.code === 'unrecognized_keys') {
    const key = issue.keys[0] ?? 'values';
    const notTaken = { id: FIELDS.Unknown };
    return new QueryRefusedError(target.name, `values.${key}`, 'unknown-column', `${key} is not a column a user can write`, target.keys, notTaken);
  }
  const [first] = issue.path;
  if (first === undefined) {return new QueryRefusedError(target.name, 'values', 'malformed-value', 'values must be an object of column values');}
  const key = String(first);
  const missing = typeof input === 'object' && input !== null && !(key in input);
  const descriptor = fieldRefusal(issue) ?? { id: missing ? FIELDS.Required : FIELDS.Invalid };
  const detail = missing ? formatDefault({ id: FIELDS.Required }, fieldMessages) : issue.message;
  return new QueryRefusedError(target.name, `values.${key}`, 'malformed-value', `${key} ${detail}`, target.allowed(key), descriptor);
}

function checked(target: ValueTarget, schema: z.ZodType<RecordValues>, input: unknown): RecordValues {
  const parsed = schema.safeParse(input);
  if (parsed.success) {return parsed.data;}
  const [issue] = parsed.error.issues;
  throw issue === undefined ? new QueryRefusedError(target.name, 'values', 'malformed-value', 'values were refused') : refusal(target, issue, input);
}

/**
 * The values as the schema checks them, or a refusal naming the first field that fails, before any SQL. The
 * refusal names the column and the rule, never the value, which may be personal (FR-052).
 */
export function checkedValues(plan: DatasetPlan, schema: z.ZodType<RecordValues>, input: unknown): RecordValues {
  const target = { name: plan.name, keys: [...plan.writable.keys()], allowed: (key: string) => plan.columns.get(key)?.meta.values ?? [] };
  return checked(target, schema, input);
}

/**
 * The values a `system-create` action inserts, checked by the table's insert schema (`insertSchema`), with the same
 * refusals as `checkedValues`; such a table has no dataset plan.
 */
export function checkedInsertValues(table: PgTable, schema: ValueSchema, input: unknown): RecordValues {
  return checked({ name: getTableName(table), keys: Object.keys(schema.shape), allowed: () => [] }, schema, input);
}

// A reference's value becomes its key in SQL, among the referenced table's live rows
function valueExpr(column: WritableColumn, value: unknown): SQL {
  const reference = column.reference;
  if (reference === undefined) {return sql`${value}`;}
  const live = reference.deletedAt === undefined ? sql`` : sql` AND ${reference.deletedAt} IS NULL`;
  return sql`(SELECT ${reference.key} FROM ${reference.table} WHERE ${reference.value} = ${value}${live})`;
}

/** The writable columns given a value, in table order. */
function given(plan: DatasetPlan, values: RecordValues): WritableColumn[] {
  return [...plan.writable.values()].filter((column) => values[column.key] !== undefined);
}

async function changedKey(tx: Queryable, plan: DatasetPlan, statement: SQL): Promise<string> {
  const [changed] = await run(tx, statement, (row) => keyRow.parse(row));
  if (changed === undefined) {throw new NotFoundError(plan.name);}
  return changed.k;
}

async function storedRow(tx: Queryable, plan: DatasetPlan, key: string): Promise<DatasetRow> {
  const row = await rowByKey(tx, plan, key);
  if (row === undefined) {throw new NotFoundError(plan.name);}
  return row;
}

/** The live-row condition every command adds: this key, and not soft-deleted. */
function liveRow(plan: DatasetPlan, key: string): SQL {
  return plan.deletedAt === undefined
    ? sql`${plan.primaryKey} = ${key}`
    : sql`${plan.primaryKey} = ${key} AND ${plan.deletedAt} IS NULL`;
}

/**
 * Inserts checked values and returns the stored row. The database fills the row owner and identity columns from the
 * request context; row-level security refuses a row for anyone but the acting user.
 */
export async function addRecord(tx: Queryable, plan: DatasetPlan, values: RecordValues): Promise<DatasetRow> {
  const columns = given(plan, values);
  const names = sql.join(columns.map((column) => sql.identifier(column.column.name)), sql`, `);
  const exprs = sql.join(columns.map((column) => valueExpr(column, values[column.key])), sql`, `);
  const key = await changedKey(tx, plan, sql`INSERT INTO ${plan.table} (${names}) VALUES (${exprs}) RETURNING ${plan.primaryKey}::text AS k`);
  return storedRow(tx, plan, key);
}

/** Changes the given writable columns of a live row the acting user may change, and returns the row. */
export async function updateRecord(tx: Queryable, plan: DatasetPlan, key: string, values: RecordValues): Promise<DatasetRow> {
  const columns = given(plan, values);
  const set = sql.join(columns.map((column) => sql`${sql.identifier(column.column.name)} = ${valueExpr(column, values[column.key])}`), sql`, `);
  await changedKey(tx, plan, sql`UPDATE ${plan.table} SET ${set} WHERE ${liveRow(plan, key)} RETURNING ${plan.primaryKey}::text AS k`);
  return storedRow(tx, plan, key);
}

/** Sets only `deleted_at` of a live row; the soft-delete trigger fills the time and the other deleted columns. */
export async function softDeleteRecord(tx: Queryable, plan: DatasetPlan, key: string): Promise<void> {
  if (plan.deletedAt === undefined) {throw new TypeError(`${plan.name} has no soft delete`);}
  const set = sql`${sql.identifier(plan.deletedAt.name)} = now()`;
  await changedKey(tx, plan, sql`UPDATE ${plan.table} SET ${set} WHERE ${liveRow(plan, key)} RETURNING ${plan.primaryKey}::text AS k`);
}
