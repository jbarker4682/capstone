import { actionRule, columnMetadata, columnRole, measure, measureUnit } from 'runtime-agnostic-shared-data-contracts';
import { generate, randomSource, type Override, type RandomSource } from 'tools-test-isolated/generate';
import { z } from 'zod';
import {
  actionOf,
  bindingOf,
  catalogComponent,
  catalogComponents,
  catalogEntryParts,
  catalogMessages,
  chatCatalog,
  childList,
  childrenOf,
  componentAction,
  componentDataPath,
  dataBinding,
  formState,
  isCatalogName,
  jsonPointer,
  measureMessageKeys,
  partsOf,
  planComponentDescriptions,
  planComponentName,
  planNeedOf,
  ROOT_COMPONENT_ID,
  stateBinding,
  stateBindingOf,
  stateSchemaOf,
  type CatalogBindingName,
  type CatalogComponent,
  type CatalogEntry,
  type CatalogName,
} from '../index.ts';

// Every component here is generated from its catalog entry's schema, so the tests hold for whatever the entries
// declare; the names, bindings and children come from the registry, not from this file

const SEEDS = [1, 2, 3, 4, 5, 6];

const NAMES: readonly CatalogName[] = Object.keys(chatCatalog).filter(isCatalogName);
const LAYOUTS = NAMES.filter((name) => partsOf(name).children !== undefined);
const LEAVES = NAMES.filter((name) => partsOf(name).children === undefined);
const ACTING = NAMES.filter((name) => partsOf(name).action !== undefined);

function make(name: CatalogName, seed: number, overrides: Readonly<Record<string, Override>> = {}): CatalogComponent {
  return catalogComponent.parse(generate(chatCatalog[name].schema, { seed, overrides }));
}

/** A property name the registry found, for an entry the test chose because it has one. */
function declared(key: string | undefined, what: string): string {
  if (key === undefined) {throw new TypeError(`expected ${what}`);}
  return key;
}

function first<T>(items: readonly T[]): T {
  const [item] = items;
  if (item === undefined) {throw new RangeError('expected at least one item');}
  return item;
}

const propertyOf = (component: CatalogComponent, key: string): unknown => new Map<string, unknown>(Object.entries(component)).get(key);

/** Keys never handed out twice, nor equal to any of `taken`. */
function freshKeys(random: RandomSource, taken: Iterable<string> = []): () => string {
  const used = new Set(taken);
  return () => {
    let key = random.key();
    while (used.has(key)) {key = random.key();}
    used.add(key);
    return key;
  };
}

/** A layout component with this id over these children. */
function layout(id: string, children: readonly string[], seed: number): CatalogComponent {
  const name = randomSource(seed).pick(LAYOUTS);
  const key = declared(partsOf(name).children, `${name} to lay out children`);
  return make(name, seed, { '/id': () => id, [`/${key}`]: () => [...children] });
}

/** A whole surface: the root layout over one to four generated components that lay out nothing. */
function surface(seed: number): CatalogComponent[] {
  const random = randomSource(seed);
  const fresh = freshKeys(random, [ROOT_COMPONENT_ID]);
  const children = Array.from({ length: random.int(1, 4) }, (_, index) => make(random.pick(LEAVES), seed * 100 + index, { '/id': fresh }));
  return [layout(ROOT_COMPONENT_ID, children.map((child) => child.id), seed), ...children];
}

function isBindingName(name: string): name is CatalogBindingName {
  return NAMES.some((entry) => partsOf(entry).bindings.includes(name));
}

