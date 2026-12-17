import { A2UI_REGISTRY, FIELD_MESSAGE_KEYS, fieldRefusal, fieldSchema, RULE_MESSAGE_KEYS, type MessageDescriptor } from 'runtime-agnostic-chat-contracts';
import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import type { FormComponent, FormField } from '../action-context.ts';
import { formErrors } from '../form-errors.ts';

// Generated fields of any type and value set: the Form's check is the shared checks' (ADR 0069), for any action

const SEEDS = [1, 2, 3, 4, 5, 6];
const FIELD = A2UI_REGISTRY.Form.schema.shape.fields.element;
const REQUIRED: MessageDescriptor = { id: FIELD_MESSAGE_KEYS.Contracts.Data.Fields.Required };
const AFTER_TODAY: MessageDescriptor = { id: RULE_MESSAGE_KEYS.Contracts.Data.Rules.MaxDate.AfterToday };

type Value = string | number;

// For each type, a value its field takes when it has no other constraint, and a value of another kind
const KINDS: { readonly [Type in FormField['type']]: { readonly valid: (random: RandomSource) => Value; readonly wrong: (random: RandomSource) => Value } } = {
  text: { valid: (random) => random.word(), wrong: (random) => random.int(0, 999) },
  date: { valid: (random) => random.date(), wrong: (random) => random.word() },
  timestamp: { valid: (random) => random.timestamp(), wrong: (random) => random.date() },
  decimal: { valid: (random) => random.decimal(), wrong: (random) => random.word() },
  integer: { valid: (random) => random.int(-99, 99), wrong: (random) => random.word() },
};

const open = (required: boolean): FormField['constraints'] => ({ required, minLength: null, maxLength: null, trim: false, minValue: null, maxValue: null, pattern: null });

interface Source {
  readonly random: RandomSource;
  readonly fresh: () => string;
}

function sourceOf(seed: number): Source {
  const random = randomSource(seed);
  const used = new Set<string>();
  return {
    random,
    fresh: () => {
      let key = random.key();
      while (used.has(key)) key = random.key();
      used.add(key);
      return key;
    },
  };
}

/** A generated field under a fresh key, with `required` alone among its constraints; `given` replaces any part. */
function fieldOf(source: Source, given: Partial<FormField> = {}): FormField {
  const seed = source.random.int(1, 2 ** 31 - 1);
  const drawn = FIELD.parse(generate(FIELD, { seed, overrides: { '/key': () => source.fresh(), '/constraints': (random) => open(random.bool()) } }));
  return FIELD.parse({ ...drawn, ...given });
}

// A value set's values are generated text, which never holds a tilde
const validOf = (source: Source, field: FormField): Value => (field.values === null ? KINDS[field.type].valid(source.random) : source.random.pick(field.values));
const wrongOf = (source: Source, field: FormField): Value => (field.values === null ? KINDS[field.type].wrong(source.random) : `${source.random.word()}~`);

/** The refusal the shared field check gives the value, if it gives one. */
function refusalOf(field: FormField, value: unknown): MessageDescriptor | undefined {
  const [issue] = fieldSchema(field).safeParse(value).error?.issues ?? [];
  return issue === undefined ? undefined : fieldRefusal(issue);
}

describe.each(SEEDS)('formErrors (seed %i)', (seed) => {
  const source = sourceOf(seed);
  const fields = Array.from({ length: source.random.int(1, 4) }, () => fieldOf(source));
  const today = source.random.date();
  const year = Number(today.slice(0, 4));

  it('refuses nothing when every field holds a value its check takes and no rule is broken', () => {
    const values = Object.fromEntries(fields.map((field) => [field.key, validOf(source, field)]));
    expect(formErrors({ fields, rules: [] }, values, today)).toEqual({});
  });

  it('refuses each required field left out or null as required, and no field that is not required', () => {
    const expected = Object.fromEntries(fields.filter((field) => field.constraints.required).map((field) => [field.key, REQUIRED]));
    expect(formErrors({ fields, rules: [] }, {}, today)).toEqual(expected);
    expect(formErrors({ fields, rules: [] }, Object.fromEntries(fields.map((field) => [field.key, null])), today)).toEqual(expected);
  });

  it("gives a value of another kind the shared check's own refusal for its field", () => {
    const values = Object.fromEntries(fields.map((field) => [field.key, wrongOf(source, field)]));
    const errors = formErrors({ fields, rules: [] }, values, today);
    expect(Object.keys(errors).sort()).toEqual(fields.map((field) => field.key).sort());
    for (const field of fields) {
      const refusal = refusalOf(field, values[field.key]);
      expect(refusal, field.key).toBeDefined();
      expect(refusal, field.key).not.toEqual(REQUIRED);
      expect(errors[field.key], field.key).toEqual(refusal);
    }
  });

  describe('with a maxDate rule', () => {
    const date = fieldOf(source, { type: 'date', values: null, constraints: open(false) });
    const rules: FormComponent['rules'] = [{ field: date.key, kind: 'maxDate', bound: 'today' }];
    const after = `${year + 1}-01-01`;

    it('refuses a date after today', () => {
      expect(formErrors({ fields: [date], rules }, { [date.key]: after }, today)).toEqual({ [date.key]: AFTER_TODAY });
    });

    it('takes today and any day before it', () => {
      for (const day of [today, `${year - 1}-12-31`]) expect(formErrors({ fields: [date], rules }, { [date.key]: day }, today), day).toEqual({});
    });

    it("keeps the field's own refusal for a value its check refuses, over the rule's", () => {
      // After today as text, but no date at all
      const impossible = `${year + 1}-13-01`;
      const own = refusalOf(date, impossible);
      expect(own).toBeDefined();
      expect(own).not.toEqual(AFTER_TODAY);
      expect(formErrors({ fields: [date], rules }, { [date.key]: impossible }, today)).toEqual({ [date.key]: own });
    });

    it('refuses nothing for a rule on a field the Form does not have', () => {
      const elsewhere: FormComponent['rules'] = [{ field: source.fresh(), kind: 'maxDate', bound: 'today' }];
      expect(formErrors({ fields: [date], rules: elsewhere }, { [date.key]: after }, today)).toEqual({});
    });
  });
});
