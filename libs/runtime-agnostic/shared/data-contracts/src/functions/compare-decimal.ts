import { DECIMAL_REGEX } from '../constants.ts';

/** A decimal string split for comparison, with the zeros that carry no value dropped. */
interface DecimalParts {
  readonly fraction: string;
  readonly negative: boolean;
  readonly whole: string;
}

// Leading zeros of the whole part and trailing zeros of the fraction carry no value; zero is never negative
function decimalParts(value: string): DecimalParts {
  if (!DECIMAL_REGEX.test(value)) {
    throw new TypeError(`value ${value} must be a decimal string`);
  }
  const unsigned = value.startsWith('-') ? value.slice(1) : value;
  const [rawWhole = '', rawFraction = ''] = unsigned.split('.');
  const whole = rawWhole.replace(/^0+(?=\d)/, '');
  const fraction = rawFraction.replace(/0+$/, '');
  return { negative: value.startsWith('-') && (whole !== '0' || fraction !== ''), whole, fraction };
}

function compareMagnitude(a: DecimalParts, b: DecimalParts): number {
  if (a.whole.length !== b.whole.length) {
    return a.whole.length < b.whole.length ? -1 : 1;
  }
  if (a.whole !== b.whole) {
    return a.whole < b.whole ? -1 : 1;
  }
  const width = Math.max(a.fraction.length, b.fraction.length);
  const fa = a.fraction.padEnd(width, '0');
  const fb = b.fraction.padEnd(width, '0');
  if (fa === fb) {
    return 0;
  }
  return fa < fb ? -1 : 1;
}

/**
 * -1, 0, or 1 as decimal string `a` is below, equal to, or above `b`, digit by digit, so a money value is compared
 * exactly, never through a JavaScript number. Both must be decimal strings (`-?\d+(\.\d+)?`).
 */
export function compareDecimal(a: string, b: string): number {
  const pa = decimalParts(a);
  const pb = decimalParts(b);
  if (pa.negative !== pb.negative) {
    return pa.negative ? -1 : 1;
  }
  const magnitude = compareMagnitude(pa, pb);
  // Equal values give 0 itself: flipping the sign of 0 would give -0, which is not one of the promised results
  if (magnitude === 0) {
    return 0;
  }
  return pa.negative ? -magnitude : magnitude;
}
