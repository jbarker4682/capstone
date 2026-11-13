import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'tools-test-e2e';
import { SERVICE_SETTINGS } from './service-settings.ts';

const MAIN = fileURLToPath(new URL('../../../../../../dist/apps/platform/chat/app/main.js', import.meta.url));

test('reports health and echoes x-request-id', async ({ request }) => {
  const response = await request.get('/health', { headers: { 'x-request-id': 'e2e-1' } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
  expect(response.headers()['x-request-id']).toBe('e2e-1');
});

// Started directly, not through the web server, to see the exit code and stderr of a refused start; with every other
// setting valid, so PORT is the only reason it refuses
test('refuses to start with an invalid PORT, naming it', () => {
  const run = spawnSync(process.execPath, [MAIN], { env: { ...process.env, ...SERVICE_SETTINGS, PORT: 'x' }, encoding: 'utf8' });
  expect(run.status).toBe(1);
  expect(run.stderr).toContain('PORT');
});

// Spec 013 FR-017: the browser's trace is continued, and the response names this request's span in it
test('continues a traceparent and echoes it with its own span id', async ({ request }) => {
  const response = await request.get('/health', { headers: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' } });
  const echoed = response.headers()['traceparent'];
  expect(echoed).toMatch(/^00-0af7651916cd43dd8448eb211c80319c-[0-9a-f]{16}-01$/);
  expect(echoed).not.toContain('b7ad6b7169203331');
});

const browserSpan = {
  traceId: '0af7651916cd43dd8448eb211c80319c',
  spanId: 'b7ad6b7169203331',
  name: 'load page',
  startTimeUnixNano: '1762800000000000000',
  endTimeUnixNano: '1762800001000000000',
};

// Spec 013 contracts/aws-infra-and-cli.md 4.3; the 429 case stays a unit test, since a burst here would rate-limit
// the other tests on the shared server
test('relays browser spans: 202 with the count, 400 for an invalid payload, 413 over 64 KiB', async ({ request }) => {
  const accepted = await request.post('/traces', { data: { spans: [browserSpan] } });
  expect(accepted.status()).toBe(202);
  expect(await accepted.json()).toEqual({ status: 'accepted', relayed: 1 });

  const invalid = await request.post('/traces', { data: { spans: [{ ...browserSpan, traceId: 'nope' }] } });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toEqual({ error: 'invalid_trace_payload' });

  const tooLarge = await request.post('/traces', { data: { spans: [browserSpan], padding: 'x'.repeat(64 * 1024) } });
  expect(tooLarge.status()).toBe(413);
  expect(await tooLarge.json()).toEqual({ error: 'payload_too_large' });
});
