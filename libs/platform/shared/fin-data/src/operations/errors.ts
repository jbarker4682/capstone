/** Why a query was refused; a fixed code, so callers can react without parsing the message. */
export type RefusalReason =
  | 'malformed-query'
  | 'unknown-dataset'
  | 'unknown-column'
  | 'operator-not-allowed'
  | 'malformed-value'
  | 'not-groupable'
  | 'part-required'
  | 'part-not-allowed'
  | 'duplicate'
  | 'aggregate-not-allowed'
  | 'unknown-measure'
  | 'page-size'
  | 'cursor'
  | 'malformed-ref'
  | 'no-values'
  | 'after-today';

/**
 * A query the metadata does not allow, raised before any SQL (contracts/data-access.md). The message says what was
 * wrong and what is allowed, by column key and operator name only; it never repeats a value the caller sent, which
 * may be personal (FR-052).
 */
export class QueryRefusedError extends Error {
  readonly dataset: string;
  /**
   * Where in the query or command, e.g. `filters[0]`, `sort[1]`, `groupBy[0]`, `measures[0]`, `page.size`,
   * `page.after`, `ref`, `values.amount`.
   */
  readonly field: string;
  readonly reason: RefusalReason;
  /** The allowed column keys, operators, parts, or functions, when naming them helps. */
  readonly allowed: readonly string[];

  constructor(dataset: string, field: string, reason: RefusalReason, detail: string, allowed: readonly string[] = []) {
    super(`${dataset}: ${detail}${allowed.length === 0 ? '' : `; allowed: ${allowed.join(', ')}`}`);
    this.name = 'QueryRefusedError';
    this.dataset = dataset;
    this.field = field;
    this.reason = reason;
    this.allowed = allowed;
  }
}

/**
 * A command named a row the acting user cannot change: unknown, another user's (row-level security hides it), or
 * soft-deleted. One error for all three, so a caller cannot tell whether another user's row exists.
 */
export class NotFoundError extends Error {
  readonly dataset: string;

  constructor(dataset: string) {
    super(`${dataset}: no such row`);
    this.name = 'NotFoundError';
    this.dataset = dataset;
  }
}
