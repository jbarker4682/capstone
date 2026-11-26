import { randomUUID } from 'node:crypto';
import { startTokenEndpoint, TOKEN_PATH, type TokenEndpoint, type TokenReply, type TokenRequestForm } from '../token-endpoint.ts';

const FORM_TYPE = 'application/x-www-form-urlencoded';

function post(endpoint: TokenEndpoint, form: TokenRequestForm, init: RequestInit = {}): Promise<Response> {
  return fetch(`${endpoint.url}${TOKEN_PATH}`, {
    method: 'POST',
    headers: { 'content-type': FORM_TYPE },
    body: new URLSearchParams(form),
    ...init,
  });
}

let endpoint: TokenEndpoint | undefined;
afterEach(async () => {
  await endpoint?.close();
  endpoint = undefined;
});

describe('startTokenEndpoint', () => {
  it('serves on the loopback address', async () => {
    endpoint = await startTokenEndpoint(() => ({ status: 200, body: {} }));
    expect(new URL(endpoint.url).hostname).toBe('127.0.0.1');
  });

  it('records the form, hands it to the replier and answers its status and JSON body', async () => {
    const form = { grant_type: 'authorization_code', code: randomUUID(), redirect_uri: 'https://app.test/cb' };
    const reply = (received: TokenRequestForm): TokenReply => ({ status: 201, body: { echoed: received.code ?? null } });
    endpoint = await startTokenEndpoint(reply);

    const response = await post(endpoint, form);

    expect(endpoint.requests).toEqual([form]);
    const expected = reply(form);
    expect(response.status).toBe(expected.status);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.json()).toEqual(expected.body);
  });

  it('accepts a form content type with parameters', async () => {
    const form = { code: randomUUID() };
    endpoint = await startTokenEndpoint(() => ({ status: 200, body: {} }));
    await post(endpoint, form, { headers: { 'content-type': `${FORM_TYPE}; charset=UTF-8` } });
    expect(endpoint.requests).toEqual([form]);
  });

  it('answers 404, unrecorded and without the replier, for another path or method', async () => {
    const reply = vi.fn(() => ({ status: 200, body: {} }));
    endpoint = await startTokenEndpoint(reply);
    const otherPath = await fetch(`${endpoint.url}/oauth2/other`, { method: 'POST' });
    const otherMethod = await fetch(`${endpoint.url}${TOKEN_PATH}`);
    expect([otherPath.status, otherMethod.status]).toEqual([404, 404]);
    expect(endpoint.requests).toEqual([]);
    expect(reply).not.toHaveBeenCalled();
  });

  it('answers 415, unrecorded, for a body that is not a form', async () => {
    const reply = vi.fn(() => ({ status: 200, body: {} }));
    endpoint = await startTokenEndpoint(reply);
    const response = await post(endpoint, {}, { headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(response.status).toBe(415);
    expect(endpoint.requests).toEqual([]);
    expect(reply).not.toHaveBeenCalled();
  });

  it('answers 500 when the replier throws', async () => {
    endpoint = await startTokenEndpoint(() => {
      throw new Error('replier broke');
    });
    expect((await post(endpoint, { code: randomUUID() })).status).toBe(500);
  });

  it('holds a delayed reply past a caller timeout, and closes with it still waiting', async () => {
    const delayMs = 5_000;
    endpoint = await startTokenEndpoint(() => ({ status: 200, body: {}, delayMs }));
    await expect(post(endpoint, { code: randomUUID() }, { signal: AbortSignal.timeout(delayMs / 50) })).rejects.toThrow();
    expect(endpoint.requests).toHaveLength(1);
    const started = performance.now();
    await endpoint.close();
    endpoint = undefined;
    expect(performance.now() - started).toBeLessThan(delayMs);
  });
});
