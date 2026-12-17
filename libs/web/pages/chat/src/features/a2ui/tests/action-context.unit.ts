import { A2UI_REGISTRY } from 'runtime-agnostic-chat-contracts';
import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { actionContext, type FormField, type FormValue } from '../action-context.ts';

// Generated fields of every column type, under keys no domain owns

const SEEDS = [1, 2, 3, 4, 5, 6];
const FIELD = A2UI_REGISTRY.Form.schema.shape.fields.element;
const TYPES = FIELD.shape.type.options;

// What each type's control holds: a number field a number, every other control text
const HELD: { readonly [Type in FormField['type']]: (random: RandomSource) => FormValue } = {
  text: (random) => random.word(),
  date: (random) => random.date(),
  timestamp: (random) => random.timestamp(),
  decimal: (random) => random.int(0, 999) + random.int(1, 99) / 100,
  integer: (random) => random.int(-99, 99),
};

const numeric = (field: FormField) => field.type === 'decimal' || field.type === 'integer';

describe.each(SEEDS)('actionContext (seed %i)', (seed) => {
  const random = randomSource(seed);
  const used = new Set<string>();
  const fresh = () => {
    let key = random.key();
    while (used.has(key)) key = random.key();
    used.add(key);
    return key;
  };
  const open = { required: false, minLength: null, maxLength: null, trim: false, minValue: null, maxValue: null, pattern: null };
  const fieldOf = (given: Partial<FormField>): FormField =>
    FIELD.parse({ ...FIELD.parse(generate(FIELD, { seed: random.int(1, 2 ** 31 - 1), overrides: { '/key': fresh, '/constraints': () => open } })), ...given });
  // One field of each type, and one with a value set, whose list holds the chosen text
  const choices = [fresh(), fresh()];
  const fields = [...TYPES.map((type) => fieldOf({ type, values: null })), fieldOf({ values: choices })];
  const held = (field: FormField): FormValue => (field.values === null ? HELD[field.type](random) : random.pick(field.values));

  it('puts each filled field under its key: a decimal as text, every other value as its control holds it', () => {
    const values = Object.fromEntries(fields.map((field) => [field.key, held(field)]));
    const expected = Object.fromEntries(fields.map((field) => [field.key, field.type === 'decimal' ? String(values[field.key]) : values[field.key]]));
    expect(actionContext(fields, values)).toEqual(expected);
  });

  it("leaves out an empty field, a number field's NaN, and a value under a key no field has", () => {
    const empty = Object.fromEntries(fields.map((field) => [field.key, field.values === null && numeric(field) ? Number.NaN : '']));
    expect(actionContext(fields, { ...empty, [fresh()]: random.word() })).toEqual({});
  });
});
