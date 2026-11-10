import { A2UI_VERSION, errorBody, postActionRequest, postTurnRequest, turnView } from '../index.ts';

const id = '7f1c2c1e-4f6e-4b1a-9c55-0a6b3f0e2d11';
const turn = {
  id,
  prompt: 'Show my expenses',
  status: 'answered',
  messages: [{ version: A2UI_VERSION, createSurface: { surfaceId: id, catalogId: 'urn:x' } }],
  asOf: '2026-10-28T12:00:00.000Z',
  outdated: false,
  createdAt: '2026-10-28T12:00:00.000Z',
};

describe('HTTP API bodies', () => {
  it('accepts a turn view and rejects an unknown status or a malformed message', () => {
    expect(turnView.safeParse(turn).success).toBe(true);
    expect(turnView.safeParse({ ...turn, status: 'pending' }).success).toBe(false);
    expect(turnView.safeParse({ ...turn, messages: [{ version: A2UI_VERSION }] }).success).toBe(false);
    expect(turnView.safeParse({ ...turn, status: 'failed', messages: [], asOf: null }).success).toBe(true);
  });

  it('requires a non-blank prompt and a uuid conversation id when given', () => {
    expect(postTurnRequest.safeParse({ prompt: 'hi' }).success).toBe(true);
    expect(postTurnRequest.safeParse({ prompt: 'hi', conversationId: id }).success).toBe(true);
    expect(postTurnRequest.safeParse({ prompt: '  ' }).success).toBe(false);
    expect(postTurnRequest.safeParse({ prompt: 'hi', conversationId: 'abc' }).success).toBe(false);
  });

  it('wraps an action', () => {
    const action = { name: 'addExpense', surfaceId: id, sourceComponentId: 'form-1', timestamp: '2026-10-28T12:00:00Z', context: {} };
    expect(postActionRequest.safeParse({ action }).success).toBe(true);
    expect(postActionRequest.safeParse(action).success).toBe(false);
  });

  it('allows only the listed error codes', () => {
    expect(errorBody.safeParse({ error: 'invalid_input', fieldErrors: { amount: 'must be greater than zero' } }).success).toBe(true);
    expect(errorBody.safeParse({ error: 'teapot' }).success).toBe(false);
  });
});
