import type { Server } from 'node:http';
import { createFakeOllama, parseReplies } from 'tools-test-e2e/fake-ollama';
import { QWEN_3_6 } from '../../../language-models/qwen-3-6.ts';
import type { ClientMessage } from '../../../types.ts';
import { createOllamaClient } from '../create-ollama-client.ts';

// The e2e runs point the app's client at fake-ollama, so the two must agree on the wire format (critique R2-C8)
let server: Server;
let host: string;

beforeAll(async () => {
  server = createFakeOllama(parseReplies({ replies: { 'list expenses': ['first', 'second'] }, default: 'fallback' }));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (typeof address !== 'object' || address === null) {
    throw new Error('fake-ollama is not listening on a TCP port');
  }
  host = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((done) => server.close(() => done()));
});

test('a retry with the same first user message gets the next reply', async () => {
  const client = createOllamaClient({
    host,
    languageModel: QWEN_3_6,
    providerModelKey: 'qwen',
  });
  const prompt: ClientMessage[] = [
    { role: 'system', content: 'rules' },
    { role: 'user', content: 'list expenses' },
  ];
  expect(await client.chat({ messages: prompt })).toEqual({ content: 'first', toolCalls: [] });
  const retry: ClientMessage[] = [...prompt, { role: 'assistant', content: 'first' }, { role: 'user', content: 'fix it' }];
  expect(await client.chat({ messages: retry })).toEqual({ content: 'second', toolCalls: [] });
});
