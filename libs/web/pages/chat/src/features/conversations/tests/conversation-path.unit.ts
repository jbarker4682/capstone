import { randomUUID } from 'node:crypto';
import { conversationIdOf, conversationPath } from '../conversation-path.ts';

const BASE = '/capstone/chat';

describe('conversation paths', () => {
  it('reads back the id a conversation path holds, with or without a trailing slash', () => {
    const id = randomUUID();
    expect(conversationIdOf(BASE, conversationPath(BASE, id))).toBe(id);
    expect(conversationIdOf(`${BASE}/`, `${conversationPath(BASE, id)}/`)).toBe(id);
  });

  it.each([BASE, `${BASE}/`, `${BASE}/not-an-id`, `${BASE}/${randomUUID()}/extra`, `/capstone/other/${randomUUID()}`])('opens no conversation for %s', (path) => {
    expect(conversationIdOf(BASE, path)).toBeUndefined();
  });

  it('a new chat is the base path itself', () => {
    expect(conversationPath(BASE, undefined)).toBe(BASE);
  });
});