describe('chat catalog registry', () => {
  it('builds catalogComponent from every entry, and only from them', () => {
    expect(catalogComponent.options).toHaveLength(NAMES.length);
    for (const option of catalogComponent.options) {expect(NAMES.some((name) => chatCatalog[name].schema === option)).toBe(true);}
  });

  it('knows a catalog name only by its own entries', () => {
    for (const name of NAMES) {expect(isCatalogName(name)).toBe(true);}
    for (const name of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {expect(isCatalogName(name)).toBe(false);}
  });

  it('lets a plan name every entry that shows a result or an action, and no layout', () => {
    expect(planComponentName.options).toEqual(NAMES.filter((name) => chatCatalog[name].shows.kind !== 'layout'));
    expect(planComponentDescriptions()).toEqual(planComponentName.options.map((name) => chatCatalog[name].description));
  });

  // spec 012 contracts/answer-plan.md: a component showing a result names its resultId, one showing an action its action
  it.each(planComponentName.options)('makes a plan %s name what its entry shows', (name) => {
    expect(planNeedOf(name)).toBe(chatCatalog[name].shows.kind === 'result' ? 'resultId' : 'action');
  });

  it.each(NAMES)('gives %s a state schema exactly when it has a state binding', (name) => {
    expect(stateSchemaOf(name) === undefined).toBe(partsOf(name).state === undefined);
  });
});

describe.each(SEEDS)('catalogEntryParts (seed %i)', (seed) => {
  const fresh = freshKeys(randomSource(seed));

  it('finds the structural properties by the schemas they use, under any property names', () => {
    const firstBinding = fresh();
    const lookalike = fresh();
    const state = fresh();
    const children = fresh();
    const other = fresh();
    const action = fresh();
    const lastBinding = fresh();
    const schema = z.strictObject({
      [firstBinding]: dataBinding,
      // The same shape as a binding, but not the binding schema, so not a binding
      [lookalike]: z.strictObject({ path: jsonPointer }),
      [state]: stateBinding,
      [children]: childList,
      [other]: z.string(),
      [action]: componentAction,
      [lastBinding]: dataBinding,
    });
    expect(catalogEntryParts({ schema })).toEqual({ bindings: [firstBinding, state, lastBinding], state, children, action });
  });

  it('finds none in an entry that uses none of the structural schemas', () => {
    const schema = z.strictObject({ [fresh()]: z.strictObject({ path: jsonPointer }), [fresh()]: z.array(z.string()) });
    expect(catalogEntryParts({ schema })).toEqual({ bindings: [], state: undefined, children: undefined, action: undefined });
  });
});

describe.each(SEEDS)('each catalog component (seed %i)', (seed) => {
  it.each(NAMES)('reads a %s at the properties its entry declares', (name) => {
    const component = make(name, seed);
    const parts = partsOf(name);
    expect(parts).toEqual(catalogEntryParts(chatCatalog[name]));
    for (const binding of parts.bindings) {expect(bindingOf(component, binding)).toEqual(propertyOf(component, binding));}
    expect(stateBindingOf(component)).toEqual(parts.state === undefined ? undefined : propertyOf(component, parts.state));
    expect(childrenOf(component)).toEqual(parts.children === undefined ? [] : propertyOf(component, parts.children));
    expect(actionOf(component)).toEqual(parts.action === undefined ? undefined : propertyOf(component, parts.action));
  });

  it.each(NAMES)('reads no binding of a %s at a property that is not one', (name) => {
    const component = make(name, seed);
    const others = Object.keys(component).filter((key) => !partsOf(name).bindings.includes(key));
    for (const key of others) {expect(bindingOf(component, key), key).toBeUndefined();}
  });

  it.each(NAMES)('keeps the data of each %s binding under the component id, as a JSON Pointer', (name) => {
    const component = make(name, seed);
    for (const binding of partsOf(name).bindings.filter(isBindingName)) {
      const path = componentDataPath(component.id, binding);
      expect(path).toBe(`/components/${component.id}/${binding}`);
      expect(dataBinding.safeParse({ path }).success).toBe(true);
    }
  });
});

describe.each(SEEDS)('catalogComponent refusals (seed %i)', (seed) => {
  const random = randomSource(seed + 1000);

  it.each(NAMES)('refuses a %s missing any of its properties', (name) => {
    const component = make(name, seed);
    for (const key of Object.keys(chatCatalog[name].schema.shape)) {
      expect(catalogComponent.safeParse({ ...component, [key]: undefined }).success, key).toBe(false);
    }
  });

  it.each(NAMES)('refuses a %s with a property its entry does not declare', (name) => {
    const declared = Object.keys(chatCatalog[name].schema.shape);
    const extra = freshKeys(random, declared)();
    expect(catalogComponent.safeParse({ ...make(name, seed), [extra]: random.word() }).success).toBe(false);
  });

  it.each(NAMES)('refuses a %s whose bindings are not JSON Pointers', (name) => {
    const component = make(name, seed);
    for (const binding of partsOf(name).bindings) {
      expect(catalogComponent.safeParse({ ...component, [binding]: { path: random.key() } }).success, binding).toBe(false);
    }
  });

  it.each(LAYOUTS)('refuses a %s with no children', (name) => {
    const key = declared(partsOf(name).children, `${name} to lay out children`);
    expect(catalogComponent.safeParse({ ...make(name, seed), [key]: [] }).success).toBe(false);
  });

  it.each(ACTING)('refuses a %s whose action names nothing', (name) => {
    const key = declared(partsOf(name).action, `${name} to send an action`);
    expect(catalogComponent.safeParse({ ...make(name, seed), [key]: { event: { name: '' } } }).success).toBe(false);
  });

  it('refuses a component the catalog does not have', () => {
    // A key starts lower-case and every catalog name upper-case
    expect(catalogComponent.safeParse({ ...make(random.pick(NAMES), seed), component: random.key() }).success).toBe(false);
  });
});

// What chat's own entries take from the dataset's column metadata (spec 012 contracts/a2ui-catalog.md)
describe.each(SEEDS)('chat entries built on column metadata (seed %i)', (seed) => {
  const random = randomSource(seed + 2000);
  const visible: readonly string[] = columnMetadata.shape.role.options;
  const hidden = columnRole.options.filter((role) => !visible.includes(role));

  it('refuses a table column with a role users never see', () => {
    const table = chatCatalog.DataTable.schema.parse(generate(chatCatalog.DataTable.schema, { seed }));
    expect(hidden.length).toBeGreaterThan(0);
    for (const role of hidden) {
      const columns = table.columns.map((column, index) => (index === 0 ? { ...column, role } : column));
      expect(chatCatalog.DataTable.schema.safeParse({ ...table, columns }).success, role).toBe(false);
    }
  });

  it('refuses a Form field whose constraints do not fit its type', () => {
    const form = chatCatalog.Form.schema.parse(generate(chatCatalog.Form.schema, { seed }));
    // A length on a date is a rule no check applies (data-contracts constraintsFitType)
    const fields = form.fields.map((field, index) =>
      index === 0 ? { ...field, type: 'date', constraints: { ...field.constraints, minLength: random.int(0, 5), maxLength: null } } : field,
    );
    expect(chatCatalog.Form.schema.safeParse({ ...form, fields }).success).toBe(false);
  });

  it('refuses a Form rule of a kind the metadata does not define', () => {
    const form = chatCatalog.Form.schema.parse(generate(chatCatalog.Form.schema, { seed }));
    const rule = actionRule.parse(generate(actionRule, { seed }));
    expect(chatCatalog.Form.schema.safeParse({ ...form, rules: [rule] }).success).toBe(true);
    expect(chatCatalog.Form.schema.safeParse({ ...form, rules: [{ ...rule, kind: random.key() }] }).success).toBe(false);
  });

  it("reads a Form saved before its fields had a unit, and a field's unit only as the metadata defines one", () => {
    const form = chatCatalog.Form.schema.parse(generate(chatCatalog.Form.schema, { seed }));
    const saved = { ...form, fields: form.fields.map(({ measure: _measure, ...field }) => field) };
    expect(chatCatalog.Form.schema.safeParse(saved).success).toBe(true);
    const unit = measureUnit.parse(generate(measureUnit, { seed }));
    for (const value of [unit, null]) {expect(chatCatalog.Form.schema.safeParse({ ...saved, fields: saved.fields.map((field) => ({ ...field, measure: value })) }).success).toBe(true);}
    const unlisted = { ...unit, unit: random.key() };
    expect(chatCatalog.Form.schema.safeParse({ ...saved, fields: saved.fields.map((field) => ({ ...field, measure: unlisted })) }).success).toBe(false);
  });
});

describe('measure labels', () => {
  it('give every aggregate a query can ask for its own key, with en-US text that names the column', () => {
    const keys = measure.shape.fn.options.map((fn) => measureMessageKeys[fn]);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {expect(catalogMessages[key], key).toContain('{column}');}
  });
});

describe.each(SEEDS)("a surface's component list (seed %i)", (seed) => {
  const components = surface(seed);
  const [, ...children] = components;
  const child = first(children);
  const fresh = freshKeys(randomSource(seed + 3000), components.map((component) => component.id));
  const issues = (list: unknown): string[] => catalogComponents.safeParse(list).error?.issues.map((issue) => issue.message) ?? [];

  it('accepts the root layout over generated components', () => {
    expect(catalogComponents.parse(components)).toEqual(components);
  });

  it('requires exactly one root', () => {
    expect(issues(children)).toContain(`expected one '${ROOT_COMPONENT_ID}' component, found 0`);
    expect(issues([...components, layout(ROOT_COMPONENT_ID, [child.id], seed + 1)])).toContain(`component id '${ROOT_COMPONENT_ID}' is repeated`);
  });

  it('requires every id to be unique', () => {
    expect(issues([...components, child])).toContain(`component id '${child.id}' is repeated`);
  });

  it('requires every child to be defined', () => {
    expect(issues(components.filter((component) => component !== child))).toContain(`'${ROOT_COMPONENT_ID}' names undefined child '${child.id}'`);
  });

  it('checks the children of every layout, not only the root', () => {
    const missing = fresh();
    const nested = layout(fresh(), [missing], seed + 2);
    expect(issues([...components, nested])).toContain(`'${nested.id}' names undefined child '${missing}'`);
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

describe('the state schema a component reads', () => {
  it.each(NAMES)("is the %s entry's own", (name) => {
    const entry: CatalogEntry = chatCatalog[name];
    expect(stateSchemaOf(name)).toBe(entry.state);
  });
});
