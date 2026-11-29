import { meResponse } from 'runtime-agnostic-chat-contracts';
import { generate, randomSource } from 'tools-test-isolated/generate';
import { firstNameOf } from '../me-client.ts';

// Generated people and refusals: the welcome takes the first name the contract carries, and greets without one when
// the call fails in any way

const SEEDS = [1, 2, 3];
const API_URL = '/api/chat';

/** A fetch answering with one status and JSON body, recording what it was sent. */
function answering(status: number, body: unknown) {
  const calls: { url: string; method: string | undefined }[] = [];
  const send: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), method: init?.method });
    return Response.json(body, { status });
  };
  return { send, calls };
}

describe.each(SEEDS)('firstNameOf (seed %i)', (seed) => {
  const random = randomSource(seed);

  it("reads the signed-in person's first name from GET {apiUrl}/me", async () => {
    const me = meResponse.parse(generate(meResponse, { seed }));
    const { send, calls } = answering(200, me);
    expect(await firstNameOf(API_URL, { fetch: send })).toBe(me.firstName);
    expect(calls).toEqual([{ url: `${API_URL}/me`, method: 'GET' }]);
  });

  it('gives no name when the service refuses the call', async () => {
    const { send } = answering(random.pick([401, 404, 500, 503]), { error: random.key() });
    expect(await firstNameOf(API_URL, { fetch: send })).toBeUndefined();
  });

  it('gives no name for a reply off the contract', async () => {
    const { send } = answering(200, { [random.key()]: random.word() });
    expect(await firstNameOf(API_URL, { fetch: send })).toBeUndefined();
  });

  it('gives no name when the request never reaches the service', async () => {
    const send: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await firstNameOf(API_URL, { fetch: send })).toBeUndefined();
  });
});
