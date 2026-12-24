import { is, SQL } from 'drizzle-orm';
import { getTableConfig, PgDialect, type PgColumn, type PgPolicyToOption, type PgTable } from 'drizzle-orm/pg-core';
import { qualifiedName } from './load-schema.ts';

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/**
 * A table as plain data, the form kept in `migrations/tables.json`. Each column and the table's other parts are
 * compared as a whole, so a change anywhere in them counts as a change.
 */
export type TableDescription = {
  readonly name: string;
  readonly columns: readonly { readonly name: string; readonly definition: Json }[];
  readonly other: Json;
};

const dialect = new PgDialect();

function sqlText(value: SQL): Json {
  const { sql, params } = dialect.sqlToQuery(value);
  return params.length === 0 ? sql : { sql, params: JSON.stringify(params) };
}

function valueText(value: unknown): Json {
  if (value === undefined) {return null;}
  if (is(value, SQL)) {return sqlText(value);}
  return JSON.stringify(value);
}

function roleNames(to: PgPolicyToOption | undefined): string[] {
  if (to === undefined) {return [];}
  if (Array.isArray(to)) {return to.flatMap((item) => roleNames(item));}
  return [typeof to === 'string' ? to : to.name];
}

function describeColumn(column: PgColumn): Json {
  const generated = column.generated;
  return {
    type: column.getSQLType(),
    notNull: column.notNull,
    primaryKey: column.primary,
    default: valueText(column.default),
    unique: column.isUnique ? (column.uniqueName ?? '') : null,
    identity: column.generatedIdentity === undefined ? null : JSON.stringify(column.generatedIdentity),
    generated: generated === undefined ? null : { type: generated.type ?? 'always', as: valueText(generated.as) },
  };
}

function byName<T extends { name: string }>(items: T[]): T[] {
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

export function describeTable(table: PgTable): TableDescription {
  const config = getTableConfig(table);
  const columns = byName(config.columns.map((column) => ({ name: column.name, definition: describeColumn(column) })));
  const other: Json = {
    rowLevelSecurity: config.enableRLS,
    primaryKeys: byName(
      config.primaryKeys.map((key) => ({ name: key.getName(), columns: key.columns.map((column) => column.name) })),
    ),
    uniques: byName(
      config.uniqueConstraints.map((unique) => ({
        name: unique.getName() ?? '',
        columns: unique.columns.map((column) => column.name),
        nullsNotDistinct: unique.nullsNotDistinct,
      })),
    ),
    foreignKeys: byName(
      config.foreignKeys.map((key) => {
        const reference = key.reference();
        return {
          name: key.getName(),
          columns: reference.columns.map((column) => column.name),
          references: qualifiedName(reference.foreignTable),
          foreignColumns: reference.foreignColumns.map((column) => column.name),
          onDelete: key.onDelete ?? null,
          onUpdate: key.onUpdate ?? null,
        };
      }),
    ),
    indexes: byName(
      config.indexes.map(({ config: index }) => ({
        name: index.name ?? '',
        unique: index.unique,
        method: index.method ?? null,
        // An index column is a named column or an SQL expression; only the column type declares `name`
        columns: index.columns.map((column) =>
          'name' in column ? (column.name ?? null) : is(column, SQL) ? sqlText(column) : null,
        ),
        where: index.where === undefined ? null : sqlText(index.where),
      })),
    ),
    checks: byName(config.checks.map((check) => ({ name: check.name, value: sqlText(check.value) }))),
    policies: byName(
      config.policies.map((policy) => ({
        name: policy.name,
        as: policy.as ?? null,
        for: policy.for ?? null,
        to: roleNames(policy.to).sort(),
        using: policy.using === undefined ? null : sqlText(policy.using),
        withCheck: policy.withCheck === undefined ? null : sqlText(policy.withCheck),
      })),
    ),
  };
  return { name: qualifiedName(table), columns, other };
}
