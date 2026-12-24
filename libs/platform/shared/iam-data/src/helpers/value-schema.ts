import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { createInsertSchema } from 'drizzle-zod';
import { fieldSchema, type FieldMetadata } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import { fieldOf } from './metadata.ts';
import { columnRoles, writableColumns, type ColumnInfo } from './roles.ts';
import { tableRecord } from './table.ts';

/** The values a user may write to a record table, by column key; unknown keys are refused. */
export type ValueSchema = z.ZodObject<Record<string, z.ZodType>, z.core.$strict>;

/**
 * Whether a rule or value set narrows the field beyond its type: a value set, a date, a number, or text with a length
 * or pattern. Any other field keeps drizzle-zod's insert schema, which knows more of the SQL type than the metadata
 * does (a uuid key, any JSON value for jsonb, a timestamp).
 */
function narrowed(field: FieldMetadata): boolean {
  if (field.values !== null) {return true;}
  switch (field.type) {
    case 'date':
    case 'decimal':
    case 'integer':
      return true;
    case 'text':
      return field.constraints.minLength !== null || field.constraints.maxLength !== null || field.constraints.pattern !== null;
    case 'timestamp':
      return false;
  }
}

// drizzle-zod's insert rule: a nullable column takes null, and one that is nullable or has a default may be left out
function presence(column: PgColumn, schema: z.ZodType): z.ZodType {
  const nullable = column.notNull ? schema : schema.nullable();
  return !column.notNull || column.hasDefault ? nullable.optional() : nullable;
}

/**
 * One field per listed column. A narrowed field is checked by `fieldSchema`, the browser's check of the same
 * metadata, so the server refuses a value before SQL that the database would refuse after; whether it may be null or
 * left out follows the column, which knows its default. Any other field keeps drizzle-zod's insert schema.
 */
function schemaOf(table: PgTable, columns: readonly ColumnInfo[]): ValueSchema {
  const record = tableRecord(table);
  // drizzle-zod types `shape` from the table's literal columns, which a PgTable does not carry, so fields are read by
  // key and narrowed, as `builtColumn` reads Drizzle's extra-config columns
  const inserted = new Map(Object.entries(createInsertSchema(table).shape));
  const shape: Record<string, z.ZodType> = {};
  for (const info of columns) {
    const field = fieldOf(info);
    const checked: unknown =
      field === undefined || !narrowed(field)
        ? inserted.get(info.key)
        : presence(info.column, fieldSchema({ ...field, constraints: { ...field.constraints, required: true } }));
    if (!(checked instanceof z.ZodType)) {throw new TypeError(`${record.domain.name}.${record.name}: no schema for ${info.key}`);}
    shape[info.key] = checked;
  }
  return z.strictObject(shape);
}

/**
 * The value schema of a record table (contracts/data-access.md `expenseValues`): one field per writable column. A
 * reference takes its value (`Food`), which the commands resolve to its key in SQL.
 */
export function valueSchema(table: PgTable): ValueSchema {
  return schemaOf(table, writableColumns(table));
}

// Filled from the request context by the unit of work, never by the caller
const CONTEXT_KEYS: ReadonlySet<string> = new Set(['traceId', 'spanId']);

/**
 * The values a `system-create` action takes (ADR 0070): every column the domain declared, keys and `jsonb` included,
 * except the primary key and the trace columns. The helpers' own columns (`owner_user_id`, `created_*`) are never
 * among them. A reference takes its key here, since server code writes it.
 */
export function insertSchema(table: PgTable): ValueSchema {
  const record = tableRecord(table);
  const own = columnRoles(table)
    .filter((info) => info.key in record.columns && info.key !== record.primaryKey && !CONTEXT_KEYS.has(info.key))
    // insertRow writes values as given, so a reference is checked as its key, not as the value it shows
    .map((info) => ({ ...info, value: undefined }));
  return schemaOf(table, own);
}
