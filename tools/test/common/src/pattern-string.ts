import type { RandomSource } from './random-source.ts';

// A regular expression as a tree: an alternation of sequences, each item a character set or a group, repeated
type Term = { readonly kind: 'set'; readonly chars: readonly string[] } | { readonly kind: 'group'; readonly options: Sequence[] };
type Item = { readonly term: Term; readonly min: number; readonly max: number };
type Sequence = readonly Item[];

const PRINTABLE = Array.from({ length: 0x7e - 0x20 + 1 }, (_, index) => String.fromCharCode(0x20 + index));
const DIGITS = [...'0123456789'];
const WORD = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'];
// A letter or digit after a backslash is a class or a special escape; only \d, \w and \s are known
const ESCAPE_NAMES = new Set([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789']);
const NAMED_ESCAPES: Readonly<Record<string, readonly string[]>> = { d: DIGITS, w: WORD, s: [' '] };
// `*` and `+` have no upper bound; a few extra repeats are enough to vary the strings
const UNBOUNDED_EXTRA = 4;

function parse(pattern: string): Sequence[] {
  let at = 0;
  function fail(what: string): never {
    throw new TypeError(`generate: the pattern ${JSON.stringify(pattern)} uses ${what} at ${at}, which generate does not support`);
  }
  const peek = (): string | undefined => pattern[at];
  const take = (what: string): string => pattern[at++] ?? fail(`${what} with nothing after it`);

  function escape(): readonly string[] {
    const name = take('a backslash');
    if (!ESCAPE_NAMES.has(name)) {return [name];}
    return NAMED_ESCAPES[name] ?? fail(`the escape \\${name}`);
  }

  function charClass(): readonly string[] {
    const negated = peek() === '^';
    if (negated) {at += 1;}
    const members = new Set<string>();
    while (peek() !== ']') {
      const first = take('a character class');
      const chars = first === '\\' ? escape() : [first];
      const [single] = chars;
      // A range is one character, `-`, and one character that is not the class's end
      if (chars.length === 1 && single !== undefined && peek() === '-' && pattern[at + 1] !== undefined && pattern[at + 1] !== ']') {
        at += 1;
        const last = take('a range');
        const ends = last === '\\' ? escape() : [last];
        const [end] = ends;
        if (ends.length !== 1 || end === undefined) {fail('a range that ends in a class escape');}
        const [from, to] = [single.charCodeAt(0), end.charCodeAt(0)];
        if (to < from) {fail('a reversed range');}
        for (let code = from; code <= to; code += 1) {members.add(String.fromCharCode(code));}
        continue;
      }
      for (const char of chars) {members.add(char);}
    }
    at += 1;
    const chosen = negated ? PRINTABLE.filter((char) => !members.has(char)) : [...members];
    return chosen.length > 0 ? chosen : fail('a class no printable character fits');
  }

  function count(): number {
    let digits = '';
    while (DIGITS.includes(peek() ?? '')) {digits += take('a count');}
    return digits === '' ? fail('a repeat count that is not a number') : Number(digits);
  }

  function quantifier(): { min: number; max: number } {
    const next = peek();
    let bounds = { min: 1, max: 1 };
    if (next === '*') {bounds = { min: 0, max: UNBOUNDED_EXTRA };}
    else if (next === '+') {bounds = { min: 1, max: 1 + UNBOUNDED_EXTRA };}
    else if (next === '?') {bounds = { min: 0, max: 1 };}
    else if (next !== '{') {return bounds;}
    at += 1;
    if (next === '{') {
      const min = count();
      let max = min;
      if (peek() === ',') {
        at += 1;
        max = peek() === '}' ? min + UNBOUNDED_EXTRA : count();
      }
      if (take('a repeat') !== '}') {fail('an unclosed repeat');}
      if (max < min) {fail('a repeat whose maximum is below its minimum');}
      bounds = { min, max };
    }
    // A lazy repeat matches the same strings
    if (peek() === '?') {at += 1;}
    return bounds;
  }

  function atom(): Term | undefined {
    const char = take('an atom');
    // Anchors: the generated string is the whole match, so they hold wherever the pattern puts them at its ends
    if (char === '^' || char === '$') {return undefined;}
    if (char === '(') {
      if (pattern.startsWith('?:', at)) {at += 2;}
      else if (peek() === '?') {fail('a lookaround or named group');}
      const options = alternation();
      if (peek() !== ')') {fail('an unclosed group');}
      at += 1;
      return { kind: 'group', options };
    }
    if (char === '[') {return { kind: 'set', chars: charClass() };}
    if (char === '.') {return { kind: 'set', chars: PRINTABLE };}
    if (char === '\\') {return { kind: 'set', chars: escape() };}
    if ('*+?{'.includes(char)) {fail('a repeat with nothing before it');}
    return { kind: 'set', chars: [char] };
  }

  function sequence(): Sequence {
    const items: Item[] = [];
    while (at < pattern.length && peek() !== '|' && peek() !== ')') {
      const term = atom();
      if (term !== undefined) {items.push({ term, ...quantifier() });}
    }
    return items;
  }

  function alternation(): Sequence[] {
    const options = [sequence()];
    while (peek() === '|') {
      at += 1;
      options.push(sequence());
    }
    return options;
  }

  const tree = alternation();
  if (at < pattern.length) {fail('an unmatched ")"');}
  return tree;
}

function sequenceString(sequence: Sequence, random: RandomSource): string {
  return sequence
    .map(({ term, min, max }) => Array.from({ length: random.int(min, max) }, () => termString(term, random)).join(''))
    .join('');
}

function termString(term: Term, random: RandomSource): string {
  return term.kind === 'set' ? random.pick(term.chars) : sequenceString(random.pick(term.options), random);
}

/**
 * A string the pattern matches, for the subset of regular expressions JSON Schema patterns use: literals, `.`,
 * classes with ranges and negation, `\d`, `\w` and `\s`, groups, alternation, repeats, and anchors at the ends.
 * Anything else throws, naming the construct, so no caller gets a string the pattern was only guessed to match.
 */
export function patternString(pattern: string, random: RandomSource): string {
  return sequenceString(random.pick(parse(pattern)), random);
}
