import type { PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import {
  buildersOf,
  columnOf,
  columnSpec,
  generatedDomain,
  generatedNames,
  SEEDS,
  validValue,
  validValues,
  type ColumnSpec,
} from '../../../tests/functional/support/generated-domain.ts';
import { column, insertSchema, jsonb, lookup, table, text, uuid, valueSchema } from '../index.ts';

describe.each(SEEDS)('a generated table, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const owner = generatedDomain(names);
  const letters = (length: number) => Array.from({ length }, () => random.pick([...'abcdefghijklm'])).join('');

  // A lookup, whose rows a reference names by value; keys are lower case and values upper case, so they never match
  const label = names.column();
  const rows = Array.from({ length: random.int(2, 4) }, (_, index) => ({ key: `${names.word()}${index}`, value: `${names.word().toUpperCase()}${index}` }));
  const lookupColumns: Record<string, PgColumnBuilderBase> = { id: text('id').primaryKey(), [label.key]: text(label.name).notNull() };
  const lookupTable = lookup(owner.domain, names.table(), { columns: lookupColumns, value: label.key, values: rows, grants: {} });

  // One column per value rule, each rule drawn for this seed
  const minLength = random.int(1, 3);
  const maxLength = minLength + random.int(2, 10);
  const scale = random.int(1, 3);
  const [low, high] = [random.int(0, 40), random.int(50, 200)];
  const day = columnSpec(names, { type: 'date', notNull: true, ruled: false });
  const trimmed: ColumnSpec = { ...columnSpec(names, { type: 'text', notNull: true, ruled: false }), rules: { minLength, maxLength, trim: true } };
  const listed = columnSpec(names, { type: 'text', notNull: false, ruled: true, listed: true });
  const patterned: ColumnSpec = { ...columnSpec(names, { type: 'text', notNull: false, ruled: false }), rules: { pattern: `^[a-${random.pick([...'mnopqrstuvwxyz'])}]*$` } };
  const decimal: ColumnSpec = {
    ...columnSpec(names, { type: 'decimal', notNull: true, ruled: false }),
    digits: { precision: random.int(6, 10), scale },
    rules: { minValue: { value: String(low), exclusive: random.bool() }, maxValue: { value: String(high), exclusive: random.bool() } },
  };
  const whole: ColumnSpec = { ...columnSpec(names, { type: 'integer', notNull: false, ruled: false }), rules: { minValue: { value: String(low), exclusive: false } } };
  const specs = [day, trimmed, listed, patterned, decimal, whole];
  const reference = names.column();
  const columns: Record<string, PgColumnBuilderBase> = {
    id: text('id').primaryKey(),
    ...buildersOf(specs),
    [reference.key]: text(reference.name)
      .notNull()
      .references(() => columnOf(lookupTable, 'id')),
  };
  const owned = table(owner.domain, names.table(), { kind: 'user-data', owner: () => owner.users.id, softDelete: true, grants: {}, columns });

  const schema = valueSchema(owned);
  const [firstRow] = rows;
  const valid = { ...validValues([day, trimmed, decimal], random), [reference.key]: firstRow?.value ?? '' };
  const accepts = (change: Record<string, unknown>) => schema.safeParse({ ...valid, ...change }).success;

  describe('valueSchema', () => {
    it('has one field per writable column and accepts valid values as given, untrimmed', () => {
      expect(Object.keys(schema.shape)).toEqual([...specs.map((spec) => spec.key), reference.key]);
      const padded = { ...valid, [trimmed.key]: ` ${letters(maxLength)} ` };
      expect(schema.parse(padded)).toEqual(padded);
    });

    it('refuses a key that is not a writable column', () => {
      for (const key of ['id', 'ownerUserId', 'createdAt', 'createdByAppId', 'deletedAt', names.column().key]) {
        expect({ key, accepted: accepts({ [key]: names.word() }) }).toEqual({ key, accepted: false });
      }
    });

    it('requires not-null columns and lets nullable ones be left out or null', () => {
      for (const spec of specs.filter((item) => item.notNull)) {
        const without = Object.fromEntries(Object.entries(valid).filter(([key]) => key !== spec.key));
        expect({ key: spec.key, accepted: schema.safeParse(without).success }).toEqual({ key: spec.key, accepted: false });
      }
      expect(accepts(Object.fromEntries(specs.filter((spec) => !spec.notNull).map((spec) => [spec.key, null])))).toBe(true);
    });

    it('takes a date as an ISO calendar date only', () => {
      const [year, month, date] = random.date().split('-');
      expect(accepts({ [day.key]: `${year}-02-30` })).toBe(false);
      expect(accepts({ [day.key]: `${month}/${date}/${year}` })).toBe(false);
    });

    it('counts text length after trimming', () => {
      expect(accepts({ [trimmed.key]: ' '.repeat(minLength + random.int(0, 3)) })).toBe(false);
      expect(accepts({ [trimmed.key]: ` ${letters(maxLength)} ` })).toBe(true);
      expect(accepts({ [trimmed.key]: letters(maxLength + 1) })).toBe(false);
    });

    it('takes a reference by its value, never its key', () => {
      for (const row of rows) {
        expect(accepts({ [reference.key]: row.value })).toBe(true);
        expect(accepts({ [reference.key]: row.key })).toBe(false);
      }
    });

    it('takes an inline value list and a pattern', () => {
      const [first] = listed.rules.oneOf ?? [];
      const wrong = random.misspell(first ?? names.word());
      expect(listed.rules.oneOf).not.toContain(wrong);
      expect(accepts({ [listed.key]: first })).toBe(true);
      expect(accepts({ [listed.key]: wrong })).toBe(false);
      expect(accepts({ [patterned.key]: validValue(patterned, random) })).toBe(true);
      expect(accepts({ [patterned.key]: letters(3).toUpperCase() })).toBe(false);
    });

    it('takes a decimal within its digits and bounds, compared exactly, as a string only', () => {
      const { minValue, maxValue } = decimal.rules;
      expect(accepts({ [decimal.key]: String(low + 1) })).toBe(true);
      expect(accepts({ [decimal.key]: String(low) })).toBe(minValue?.exclusive === false);
      expect(accepts({ [decimal.key]: `${low}.${'0'.repeat(scale)}` })).toBe(minValue?.exclusive === false);
      expect(accepts({ [decimal.key]: String(high) })).toBe(maxValue?.exclusive === false);
      expect(accepts({ [decimal.key]: String(low - 1) })).toBe(false);
      expect(accepts({ [decimal.key]: `${high}.${'0'.repeat(scale - 1)}1` })).toBe(false);
      expect(accepts({ [decimal.key]: `${low + 1}.${'1'.repeat(scale + 1)}` })).toBe(false);
      expect(accepts({ [decimal.key]: low + 1 })).toBe(false);
    });

    it('takes a whole number within its bounds', () => {
      expect(accepts({ [whole.key]: low })).toBe(true);
      expect(accepts({ [whole.key]: low - 1 })).toBe(false);
      expect(accepts({ [whole.key]: low + 0.5 })).toBe(false);
    });

    it('names the rule in its messages, never the value', () => {
      const secret = letters(maxLength + 1);
      const result = schema.safeParse({ ...valid, [trimmed.key]: secret });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((issue) => issue.message).join()).not.toContain(secret);
    });
  });

  // An append-only table a system-create action writes: a plain key, a reference, JSON, a ruled column, and the trace
  const parents = table(owner.domain, names.table(), { kind: 'system', grants: {}, columns: { id: uuid('id').primaryKey() } });
  const [parent, reference2, blob] = [names.column(), names.column(), names.column()];
  const stage = columnSpec(names, { type: 'text', notNull: true, ruled: true, listed: true });
  const eventColumns: Record<string, PgColumnBuilderBase> = {
    id: uuid('id').primaryKey().defaultRandom(),
    [parent.key]: uuid(parent.name)
      .notNull()
      .references(() => columnOf(parents, 'id')),
    [reference2.key]: text(reference2.name)
      .notNull()
      .references(() => columnOf(lookupTable, 'id')),
    [blob.key]: jsonb(blob.name).notNull(),
    ...buildersOf([stage]),
    // The trace columns are the helpers' contract for an append-only table
    traceId: text('trace_id').notNull(),
    spanId: column(text('span_id')),
  };
  const events = table(owner.domain, names.table(), { kind: 'user-data', owner: () => owner.users.id, appendOnly: true, grants: {}, columns: eventColumns });

  const insert = insertSchema(events);
  const [firstStage] = stage.rules.oneOf ?? [];
  const event = {
    [parent.key]: z.uuid().parse(generate(z.uuid(), { seed })),
    [reference2.key]: firstRow?.key ?? '',
    [blob.key]: { [names.word()]: [names.word()] },
    [stage.key]: firstStage ?? '',
  };
  const inserts = (change: Record<string, unknown>) => insert.safeParse({ ...event, ...change }).success;
  // The unit of work fills these, never the caller
  const FILLED = new Set(['id', 'traceId', 'spanId']);

  describe('insertSchema', () => {
    it('has one field per column the domain declared, except the primary key and the trace columns', () => {
      expect(Object.keys(insert.shape)).toEqual(Object.keys(eventColumns).filter((key) => !FILLED.has(key)));
      expect(insert.parse(event)).toEqual(event);
    });

    it('refuses a key it does not take', () => {
      for (const key of ['id', 'traceId', 'spanId', 'ownerUserId', 'createdAt', names.column().key]) {
        expect({ key, accepted: inserts({ [key]: names.word() }) }).toEqual({ key, accepted: false });
      }
    });

    it('takes any JSON value in a jsonb column', () => {
      for (const value of [[random.int(-9, 9), names.word(), null], { [names.word()]: { [names.word()]: random.bool() } }, names.word()]) {
        expect(inserts({ [blob.key]: value })).toBe(true);
      }
    });

    it('checks a column by its rules, as valueSchema does', () => {
      const wrong = random.misspell(firstStage ?? names.word());
      expect(stage.rules.oneOf).not.toContain(wrong);
      expect(inserts({ [stage.key]: wrong })).toBe(false);
    });

    it('takes a reference by its key, since server code writes it', () => {
      for (const row of rows) {expect(inserts({ [reference2.key]: row.key })).toBe(true);}
    });
  });
});
