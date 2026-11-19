import { createHash } from 'node:crypto';
import { listConversations, refreshTurn } from '../conversation-client.ts';

/** A fetch answering 404, recording what it was sent. */
function recording() {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const send: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return Response.json({ error: 'not_found' }, { status: 404 });
  };
  return { send, calls };
}

describe('conversation client', () => {
  it("sends Refresh's POST with the SHA-256 of the body it sends, which is empty", async () => {
    const { send, calls } = recording();
    await refreshTurn('/api/chat', 't1', { fetch: send });
    const [call] = calls;
    expect(call?.init?.method).toBe('POST');
    expect(new Headers(call?.init?.headers).get('x-amz-content-sha256')).toBe(createHash('sha256').update(String(call?.init?.body ?? '')).digest('hex'));
  });

  it('sends no body hash on a GET', async () => {
    const { send, calls } = recording();
    await listConversations('/api/chat', { fetch: send });
    expect(new Headers(calls[0]?.init?.headers).has('x-amz-content-sha256')).toBe(false);
  });
});
