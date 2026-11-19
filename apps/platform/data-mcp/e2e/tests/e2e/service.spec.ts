import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'tools-test-e2e';

const MAIN = fileURLToPath(new URL('../../../../../../dist/apps/platform/data-mcp/app/main.js', import.meta.url));

test('reports health and echoes x-request-id', async ({ request }) => {
  const response = await request.get('/health', { headers: { 'x-request-id': 'e2e-1' } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
  expect(response.headers()['x-request-id']).toBe('e2e-1');
});

// Started directly, not through the web server, to see the exit code and stderr of a refused start
test('refuses to start with an invalid PORT, naming it', () => {
  const run = spawnSync(process.execPath, [MAIN], { env: { ...process.env, PORT: 'x' }, encoding: 'utf8' });
  expect(run.status).toBe(1);
  expect(run.stderr).toContain('PORT');
});
