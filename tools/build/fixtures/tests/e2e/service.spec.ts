import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { expect, test } from 'tools-test-e2e';
import { deploy, freePort, installedVersion, outputOf, startService, stop } from './deploy.ts';

test('lists exactly the external packages at their installed versions', () => {
  const manifest: unknown = JSON.parse(readFileSync(join(outputOf('service'), 'package.json'), 'utf8'));
  expect(manifest).toEqual({
    name: 'sample-service',
    version: '0.0.1',
    private: true,
    type: 'module',
    main: 'main.js',
    dependencies: {
      '@modelcontextprotocol/sdk': installedVersion('@modelcontextprotocol/sdk', 'service'),
      zod: installedVersion('zod', 'service'),
    },
  });
  const main = readFileSync(join(outputOf('service'), 'main.js'), 'utf8');
  expect(main).not.toMatch(/from\s*["']sample-lib["']/);
});

test('answers REST and MCP after a deploy install', async ({ request }, testInfo) => {
  const dir = deploy('service', testInfo.outputDir);
  const port = await freePort();
  const service = await startService(dir, port);
  const base = `http://127.0.0.1:${port}`;
  try {
    await test.step('REST greeting', async () => {
      const response = await request.get(`${base}/api/greeting?name=Ada`);
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ message: 'Hello, Ada' });
    });

    await test.step('MCP greet tool', async () => {
      const client = new Client({ name: 'tools-build-e2e', version: '0.0.1' });
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
      try {
        const { tools } = await client.listTools();
        expect(tools.map((tool) => tool.name)).toEqual(['greet']);
        const result = await client.callTool({ name: 'greet', arguments: { name: 'Ada' } });
        expect(result.content).toEqual([{ type: 'text', text: 'Hello, Ada' }]);
      } finally {
        await client.close();
      }
    });
  } finally {
    await stop(service);
  }
});
