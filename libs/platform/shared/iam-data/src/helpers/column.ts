import type { PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import type { ColumnRole, MeasureUnit } from 'runtime-agnostic-shared-data-contracts';

/**
 * What the schema cannot tell about a column (contracts/schema-dsl.md); its role, type, operators, grouping, and
 * aggregates are deduced (data-model.md "Column roles").
 */
export interface ColumnMeta {
  /** `'possible'` keeps the column's values out of logs (FR-052). */
  readonly pii?: 'possible';
  /** A measure's unit, e.g. `{ unit: 'currency', currency: 'USD' }`. */
  readonly measure?: MeasureUnit;
  /** Overrides the deduced role once, e.g. a numeric code that is a dimension, not a measure. */
  readonly role?: Exclude<ColumnRole, 'audit_time' | 'audit_user'>;
}

/** A bound on a number's value; `exclusive` makes it strict (`>` or `<`). */
export interface ValueBound {
  readonly value: string;
  readonly exclusive: boolean;
}

/**
 * Value rules: each becomes part of the column's CHECK constraint and the matching field constraint in the
 * metadata, so the database and every client enforce the same declaration.
 */
export interface ColumnRules {
  readonly minLength?: number;
  readonly maxLength?: number;
  /** Lengths count after trimming spaces at both ends; the value is stored as given. */
  readonly trim?: boolean;
  /** Number columns only (integer, decimal). A decimal string, so a money bound never passes through a JavaScript number. */
  readonly minValue?: ValueBound;
  /** Number columns only (integer, decimal). A decimal string, as `minValue`. */
  readonly maxValue?: ValueBound;
  /** A POSIX regular expression the text must match (`~`). */
  readonly pattern?: string;
  readonly oneOf?: readonly string[];
}

export interface ColumnOptions {
  readonly meta?: ColumnMeta;
  readonly rules?: ColumnRules;
  /**
   * Opts a text dimension into the matcher's index and the `like` filter (ADR 0099); a column without it gets neither.
   * `matchColumns` refuses it on any other column.
   */
  readonly searchable?: true;
}

// Keyed by the builder, so `column()` can hand back the builder itself and Drizzle's own types flow unchanged
const columnOptions = new WeakMap<PgColumnBuilderBase, ColumnOptions>();

/** A plain Drizzle column builder, named explicitly in snake_case, with its metadata and value rules. */
export function column<TBuilder extends PgColumnBuilderBase>(builder: TBuilder, options: ColumnOptions = {}): TBuilder {
  columnOptions.set(builder, options);
  return builder;
}

/** The options `column()` recorded for a builder; none for a builder used without it. */
export function optionsOf(builder: PgColumnBuilderBase): ColumnOptions {
  return columnOptions.get(builder) ?? {};
}
