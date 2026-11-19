import assert from 'node:assert/strict';
import { test } from 'node:test';
import { patternString } from '../pattern-string.ts';
import { randomSource, type RandomSource } from '../random-source.ts';
import { SEEDS } from './standard-schema.unit.ts';

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];

// Each construct the subset supports, built from random parts so no case rests on one hand-picked pattern
const constructs: readonly [string, (random: RandomSource) => string][] = [
  ['a class range repeated exactly', (random) => {
    const [from, to] = [random.pick(LETTERS), random.pick(LETTERS)].sort();
    return `^[${from ?? 'a'}-${to ?? 'z'}]{${random.int(1, 6)}}$`;
  }],
  ['a negated class', (random) => `^[^${random.word(1, 4)}/~]+$`],
  ['escapes', (random) => `^\\d{${random.int(1, 4)}}-\\w+\\s?\\.\\/$`],
  ['groups and alternation', (random) => `^(?:${random.word(1)}|${random.word(1)})(${random.word(1)})?$`],
  ['open and lazy repeats', (random) => `^${random.pick(LETTERS)}{${random.int(0, 3)},}${random.pick(LETTERS)}*${random.pick(LETTERS)}+?$`],
  ['a bounded repeat of a group', (random) => {
    const min = random.int(0, 3);
    return `^(?:[0-9a-f]{2}-){${min},${min + random.int(0, 3)}}$`;
  }],
  ['a class with an escape, a literal dash and the dot', (random) => `^[A-Z\\d_-]{${random.int(1, 5)}}.$`],
];

for (const seed of SEEDS) {
  for (const [name, build] of constructs) {
    test(`a string the pattern matches: ${name} (seed ${seed})`, () => {
      const random = randomSource(seed);
      const pattern = build(random);
      const value = patternString(pattern, random);
      assert.match(value, new RegExp(pattern), `${JSON.stringify(value)} for ${pattern}`);
    });
  }
}

// Each pattern, and the words its refusal names
const outside: readonly [string, string][] = [
  ['^(?=a)a$', 'lookaround'],
  ['^(a)\\1$', '\\1'],
  ['^\\bword$', '\\b'],
  ['^(a$', 'unclosed group'],
  ['^[z-a]$', 'reversed range'],
  ['^a)$', 'unmatched'],
  ['^+a$', 'repeat with nothing before it'],
];

test('a construct outside the subset throws, naming it', () => {
  const random = randomSource(1);
  for (const [pattern, named] of outside) {
    assert.throws(() => patternString(pattern, random), (error: unknown) => error instanceof TypeError && error.message.includes(named), pattern);
  }
});
