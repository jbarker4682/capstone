import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from 'tools-test-e2e';

// The post-deploy smoke test's site-wide checks, run on every site (spec 013 US3 scenario 3, SC-003, T028): every
// registry entry's manifest answers, and the chat API answers health and accepts one relayed browser span. The page
// checks depend on the sign-in gate, so they sit in signed-out.spec.ts and workspace.spec.ts, and
// playwright.smoke.config.ts picks one. One trace id per run goes into both API calls and is printed, so T030 can find
// it in CloudWatch Logs and Transaction Search.
const traceId = randomBytes(16).toString('hex');
const traceparent = `00-${traceId}-${randomBytes(8).toString('hex')}-01`;

interface RegistryEntry {
  id: string;
  location: string;
}

test.beforeEach(() => {
  test.info().annotations.push({ type: 'traceId', description: traceId });
});

test('registry.json lists entries whose manifests all answer', async ({ request, baseURL }) => {
  const response = await request.get('/registry.json');
  expect(response.status()).toBe(200);
  const registry: { entries: RegistryEntry[] } = await response.json();
  expect(registry.entries.length).toBeGreaterThan(0);
  for (const entry of registry.entries) {
    const manifest = await request.get(new URL(`${entry.location}mf-manifest.json`, baseURL).toString());
    expect(manifest.status(), entry.id).toBe(200);
  }
});

test('the chat API answers health with a request id and the caller trace id', async ({ request }) => {
  const response = await request.get('/api/chat/health', { headers: { traceparent } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
  expect(response.headers()['x-request-id']).toBeTruthy();
  // The echoed traceparent carries the server's own span id, under the caller's trace id
  expect(response.headers()['traceparent']).toMatch(new RegExp(`^00-${traceId}-[0-9a-f]{16}-01$`));
});

test('the chat API relays one browser span sent with its body hash', async ({ request }) => {
  const now = BigInt(Date.now()) * 1_000_000n;
  // Span times are decimal strings (contracts/aws-infra-and-cli.md 4.3, R2-C28)
  const body = JSON.stringify({
    spans: [
      {
        traceId,
        spanId: randomBytes(8).toString('hex'),
        name: 'smoke.browser',
        startTimeUnixNano: String(now),
        endTimeUnixNano: String(now + 1_000_000n),
      },
    ],
  });
  // CloudFront origin access control signs a POST to the Lambda URL only with the body hash (C2)
  const response = await request.post('/api/chat/traces', {
    headers: {
      'content-type': 'application/json',
      'x-amz-content-sha256': createHash('sha256').update(body).digest('hex'),
    },
    data: body,
  });
  expect(response.status()).toBe(202);
  expect(await response.json()).toEqual({ status: 'accepted', relayed: 1 });
});
