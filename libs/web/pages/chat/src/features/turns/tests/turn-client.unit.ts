import { createHash, randomUUID } from 'node:crypto';
import type { AnswerEvent, ErrorEvent, ProgressEvent } from 'runtime-agnostic-chat-contracts';
import { randomSource } from 'tools-test-isolated/generate';
import { postTurn } from '../turn-client.ts';

// A generated prompt and title: the client carries any question, about any data
const random = randomSource(1);
const PROMPT = `${random.word()} ${random.word()}`;
const NOW = '2026-11-14T12:00:00Z';
const conversation = { id: randomUUID(), title: random.word(), createdAt: NOW, lastActivityAt: NOW };
const answer: AnswerEvent = {
  conversation,
  turn: { id: randomUUID(), prompt: PROMPT, status: 'answered', messages: [], asOf: NOW, stale: false, createdAt: NOW },
};
const timedOut: ErrorEvent = { conversation, turn: { ...answer.turn, status: 'timed_out', asOf: null } };

const frame = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

/** A fetch answering with an event stream sent in the given chunks. */
function streaming(chunks: readonly string[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const send: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) {controller.enqueue(encoder.encode(chunk));}
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  return { send, calls };
}

describe('postTurn', () => {
  it('posts the prompt, reports progress as it arrives, and returns the answer', async () => {
    const { send, calls } = streaming([': ping\n\n', frame('progress', { phase: 'thinking' }), frame('progress', { phase: 'querying_data' }), frame('answer', answer)]);
    const progress: ProgressEvent[] = [];
    const result = await postTurn('/api/chat', { prompt: PROMPT }, { onProgress: (event) => progress.push(event), fetch: send });
    expect(result).toEqual({ kind: 'answer', event: answer });
    expect(progress).toEqual([{ phase: 'thinking' }, { phase: 'querying_data' }]);
    expect(calls[0]?.url).toBe('/api/chat/turns');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ prompt: PROMPT }));
  });

  it("sends the body's SHA-256 and the trace parent it is given, and reports the status", async () => {
    const { send, calls } = streaming([frame('answer', answer)]);
    const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
    const statuses: number[] = [];
    await postTurn('/api/chat', { prompt: 'x' }, { onProgress: () => {}, traceparent, onStatus: (status) => statuses.push(status), fetch: send });
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get('x-amz-content-sha256')).toBe(createHash('sha256').update(String(calls[0]?.init?.body)).digest('hex'));
    expect(headers.get('traceparent')).toBe(traceparent);
    expect(statuses).toEqual([200]);
  });

  it('sends no trace parent when it has none', async () => {
    const { send, calls } = streaming([frame('answer', answer)]);
    await postTurn('/api/chat', { prompt: 'x' }, { onProgress: () => {}, fetch: send });
    expect(new Headers(calls[0]?.init?.headers).has('traceparent')).toBe(false);
  });

  it('returns an error event as the turn it records', async () => {
    const { send } = streaming([frame('error', timedOut)]);
    expect(await postTurn('/api/chat', { prompt: 'x' }, { onProgress: () => {}, fetch: send })).toEqual({ kind: 'error', event: timedOut });
  });

  it.each([
    ['an event that fails its contract', [frame('answer', { conversation })]],
    ['an unknown event', [frame('debug', { tool: 'query_dataset' })]],
    ['data that is not JSON', ['event: progress\ndata: {\n\n']],
    ['a stream that ends without an answer', [frame('progress', { phase: 'thinking' })]],
  ])('refuses %s as an invalid response', async (_name, chunks) => {
    const { send } = streaming(chunks);
    expect(await postTurn('/api/chat', { prompt: 'x' }, { onProgress: () => {}, fetch: send })).toEqual({
      kind: 'request-failed',
      failure: 'invalid_response',
    });
  });

  it("returns the service's error code for a refused request", async () => {
    const send: typeof fetch = async () => Response.json({ error: 'invalid_prompt' }, { status: 400 });
    expect(await postTurn('/api/chat', { prompt: ' ' }, { onProgress: () => {}, fetch: send })).toEqual({
      kind: 'request-failed',
      failure: 'invalid_prompt',
    });
  });

  it('treats an error body outside the contract as internal, and a failed fetch as a network failure', async () => {
    const odd: typeof fetch = async () => new Response('<html>', { status: 502 });
    const down: typeof fetch = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await postTurn('/api/chat', { prompt: 'x' }, { onProgress: () => {}, fetch: odd })).toEqual({ kind: 'request-failed', failure: 'internal' });
    expect(await postTurn('/api/chat', { prompt: 'x' }, { onProgress: () => {}, fetch: down })).toEqual({ kind: 'request-failed', failure: 'network' });
  });
});
