import type { Server } from 'node:http';
import { Writable } from 'node:stream';
import { createLogger } from 'platform-shared-logging';
import { meResponse } from 'runtime-agnostic-chat-contracts';
import { generate } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../tests/support/generated-data.ts';
import type { Caller } from '../../auth/auth-strategy.ts';
import { createAppServer } from '../../server.ts';
import { meRoute } from '../me.ts';

let server: Server;

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

async function serveFor(caller: Caller): Promise<string> {
  const quiet = createLogger({ name: 'test', level: 'error', stream: new Writable({ write: (_chunk, _encoding, done) => done() }) });
  server = createAppServer({ logger: quiet, resolveCaller: () => Promise.resolve({ ok: true, caller }), routes: [meRoute()] });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  return `http://127.0.0.1:${address.port}`;
}

describe.each(SEEDS)('GET /me (seed %i)', (seed) => {
  it("answers 200 with the resolved caller's fields, in the meResponse shape", async () => {
    // A generated caller: the route works for anyone the sign-in option resolves
    const caller = meResponse.parse(generate(meResponse, { seed }));
    const response = await fetch(`${await serveFor(caller)}/me`);
    const body: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(meResponse.parse(body)).toEqual(caller);
    expect(body).toEqual(caller);
  });
});
