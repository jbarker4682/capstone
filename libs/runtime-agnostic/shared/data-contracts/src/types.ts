import type { ColumnMetadata } from './zod-schemas/metadata.ts';
import type { ToolResult } from './zod-schemas/result.ts';

/**
 * Stored values carry no numbers: readers take jsonb as text, so a decimal such as "0.10" is exported exactly as
 * stored instead of being rounded through a JavaScript number (owner decision, T038; critique R6-C9).
 */
export type AuditValue = string | null | { [key: string]: AuditValue };

/** What a form field carries of its column's metadata (the A2UI Form's `fields`): all a value check needs. */
export type FieldMetadata = Pick<ColumnMetadata, 'type' | 'values' | 'constraints'>;

/**
 * A value a message names: text, a number, or another message, formatted first, such as the column a measure's label
 * names (#328).
 */
export type MessageValue = string | number | MessageDescriptor;

/**
 * User-facing text as data: its scoped message key and the values it names. The display layer formats it in the
 * user's locale, so no layer below it writes the words (#239). `id` and `defaultMessage` are formatjs's
 * `MessageDescriptor` fields, and `values` is `formatMessage`'s second argument, so #239 formats a descriptor with no
 * wire change. Declared as a type, since a descriptor can name another and zod cannot infer a recursive type.
 */
export interface MessageDescriptor {
  /**
   * The scoped message key the display layer formats.
   * @example 'contracts.data.fields.required'
   */
  readonly id: string;

  /**
   * The `en-US` text, for keys whose messages the browser does not load yet: the chat service fills a column label's
   * from the domain's registered messages until the i18n work loads locale files (#352).
   * @example 'Amount'
   */
  readonly defaultMessage?: string | undefined;

  /**
   * The values the message names, by placeholder; a value may be another message, formatted first.
   * @example { count: 3 }
   */
  readonly values?: Readonly<Record<string, MessageValue>> | undefined;
}

/** Messages by key, each a text with `{name}` where a value goes. */
export type Messages = Readonly<Record<string, string>>;

/** What a model reads of a data result: never a row value (`resultShape`). */
export interface ResultShape {
  /**
   * When the data was read, as an ISO time with an offset.
   * @example '2026-11-04T12:00:00Z'
   */
  readonly asOf: string;

  /**
   * Each column's key and type, never its values.
   * @example [{ key: 'amount', type: 'decimal' }]
   */
  readonly columns: readonly Pick<ToolResult['columns'][number], 'key' | 'type'>[];

  /**
   * The dataset the query read.
   * @example 'expenses'
   */
  readonly dataset: string;

  /**
   * Whether the result lists rows or summarizes groups.
   * @example 'rows'
   */
  readonly kind: ToolResult['kind'];

  /**
   * The id the full result is kept under, which the chat service renders the rows from.
   * @example '3f2b8c1e-6d4a-4f7b-9c2e-1a5d8e7f9b30'
   */
  readonly resultId: string;

  /**
   * The rows in this page of the result.
   * @example 25
   */
  readonly rowCount: number;

  /**
   * Every row the query matches, across all pages.
   * @example 132
   */
  readonly totalRows: number;
}

/** What a rule needs besides the value: today's date in the owner's time zone. */
export interface RuleContext {
  /**
   * Today's date in the owner's time zone, as `YYYY-MM-DD`.
   * @example '2026-11-04'
   */
  readonly today: string;
}
