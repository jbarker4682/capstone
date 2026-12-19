// Module-private, so only `sql` can make a value with this key: a look-alike object fails both the
// type check and `isSqlStatement` (FR-005)
const brand: unique symbol = Symbol('SqlStatement');

/** A parameterized statement. Only `sql` creates one, so caller input can never become SQL text (FR-005). */
export interface SqlStatement {
  readonly text: string;
  readonly values: readonly unknown[];
  readonly [brand]: true;
}

/** Tagged template: each `${value}` becomes a `$n` parameter. */
export function sql(strings: TemplateStringsArray, ...values: unknown[]): SqlStatement {
  values.forEach((value, index) => {
    if (value === undefined) {throw new TypeError(`sql value ${index + 1} is undefined; use null for SQL NULL`);}
  });
  const text = strings.reduce((built, part, index) => `${built}$${index}${part}`);
  return Object.freeze({ text, values: Object.freeze([...values]), [brand]: true as const });
}

/**
 * A migration file's SQL, run as written. Internal: not exported from `index.ts`, so consumers still build every
 * statement with `sql` (FR-005). No values, so the driver uses the simple protocol, which runs several statements.
 */
export function fileStatement(text: string): SqlStatement {
  return Object.freeze({ text, values: Object.freeze([]), [brand]: true as const });
}

/**
 * SQL the library built itself, with its parameters: a Drizzle query `run` compiled, or bootstrap DDL made from
 * checked, quoted names. Internal, like `fileStatement`.
 */
export function compiledStatement(text: string, values: readonly unknown[]): SqlStatement {
  return Object.freeze({ text, values: Object.freeze([...values]), [brand]: true as const });
}

export function isSqlStatement(value: unknown): value is SqlStatement {
  return typeof value === 'object' && value !== null && brand in value && value[brand] === true;
}

class JsonValue {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

function strictValue(_key: string, value: unknown): unknown {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    throw new TypeError(`json() cannot store a value of type ${typeof value}`);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`json() cannot store ${String(value)}`);
  }
  return value;
}

/**
 * Marks a value to be sent as JSON (for `jsonb` columns), so arrays and objects are not turned into SQL arrays.
 * Serialized now, so later changes to the value are not stored; throws for anything JSON would drop or change.
 */
export function json(value: unknown): unknown {
  // JSON.stringify itself throws for bigint and cycles; the replacer catches what it would silently drop
  return new JsonValue(JSON.stringify(value, strictValue));
}

/** The value to send to the driver: JSON text for a `json()` marker, otherwise the value itself. */
export function toJsonParameter(value: unknown): unknown {
  return value instanceof JsonValue ? value.text : value;
}
