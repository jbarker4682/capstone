import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate } from '../generate.ts';
import { randomSource } from '../random-source.ts';
import { SEEDS, standardSchema, type JsonSchema } from './standard-schema.unit.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown): Record<string, unknown> {
  assert.ok(isRecord(value), `${JSON.stringify(value)} is an object`);
  return value;
}

function list(value: unknown): readonly unknown[] {
  assert.ok(Array.isArray(value), `${JSON.stringify(value)} is a list`);
  const items: readonly unknown[] = value;
  return items;
}

const fromSchema = (jsonSchema: JsonSchema, seed: number) => generate(standardSchema(jsonSchema), { seed });

for (const seed of SEEDS) {
  test(`strings keep their length bounds, pattern and format (seed ${seed})`, () => {
    const random = randomSource(seed);
    const minLength = random.int(0, 20);
    const maxLength = minLength + random.int(0, 20);
    const text = fromSchema({ type: 'string', minLength, maxLength }, seed);
    assert.ok(typeof text === 'string' && text.length >= minLength && text.length <= maxLength, `${JSON.stringify(text)} in [${minLength}, ${maxLength}]`);
    const pattern = `^[${random.pick(['a-f', 'A-Z', '0-9'])}]{${random.int(1, 8)}}$`;
    assert.match(String(fromSchema({ type: 'string', pattern }, seed)), new RegExp(pattern));
    const date = String(fromSchema({ type: 'string', format: 'date' }, seed));
    assert.equal(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10), date);
    assert.ok(!Number.isNaN(Date.parse(String(fromSchema({ type: 'string', format: 'date-time' }, seed)))));
    assert.match(String(fromSchema({ type: 'string', format: 'uuid' }, seed)), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test(`numbers keep their inclusive and exclusive bounds (seed ${seed})`, () => {
    const random = randomSource(seed);
    const minimum = random.int(-500, 500);
    const maximum = minimum + random.int(2, 50);
    const whole = fromSchema({ type: 'integer', minimum, maximum }, seed);
    assert.ok(Number.isInteger(whole) && Number(whole) >= minimum && Number(whole) <= maximum, `${String(whole)} in [${minimum}, ${maximum}]`);
    const strict = fromSchema({ type: 'integer', exclusiveMinimum: minimum, exclusiveMaximum: maximum }, seed);
    assert.ok(Number(strict) > minimum && Number(strict) < maximum, `${String(strict)} in (${minimum}, ${maximum})`);
    const number = fromSchema({ type: 'number', minimum, exclusiveMaximum: maximum }, seed);
    assert.ok(typeof number === 'number' && number >= minimum && number < maximum, `${String(number)} in [${minimum}, ${maximum})`);
    const open = fromSchema({ type: 'integer', minimum }, seed);
    assert.ok(Number(open) >= minimum, `${String(open)} >= ${minimum}`);
  });

  test(`const, enum and unions give one of their values (seed ${seed})`, () => {
    const random = randomSource(seed);
    const word = random.word();
    assert.equal(fromSchema({ const: word }, seed), word);
    const choices = Array.from({ length: random.int(1, 6) }, () => random.word());
    assert.ok(choices.includes(String(fromSchema({ type: 'string', enum: choices }, seed))));
    for (const combinator of ['anyOf', 'oneOf']) {
      const value = fromSchema({ [combinator]: [{ type: 'string', const: word }, { type: 'null' }, { type: 'boolean' }] }, seed);
      assert.ok(value === word || value === null || typeof value === 'boolean', `${JSON.stringify(value)} fits one ${combinator} branch`);
    }
  });

  test(`arrays keep their size bounds and item schema (seed ${seed})`, () => {
    const random = randomSource(seed);
    const minItems = random.int(0, 4);
    const maxItems = minItems + random.int(0, 4);
    const items = list(fromSchema({ type: 'array', minItems, maxItems, items: { type: 'boolean' } }, seed));
    assert.ok(items.length >= minItems && items.length <= maxItems, `${items.length} in [${minItems}, ${maxItems}]`);
    assert.ok(items.every((item) => typeof item === 'boolean'));
  });

  test(`objects have their required properties, no others when closed, and record keys that fit (seed ${seed})`, () => {
    const random = randomSource(seed);
    const [required, optional] = [random.key(), `${random.key()}Optional`];
    const closed = record(
      fromSchema({ type: 'object', properties: { [required]: { type: 'integer' }, [optional]: { type: 'null' } }, required: [required], additionalProperties: false }, seed),
    );
    assert.ok(Number.isInteger(closed[required]));
    assert.ok(Object.keys(closed).every((key) => key === required || key === optional), Object.keys(closed).join());
    const keyPattern = `^[a-z]{${random.int(1, 4)}}$`;
    const map = record(fromSchema({ type: 'object', propertyNames: { type: 'string', pattern: keyPattern }, additionalProperties: { type: 'boolean' } }, seed));
    assert.ok(Object.entries(map).every(([key, value]) => new RegExp(keyPattern).test(key) && typeof value === 'boolean'), JSON.stringify(map));
  });

  test(`a local $ref resolves to its $defs entry (seed ${seed})`, () => {
    const word = randomSource(seed).word();
    const value = record(fromSchema({ type: 'object', properties: { item: { $ref: '#/$defs/item' } }, required: ['item'], $defs: { item: { const: word } } }, seed));
    assert.equal(value['item'], word);
  });

  test(`the same seed gives the same value (seed ${seed})`, () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { list: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'integer' }] } }, flag: { type: 'boolean' } },
      required: ['list'],
    };
    assert.deepEqual(fromSchema(schema, seed), fromSchema(schema, seed));
  });

  test(`an override supplies the value at its pointer, with * for any index (seed ${seed})`, () => {
    const word = randomSource(seed).word();
    const value = record(
      generate(
        standardSchema({
          type: 'object',
          properties: { rows: { type: 'array', minItems: 1, items: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } } },
          required: ['rows'],
        }),
        { seed, overrides: { '/rows/*/id': () => word } },
      ),
    );
    assert.ok(list(value['rows']).every((row) => record(row)['id'] === word));
  });

  test(`a candidate the schema refuses is drawn again (seed ${seed})`, () => {
    // A rule JSON Schema does not state, such as a refinement: only even numbers
    const even = generate(standardSchema({ type: 'integer', minimum: 0, maximum: 100 }, (value) => Number(value) % 2 === 0), { seed });
    assert.equal(Number(even) % 2, 0);
  });
}

