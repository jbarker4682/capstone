import { readFileSync } from 'node:fs';
import { generate, randomSource } from 'tools-test-isolated/generate';
import type { ZodType } from 'zod';
import {
  A2UI_VERSION,
  a2uiAction,
  a2uiClientMessage,
  a2uiServerMessage,
  childList,
  componentAction,
  componentId,
  dataBinding,
  formAction,
  stateBinding,
} from '../../index.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];

const make = <T>(schema: ZodType<T>, seed: number): T => schema.parse(generate(schema, { seed }));

const fixture = (name: string): string => readFileSync(new URL(`./fixtures/a2ui-v0.9.1/${name}`, import.meta.url), 'utf8');

describe.each(SEEDS)('A2UI server messages (seed %i)', (seed) => {
  const random = randomSource(seed);
  const surfaceId = random.key();
  const deleteSurface = { surfaceId };

  const accepted: [string, unknown][] = [
    ['a createSurface', { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: random.key() } }],
    ['an updateComponents', { version: A2UI_VERSION, updateComponents: { surfaceId, components: [{ id: random.key(), component: random.key(), [random.key()]: random.word() }] } }],
    ['an updateDataModel at a path', { version: A2UI_VERSION, updateDataModel: { surfaceId, path: `/${random.key()}/${random.key()}`, value: [random.word()] } }],
    ['an updateDataModel of the whole model', { version: A2UI_VERSION, updateDataModel: { surfaceId } }],
    ['a deleteSurface', { version: A2UI_VERSION, deleteSurface }],
  ];

  const refused: [string, unknown][] = [
    ['a second message key', { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: random.key() }, deleteSurface }],
    ['another version', { version: random.word(), deleteSurface }],
    ['no version', { deleteSurface }],
    ['a path without /', { version: A2UI_VERSION, updateDataModel: { surfaceId, path: random.key() } }],
    ['a bad ~ escape', { version: A2UI_VERSION, updateDataModel: { surfaceId, path: `/${random.key()}~2` } }],
    ['no components', { version: A2UI_VERSION, updateComponents: { surfaceId, components: [] } }],
    ['an unknown field', { version: A2UI_VERSION, deleteSurface: { surfaceId, [`${random.key()}X`]: random.word() } }],
  ];

  it.each(accepted)('accepts %s', (_label, message) => {
    expect(a2uiServerMessage.safeParse(message).success).toBe(true);
  });

  it.each(refused)('refuses %s', (_label, message) => {
    expect(a2uiServerMessage.safeParse(message).success).toBe(false);
  });
});

describe.each(SEEDS)('A2UI client action (seed %i)', (seed) => {
  const random = randomSource(seed);
  const action = make(a2uiAction, seed);

  it('accepts an action and its published envelope', () => {
    expect(a2uiAction.parse(action)).toEqual(action);
    expect(a2uiClientMessage.safeParse({ version: A2UI_VERSION, action }).success).toBe(true);
  });

  it.each(Object.keys(a2uiAction.shape))('requires %s', (field) => {
    expect(a2uiAction.safeParse({ ...action, [field]: undefined }).success).toBe(false);
  });

  it('requires an ISO date-time timestamp', () => {
    expect(a2uiAction.safeParse({ ...action, timestamp: random.word() }).success).toBe(false);
  });

  it.each(formAction.shape.kind.options)('takes a Form action as the A2UI action with kind %s', (kind) => {
    expect(formAction.parse({ ...action, kind })).toEqual({ ...action, kind });
  });

  it('requires a Form action to have one of its kinds, and leaves the published action without one', () => {
    const [kind] = formAction.shape.kind.options;
    expect(formAction.safeParse(action).success).toBe(false);
    expect(formAction.safeParse({ ...action, kind: `${random.word()}x` }).success).toBe(false);
    expect(a2uiAction.safeParse({ ...action, kind }).success).toBe(false);
  });
});

describe.each(SEEDS)('the structural schemas a catalog entry uses (seed %i)', (seed) => {
  const random = randomSource(seed);

  it('keeps a state binding a schema of its own that takes what a binding takes', () => {
    const binding = make(dataBinding, seed);
    expect(stateBinding).not.toBe(dataBinding);
    expect(stateBinding.parse(binding)).toEqual(binding);
    expect(stateBinding.safeParse({ path: random.key() }).success).toBe(false);
  });

  it('takes children as a non-empty list of component ids', () => {
    const children = Array.from({ length: random.int(1, 4) }, () => make(componentId, random.int(1, 2 ** 30)));
    expect(childList.parse(children)).toEqual(children);
    expect(childList.safeParse([]).success).toBe(false);
    expect(childList.safeParse([...children, '']).success).toBe(false);
  });

  it('takes an action as an event that names it', () => {
    const action = { event: { name: random.key() } };
    expect(componentAction.parse(action)).toEqual(action);
    expect(componentAction.safeParse({ event: { name: '' } }).success).toBe(false);
    expect(componentAction.safeParse({ event: {} }).success).toBe(false);
  });
});

// Messages the specification published, not ones this app wrote (critique R2-C16)
describe('published A2UI v0.9.1 examples', () => {
  it('parses every message of the contact form example', () => {
    const lines = fixture('contact_form_example.jsonl').split('\n').filter((line) => line.trim() !== '');
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const parsed = a2uiServerMessage.safeParse(JSON.parse(line));
      expect(parsed.error?.message, line.slice(0, 80)).toBeUndefined();
    }
  });

  it('parses the published action message', () => {
    const cases: unknown = JSON.parse(fixture('client_messages.json'));
    if (typeof cases !== 'object' || cases === null || !('tests' in cases) || !Array.isArray(cases.tests)) {
      throw new Error('client_messages.json has an unexpected shape');
    }
    const valid = cases.tests.find((test: unknown) => typeof test === 'object' && test !== null && 'description' in test && test.description === 'Valid action message');
    if (typeof valid !== 'object' || valid === null || !('data' in valid)) throw new Error('the valid action case is missing');
    expect(a2uiClientMessage.safeParse(valid.data).success).toBe(true);
  });
});
