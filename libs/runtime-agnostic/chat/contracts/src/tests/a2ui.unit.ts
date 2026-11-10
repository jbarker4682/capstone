import { readFileSync } from 'node:fs';
import { A2UI_VERSION, a2uiAction, a2uiClientMessage, a2uiServerMessage } from '../index.ts';

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/a2ui-v0.9.1/${name}`, import.meta.url), 'utf8');

const surfaceId = '7f1c2c1e-4f6e-4b1a-9c55-0a6b3f0e2d11';
const action = {
  name: 'addExpense',
  surfaceId,
  sourceComponentId: 'form-1',
  timestamp: '2026-10-28T12:00:00Z',
  context: { spentOn: '2026-10-27', description: 'Lunch', category: 'food', amount: '12.50' },
};

describe('A2UI server messages', () => {
  it.each([
    { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: 'urn:x' } },
    { version: A2UI_VERSION, updateComponents: { surfaceId, components: [{ id: 'root', component: 'Column', children: [] }] } },
    { version: A2UI_VERSION, updateDataModel: { surfaceId, path: '/components/table-1/rows', value: [] } },
    { version: A2UI_VERSION, updateDataModel: { surfaceId } },
    { version: A2UI_VERSION, deleteSurface: { surfaceId } },
  ])('accepts %j', (message) => {
    expect(a2uiServerMessage.safeParse(message).success).toBe(true);
  });

  it.each([
    ['a second message key', { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: 'x' }, deleteSurface: { surfaceId } }],
    ['another version', { version: 'v0.8', deleteSurface: { surfaceId } }],
    ['no version', { deleteSurface: { surfaceId } }],
    ['a path without /', { version: A2UI_VERSION, updateDataModel: { surfaceId, path: 'rows' } }],
    ['a bad ~ escape', { version: A2UI_VERSION, updateDataModel: { surfaceId, path: '/a~2b' } }],
    ['no components', { version: A2UI_VERSION, updateComponents: { surfaceId, components: [] } }],
    ['an unknown field', { version: A2UI_VERSION, deleteSurface: { surfaceId, reason: 'x' } }],
  ])('rejects %s', (_label, message) => {
    expect(a2uiServerMessage.safeParse(message).success).toBe(false);
  });
});

describe('A2UI client action', () => {
  it('accepts an addExpense action and its published envelope', () => {
    expect(a2uiAction.parse(action)).toEqual(action);
    expect(a2uiClientMessage.safeParse({ version: A2UI_VERSION, action }).success).toBe(true);
  });

  it.each(['name', 'surfaceId', 'sourceComponentId', 'timestamp', 'context'])('requires %s', (field) => {
    expect(a2uiAction.safeParse({ ...action, [field]: undefined }).success).toBe(false);
  });

  it('requires an ISO date-time timestamp', () => {
    expect(a2uiAction.safeParse({ ...action, timestamp: 'yesterday' }).success).toBe(false);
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
