import type { ColumnRules } from './column.ts';

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** A SQL string literal, for values from schema code in DDL and seed statements, which take no parameters. */
export function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function length(value: number, rule: string): number {
  if (!Number.isInteger(value) || value < 0) throw new TypeError(`${rule} must be a whole number of 0 or more`);
  return value;
}

function decimal(value: string, rule: string): string {
  if (!DECIMAL.test(value)) throw new TypeError(`${rule} ${value} must be a decimal string`);
  return value;
}

/**
 * The CHECK expression for a column's rules, or undefined when it has none. Rule values are schema code, never
 * caller input; they are still checked and quoted, since a DDL statement takes no parameters.
 */
export function ruleCheck(columnName: string, rules: ColumnRules | undefined): string | undefined {
  if (rules === undefined) return undefined;
  const name = `"${columnName}"`;
  const measured = rules.trim === true ? `char_length(btrim(${name}))` : `char_length(${name})`;
  const clauses: string[] = [];
  const { minLength, maxLength, minValue, maxValue, pattern, oneOf } = rules;
  if (minLength !== undefined && maxLength !== undefined) {
    clauses.push(`${measured} BETWEEN ${length(minLength, 'minLength')} AND ${length(maxLength, 'maxLength')}`);
  } else if (minLength !== undefined) {
    clauses.push(`${measured} >= ${length(minLength, 'minLength')}`);
  } else if (maxLength !== undefined) {
    clauses.push(`${measured} <= ${length(maxLength, 'maxLength')}`);
  }
  if (minValue !== undefined) clauses.push(`${name} ${minValue.exclusive ? '>' : '>='} ${decimal(minValue.value, 'minValue')}`);
  if (maxValue !== undefined) clauses.push(`${name} ${maxValue.exclusive ? '<' : '<='} ${decimal(maxValue.value, 'maxValue')}`);
  if (pattern !== undefined) clauses.push(`${name} ~ ${literal(pattern)}`);
  if (oneOf !== undefined) {
    if (oneOf.length === 0) throw new TypeError('oneOf needs at least one value');
    clauses.push(`${name} IN (${oneOf.map(literal).join(', ')})`);
  }
  return clauses.length === 0 ? undefined : clauses.join(' AND ');
}

/** The value pattern of a `numeric(precision, scale)` column, as a form needs it; negative only when allowed. */
export function numericPattern(precision: number, scale: number, rules: ColumnRules | undefined): string {
  const sign = rules?.minValue !== undefined && !rules.minValue.value.startsWith('-') ? '' : '-?';
  const whole = precision - scale;
  return scale === 0 ? `^${sign}\\d{1,${precision}}$` : `^${sign}\\d{1,${whole}}(\\.\\d{1,${scale}})?$`;
}

interface DecimalParts {
  readonly negative: boolean;
  readonly whole: string;
  readonly fraction: string;
}

// Leading zeros of the whole part and trailing zeros of the fraction carry no value; zero is never negative
function decimalParts(value: string): DecimalParts {
  const unsigned = value.startsWith('-') ? value.slice(1) : value;
  const [rawWhole = '', rawFraction = ''] = unsigned.split('.');
  const whole = rawWhole.replace(/^0+(?=\d)/, '');
  const fraction = rawFraction.replace(/0+$/, '');
  return { negative: value.startsWith('-') && (whole !== '0' || fraction !== ''), whole, fraction };
}

function compareMagnitude(a: DecimalParts, b: DecimalParts): number {
  if (a.whole.length !== b.whole.length) return a.whole.length < b.whole.length ? -1 : 1;
  if (a.whole !== b.whole) return a.whole < b.whole ? -1 : 1;
  const width = Math.max(a.fraction.length, b.fraction.length);
  const fa = a.fraction.padEnd(width, '0');
  const fb = b.fraction.padEnd(width, '0');
  return fa === fb ? 0 : fa < fb ? -1 : 1;
}

/**
 * -1, 0, or 1 as decimal string `a` is below, equal to, or above `b`, digit by digit, so a money value is compared
 * exactly, never through a JavaScript number. Both must be decimal strings (`-?\d+(\.\d+)?`).
 */
export function compareDecimal(a: string, b: string): number {
  const pa = decimalParts(decimal(a, 'value'));
  const pb = decimalParts(decimal(b, 'value'));
  if (pa.negative !== pb.negative) return pa.negative ? -1 : 1;
  const magnitude = compareMagnitude(pa, pb);
  return pa.negative ? -magnitude : magnitude;
}
