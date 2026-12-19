import { createServer } from 'node:http';
import { startTokenEndpoint, type TokenEndpoint, type TokenReplier } from 'tools-test-isolated/oauth';
import { exchangeCode, type CodeGrant, type ExchangeSettings } from '../token-exchange.ts';

const GRANT: CodeGrant = { code: 'test-code', codeVerifier: 'test-verifier' };
const unavailable = { ok: false, refusal: { error: 'unavailable', reason: 'token_endpoint' } };

let endpoint: TokenEndpoint | undefined;

afterEach(async () => {
  await endpoint?.close();
  endpoint = undefined;
});

async function settingsFor(reply: TokenReplier): Promise<ExchangeSettings> {
  endpoint = await startTokenEndpoint(reply);
  return { domain: endpoint.url, clientId: 'test-client-id', redirectUri: 'https://demo.example.test/capstone' };
}

// A free port with nothing listening on it
async function closedPort(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  return `http://127.0.0.1:${address.port}`;
}

describe('exchangeCode', () => {
  it("sends the authorization-code grant's fields and gives the access token and its lifetime", async () => {
    const settings = await settingsFor(() => ({
      status: 200,
      body: { access_token: 'access', id_token: 'id', refresh_token: 'refresh', token_type: 'Bearer', expires_in: 3600 },
    }));

    await expect(exchangeCode(settings, GRANT)).resolves.toEqual({ ok: true, accessToken: 'access', expiresIn: 3600 });
    expect(endpoint?.requests).toEqual([
      { grant_type: 'authorization_code', client_id: settings.clientId, code: GRANT.code, code_verifier: GRANT.codeVerifier, redirect_uri: settings.redirectUri },
    ]);
  });

  it('refuses the code as unauthorized when the endpoint answers 400', async () => {
    const settings = await settingsFor(() => ({ status: 400, body: { error: 'invalid_grant' } }));

    await expect(exchangeCode(settings, GRANT)).resolves.toEqual({ ok: false, refusal: { error: 'unauthorized', reason: 'code_refused' } });
  });

  it.each<[string, TokenReplier]>([
    ['a 500', () => ({ status: 500, body: { error: 'internal' } })],
    ['a reply without access_token', () => ({ status: 200, body: { expires_in: 3600 } })],
    ['a lifetime that is not a whole number of seconds', () => ({ status: 200, body: { access_token: 'access', expires_in: 'soon' } })],
  ])('answers unavailable for %s', async (_case, reply) => {
    await expect(exchangeCode(await settingsFor(reply), GRANT)).resolves.toEqual(unavailable);
  });

  it('answers unavailable for a reply slower than the timeout', async () => {
    const settings = await settingsFor(() => ({ status: 200, body: { access_token: 'access', expires_in: 3600 }, delayMs: 2000 }));

    await expect(exchangeCode(settings, GRANT, { timeoutMs: 50 })).resolves.toEqual(unavailable);
  });

  it('answers unavailable when nothing listens at the domain', async () => {
    const settings = { domain: await closedPort(), clientId: 'test-client-id', redirectUri: 'https://demo.example.test/capstone' };

    await expect(exchangeCode(settings, GRANT)).resolves.toEqual(unavailable);
  });
});
