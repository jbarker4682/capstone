/**
 * Seeded random values for generated test data. The same seed always gives the same values, so a failing generated
 * case is replayed from the seed in its test name. Nothing here knows a shape of ours: shapes come from the schema a
 * test hands to `generate`.
 */
export interface RandomSource {
  readonly seed: number;
  /** A number in [0, 1). */
  next(): number;
  /** An integer in [min, max], both included. */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  bool(): boolean;
  /** A key that fits `^[a-z][a-zA-Z0-9]*$`, 3 to 10 characters. */
  key(): string;
  /** Lower-case letters, `minLength` to `maxLength` long. */
  word(minLength?: number, maxLength?: number): string;
  /** The word with one letter replaced by another, so it is close to the word but never equal to it. */
  misspell(word: string): string;
  /** A decimal string between `min` and `max`, with up to `scale` digits after the point. */
  decimal(options?: { readonly scale?: number; readonly min?: number; readonly max?: number }): string;
  /** A calendar date `YYYY-MM-DD` from 2000 to 2099. */
  date(): string;
  /** An ISO 8601 time with an offset (`Z` or `+hh:mm`). */
  timestamp(): string;
}

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const KEY_CHARS = `${LOWER}ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789`;

// The seed is mixed first (murmur3's 32-bit finalizer), since mulberry32's first draws from small consecutive seeds
// are alike, and tests run over seeds 1, 2, 3 and on
function mixed(seed: number): number {
  let hash = seed >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

// mulberry32: a small, fast 32-bit generator; good enough for test data, not for anything secret
function mulberry32(seed: number): () => number {
  let state = mixed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (value: number, width = 2) => String(Math.abs(value)).padStart(width, '0');

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function randomSource(seed: number): RandomSource {
  const next = mulberry32(seed);
  const int = (min: number, max: number) => {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {throw new RangeError(`int needs whole bounds with min <= max, got ${min} and ${max}`);}
    return min + Math.floor(next() * (max - min + 1));
  };
  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {throw new RangeError('pick needs at least one item');}
    const index = int(0, items.length - 1);
    // reduce with no start value returns an item, so a list holding undefined gives it like any other value
    return items.reduce((chosen, item, at) => (at === index ? item : chosen));
  };
  const chars = (alphabet: string, length: number) => Array.from({ length }, () => pick([...alphabet])).join('');
  const date = () => {
    const year = int(2000, 2099);
    const month = int(1, 12);
    return `${year}-${pad(month)}-${pad(int(1, daysIn(year, month)))}`;
  };
  return {
    seed,
    next,
    int,
    pick,
    bool: () => next() < 0.5,
    key: () => pick([...LOWER]) + chars(KEY_CHARS, int(2, 9)),
    word: (minLength = 3, maxLength = Math.max(minLength, 10)) => chars(LOWER, int(minLength, maxLength)),
    misspell: (word) => {
      if (word.length === 0) {throw new RangeError('misspell needs a word of at least one letter');}
      const at = int(0, word.length - 1);
      const replacement = pick([...LOWER].filter((letter) => letter !== word[at]));
      return word.slice(0, at) + replacement + word.slice(at + 1);
    },
    decimal: ({ scale = 2, min = 0, max = 1000 } = {}) => {
      const whole = int(Math.ceil(min), Math.floor(max));
      // A fraction would pass max at the top bound, or pass min at a negative bottom bound
      const digits = whole === Math.floor(max) || (whole < 0 && whole === Math.ceil(min)) ? 0 : int(0, scale);
      const fraction = digits === 0 ? '' : `.${chars('0123456789', digits)}`;
      return `${whole}${fraction}`;
    },
    date,
    timestamp: () => {
      const time = `${pad(int(0, 23))}:${pad(int(0, 59))}:${pad(int(0, 59))}`;
      const millis = next() < 0.5 ? '' : `.${pad(int(0, 999), 3)}`;
      const offset = next() < 0.5 ? 'Z' : `${pick(['+', '-'])}${pad(int(0, 12))}:${pick(['00', '30'])}`;
      return `${date()}T${time}${millis}${offset}`;
    },
  };
}
