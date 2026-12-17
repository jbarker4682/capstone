import { actionRule, columnMetadata, columnRole, measureUnit } from 'runtime-agnostic-shared-data-contracts';
import { generate, randomSource } from 'tools-test-isolated/generate';
import { A2UI_REGISTRY, a2uiResponse, bindingsFor, formState } from '../../index.ts';
import { ACTING, declared, freshKeys, LAYOUTS, make, NAMES, SEEDS } from './mocks/a2ui-responses.mock.ts';

describe('A2UI registry', () => {
  it('builds a2uiResponse from every entry, and only from them', () => {
    expect(a2uiResponse.options).toHaveLength(NAMES.length);
    for (const option of a2uiResponse.options) expect(NAMES.some((name) => A2UI_REGISTRY[name].schema === option)).toBe(true);
  });
});

describe.each(SEEDS)('a2uiResponse refusals (seed %i)', (seed) => {
  const random = randomSource(seed + 1000);

  it.each(NAMES)('refuses a %s missing any of its properties', (name) => {
    const component = make(name, seed);
    for (const key of Object.keys(A2UI_REGISTRY[name].schema.shape)) {
      expect(a2uiResponse.safeParse({ ...component, [key]: undefined }).success, key).toBe(false);
    }
  });

  it.each(NAMES)('refuses a %s with a property its entry does not declare', (name) => {
    const declared = Object.keys(A2UI_REGISTRY[name].schema.shape);
    const extra = freshKeys(random, declared)();
    expect(a2uiResponse.safeParse({ ...make(name, seed), [extra]: random.word() }).success).toBe(false);
  });

  it.each(NAMES)('refuses a %s whose bindings are not JSON Pointers', (name) => {
    const component = make(name, seed);
    for (const binding of bindingsFor(name).bindings) {
      expect(a2uiResponse.safeParse({ ...component, [binding]: { path: random.key() } }).success, binding).toBe(false);
    }
  });

  it.each(LAYOUTS)('refuses a %s with no children', (name) => {
    const key = declared(bindingsFor(name).children, `${name} to lay out children`);
    expect(a2uiResponse.safeParse({ ...make(name, seed), [key]: [] }).success).toBe(false);
  });

  it.each(ACTING)('refuses a %s whose action names nothing', (name) => {
    const key = declared(bindingsFor(name).action, `${name} to send an action`);
    expect(a2uiResponse.safeParse({ ...make(name, seed), [key]: { event: { name: '' } } }).success).toBe(false);
  });

  it('refuses a component the registry does not have', () => {
    // A key starts lower-case and every registry name upper-case
    expect(a2uiResponse.safeParse({ ...make(random.pick(NAMES), seed), component: random.key() }).success).toBe(false);
  });
});

// What chat's own entries take from the dataset's column metadata (spec 012 contracts/a2ui-catalog.md)
describe.each(SEEDS)('chat entries built on column metadata (seed %i)', (seed) => {
  const random = randomSource(seed + 2000);
  const visible: readonly string[] = columnMetadata.shape.role.options;
  const hidden = columnRole.options.filter((role) => !visible.includes(role));

  it('refuses a table column with a role users never see', () => {
    const table = A2UI_REGISTRY.DataTable.schema.parse(generate(A2UI_REGISTRY.DataTable.schema, { seed }));
    expect(hidden.length).toBeGreaterThan(0);
    for (const role of hidden) {
      const columns = table.columns.map((column, index) => (index === 0 ? { ...column, role } : column));
      expect(A2UI_REGISTRY.DataTable.schema.safeParse({ ...table, columns }).success, role).toBe(false);
    }
  });

  it('refuses a Form field whose constraints do not fit its type', () => {
    const form = A2UI_REGISTRY.Form.schema.parse(generate(A2UI_REGISTRY.Form.schema, { seed }));
    // A length on a date is a rule no check applies (data-contracts constraintsFitType)
    const fields = form.fields.map((field, index) =>
      index === 0 ? { ...field, type: 'date', constraints: { ...field.constraints, minLength: random.int(0, 5), maxLength: null } } : field,
    );
    expect(A2UI_REGISTRY.Form.schema.safeParse({ ...form, fields }).success).toBe(false);
  });

  it('refuses a Form rule of a kind the metadata does not define', () => {
    const form = A2UI_REGISTRY.Form.schema.parse(generate(A2UI_REGISTRY.Form.schema, { seed }));
    const rule = actionRule.parse(generate(actionRule, { seed }));
    expect(A2UI_REGISTRY.Form.schema.safeParse({ ...form, rules: [rule] }).success).toBe(true);
    expect(A2UI_REGISTRY.Form.schema.safeParse({ ...form, rules: [{ ...rule, kind: random.key() }] }).success).toBe(false);
  });

  it("reads a Form saved before its fields had a unit, and a field's unit only as the metadata defines one", () => {
    const form = A2UI_REGISTRY.Form.schema.parse(generate(A2UI_REGISTRY.Form.schema, { seed }));
    const saved = { ...form, fields: form.fields.map(({ measure: _measure, ...field }) => field) };
    expect(A2UI_REGISTRY.Form.schema.safeParse(saved).success).toBe(true);
    const unit = measureUnit.parse(generate(measureUnit, { seed }));
    for (const value of [unit, null]) expect(A2UI_REGISTRY.Form.schema.safeParse({ ...saved, fields: saved.fields.map((field) => ({ ...field, measure: value })) }).success).toBe(true);
    const unlisted = { ...unit, unit: random.key() };
    expect(A2UI_REGISTRY.Form.schema.safeParse({ ...saved, fields: saved.fields.map((field) => ({ ...field, measure: unlisted })) }).success).toBe(false);
  });
});

const STATES = formState.options.map((option): [string, (typeof formState.options)[number]] => [[...option.shape.status.values].join(), option]);
const WITH_VALUES = formState.options.filter((option) => 'values' in option.shape).flatMap((option) => [...option.shape.status.values]);
const WITHOUT_VALUES = formState.options.filter((option) => !('values' in option.shape)).flatMap((option) => [...option.shape.status.values]);

describe.each(SEEDS)('Form state (seed %i)', (seed) => {
  const random = randomSource(seed);

  it.each(STATES)('accepts a generated %s state', (_status, option) => {
    const state = option.parse(generate(option, { seed }));
    expect(formState.parse(state)).toEqual(state);
  });

  it.each(WITH_VALUES)('refuses a %s state without its values, or with a value that is not text or a number', (status) => {
    expect(formState.safeParse({ status }).success).toBe(false);
    expect(formState.safeParse({ status, values: { [random.key()]: { [random.key()]: random.int(0, 9) } } }).success).toBe(false);
  });

  it.each(WITHOUT_VALUES)('refuses values on a %s state', (status) => {
    expect(formState.safeParse({ status, values: {} }).success).toBe(false);
  });

  it('refuses an unknown status', () => {
    // A status is a lower-case word without digits
    expect(formState.safeParse({ status: `${random.key()}0` }).success).toBe(false);
  });
});