test('the value returned is the schema’s validated output', () => {
  const schema = standardSchema({ type: 'integer', minimum: 1, maximum: 5 });
  const transforming = { '~standard': { ...schema['~standard'], validate: (value: unknown) => ({ value: { wrapped: value } }) } };
  assert.ok(isRecord(generate(transforming, { seed: 1 })));
});

test('a schema that accepts nothing throws with its seed', () => {
  assert.throws(() => generate(standardSchema({ type: 'string' }, () => false), { seed: 7 }), (error: unknown) => error instanceof Error && error.message.includes('seed 7'));
});

test('an unsupported keyword throws with its pointer', () => {
  const schema = standardSchema({ type: 'object', properties: { inner: { type: 'string', not: { const: '' } } }, required: ['inner'] });
  assert.throws(() => generate(schema, { seed: 1 }), (error: unknown) => error instanceof TypeError && error.message.includes('/inner') && error.message.includes('"not"'));
});

test('a value that is not a Standard Schema, or validates asynchronously, is refused', () => {
  assert.throws(() => generate({}, { seed: 1 }), TypeError);
  const schema = standardSchema({ type: 'null' });
  const asynchronous = { '~standard': { ...schema['~standard'], validate: (value: unknown) => Promise.resolve({ value }) } };
  assert.throws(() => generate(asynchronous, { seed: 1 }), (error: unknown) => error instanceof TypeError && error.message.includes('asynchronously'));
});
