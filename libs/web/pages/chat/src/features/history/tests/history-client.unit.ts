import { rowHistoryResponse } from 'runtime-agnostic-chat-contracts';
import { generate, randomSource } from 'tools-test-isolated/generate';
import { getRowHistory } from '../history-client.ts';

// Generated sources, handles and histories: the page hands the table's source back to the generic route unread

const SEEDS = [1, 2, 3];

/** A fetch answering with one status and JSON body, recording what it was sent. */
function answering(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const send: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return Response.json(body, { status });
  };
  return { send, calls };
}

describe.each(SEEDS)('getRowHistory (seed %i)', (seed) => {
  const random = randomSource(seed);
  // Characters a path segment must escape, so the source and the handle can only arrive whole if each is escaped
  const historySource = `${random.word()}/${random.word()} ${random.word()}`;
  const ref = `${random.key()}?${random.key()}#`;

  it("reads the row's history from its source's route, the source and the handle each one path segment", async () => {
    const history = rowHistoryResponse.parse(generate(rowHistoryResponse, { seed }));
    const { send, calls } = answering(200, history);
    expect(await getRowHistory('/api/chat', historySource, ref, { fetch: send })).toEqual({ kind: 'ok', value: history });
    const segments = new URL(calls[0]?.url ?? '', 'http://localhost').pathname.split('/').map(decodeURIComponent);
    expect(segments).toEqual(['', 'api', 'chat', 'datasets', historySource, 'rows', ref, 'history']);
    expect(calls[0]?.init?.method).toBe('GET');
    expect(new Headers(calls[0]?.init?.headers).has('x-amz-content-sha256')).toBe(false);
  });

  it('refuses a history off the contract as an invalid response', async () => {
    const { send } = answering(200, { events: [{ [random.key()]: random.word() }] });
    expect(await getRowHistory('/api/chat', historySource, ref, { fetch: send })).toEqual({ kind: 'failed', failure: 'invalid_response' });
  });

  it("reports the service's refusal, such as a source that keeps no history", async () => {
    const { send } = answering(404, { error: 'not_found' });
    expect(await getRowHistory('/api/chat', historySource, ref, { fetch: send })).toEqual({ kind: 'failed', failure: 'not_found' });
  });
});
