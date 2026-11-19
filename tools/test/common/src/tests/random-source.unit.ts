import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomSource, type RandomSource } from '../random-source.ts';
import { SEEDS } from './standard-schema.unit.ts';

const draws = (random: RandomSource) => [
  random.next(),
  random.int(-50, 50),
  random.pick(['a', 'b', 'c']),
  random.bool(),
  random.key(),
  random.word(),
  random.decimal(),
  random.date(),
  random.timestamp(),
];

for (const seed of SEEDS) {
  test(`the same seed gives the same values (seed ${seed})`, () => {
    assert.deepEqual(draws(randomSource(seed)), draws(randomSource(seed)));
  });

  test(`int stays within its bounds and pick within its items (seed ${seed})`, () => {
    const random = randomSource(seed);
    const low = random.int(-1000, 1000);
    const high = low + random.int(0, 50);
    const value = random.int(low, high);
    assert.ok(Number.isInteger(value) && value >= low && value <= high, `${value} in [${low}, ${high}]`);
    const items = Array.from({ length: random.int(1, 5) }, () => random.word());
    assert.ok(items.includes(random.pick(items)));
  });

  test(`pick gives every item of a list, undefined and null included (seed ${seed})`, () => {
    const random = randomSource(seed);
    const items = [random.word(), undefined, null];
    // 60 draws from 3 items miss one with odds near 1 in 10^10, and the seed fixes the draws
    const picked = new Set(Array.from({ length: 60 }, () => random.pick(items)));
    assert.deepEqual(picked, new Set(items));
  });

  test(`key, word and misspell keep their forms (seed ${seed})`, () => {
    const random = randomSource(seed);
    assert.match(random.key(), /^[a-z][a-zA-Z0-9]{2,9}$/);
    const minLength = random.int(0, 5);
    const maxLength = minLength + random.int(0, 5);
    const word = random.word(minLength, maxLength);
    assert.match(word, /^[a-z]*$/);
    assert.ok(word.length >= minLength && word.length <= maxLength, `${word.length} in [${minLength}, ${maxLength}]`);
    const original = random.word(1);
    const misspelt = random.misspell(original);
    const changed = [...original].filter((letter, index) => misspelt[index] !== letter).length;
    assert.equal(misspelt.length, original.length);
    assert.equal(changed, 1);
  });

  test(`decimal stays within its bounds and scale (seed ${seed})`, () => {
    const random = randomSource(seed);
    const min = random.int(-100, 100);
    const max = min + random.int(0, 100);
    const scale = random.int(0, 4);
    const value = random.decimal({ min, max, scale });
    assert.match(value, /^-?\d+(\.\d+)?$/);
    assert.ok((value.split('.')[1] ?? '').length <= scale, `${value} has at most ${scale} decimals`);
    assert.ok(Number(value) >= min && Number(value) <= max, `${value} in [${min}, ${max}]`);
  });

  test(`date is a calendar day and timestamp an ISO time with an offset (seed ${seed})`, () => {
    const random = randomSource(seed);
    const date = random.date();
    assert.equal(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10), date);
    const timestamp = random.timestamp();
    assert.match(timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?(Z|[+-]\d{2}:\d{2})$/);
    assert.ok(!Number.isNaN(Date.parse(timestamp)), timestamp);
  });
}

test('int and pick refuse what they cannot draw from', () => {
  const random = randomSource(1);
  assert.throws(() => random.int(2, 1), RangeError);
  assert.throws(() => random.pick([]), RangeError);
  assert.throws(() => random.misspell(''), RangeError);
});
