import { createHash } from 'node:crypto';
import { A2UI_VERSION, FIELD_MESSAGE_KEYS, formAction, messageDescriptor, type A2UIServerMessage, type FormAction } from 'runtime-agnostic-chat-contracts';
import { generate, randomSource } from 'tools-test-isolated/generate';
import { postAction } from '../action-client.ts';

// A generated action: any name, component and values, as any published action's Form sends them

const SEED = 1;
const random = randomSource(SEED);
const action: FormAction = formAction.parse(generate(formAction, { seed: SEED }));
const update: A2UIServerMessage = { version: A2UI_VERSION, updateDataModel: { surfaceId: action.surfaceId, path: `/${random.key()}`, value: [] } };

/** A fetch answering with one status and JSON body, recording what it was sent. */
function answering(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const send: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { send, calls };
}

describe(`postAction (seed ${SEED})`, () => {
  it('posts the action and returns the messages', async () => {
    const { send, calls } = answering(200, { messages: [update] });
    expect(await postAction('/api/chat', action, { fetch: send })).toEqual({ kind: 'ok', messages: [update] });
    expect(calls[0]?.url).toBe('/api/chat/actions');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ action });
  });

  it("sends the body's SHA-256 and the trace parent it is given, and reports the status", async () => {
    const { send, calls } = answering(400, { error: 'invalid_input' });
    const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
    const statuses: number[] = [];
    await postAction('/api/chat', action, { traceparent, onStatus: (status) => statuses.push(status), fetch: send });
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get('x-amz-content-sha256')).toBe(createHash('sha256').update(String(calls[0]?.init?.body)).digest('hex'));
    expect(headers.get('traceparent')).toBe(traceparent);
    expect(statuses).toEqual([400]);
  });

  it("returns a refused action's field refusals as descriptors, for the page to format", async () => {
    const fieldErrors = {
      [random.key()]: { id: FIELD_MESSAGE_KEYS.Contracts.Data.Fields.Required },
      [random.key()]: messageDescriptor.parse(generate(messageDescriptor, { seed: SEED })),
    };
    const { send } = answering(400, { error: 'invalid_input', fieldErrors });
    expect(await postAction('/api/chat', action, { fetch: send })).toEqual({ kind: 'invalid', fieldErrors });
  });

  it('reports a Form already completed (409) as a conflict', async () => {
    const { send } = answering(409, { error: 'conflict' });
    expect(await postAction('/api/chat', action, { fetch: send })).toEqual({ kind: 'conflict' });
  });

  it.each<[string, number, unknown, string]>([
    ['an error code', 404, { error: 'not_found' }, 'not_found'],
    ['a 400 without field refusals', 400, { error: 'invalid_input' }, 'invalid_input'],
    // Words are the page's to choose (#239), so a refusal sent as text is off the contract
    ['field refusals sent as text', 400, { error: 'invalid_input', fieldErrors: { [random.key()]: random.word() } }, 'internal'],
    ['an error body off the contract', 500, { [random.key()]: true }, 'internal'],
    ['a reply off the contract', 200, { messages: [{ [random.key()]: random.word() }] }, 'invalid_response'],
  ])('reports %s as a failure', async (_label, status, body, failure) => {
    const { send } = answering(status, body);
    expect(await postAction('/api/chat', action, { fetch: send })).toEqual({ kind: 'failed', failure });
  });

  it('reports a network failure', async () => {
    const send: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await postAction('/api/chat', action, { fetch: send })).toEqual({ kind: 'failed', failure: 'network' });
  });
});
