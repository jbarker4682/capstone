import type { Server } from 'node:http';
import { createFakeOllama, parseReplies } from 'tools-test-e2e/fake-ollama';
import type { ChatMessage } from 'runtime-agnostic-shared-model-contracts';
import { createModelClient } from '../client.ts';

// The e2e runs point the app's client at fake-ollama, so the two must agree on the wire format (critique R2-C8)
let server: Server;
let host: string;

beforeAll(async () => {
  server = createFakeOllama(parseReplies({ replies: { 'list expenses': ['first', 'second'] }, default: 'fallback' }));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (typeof address !== 'object' || address === null) {throw new Error('fake-ollama is not listening on a TCP port');}
  host = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((done) => server.close(() => done()));
});

test('a retry with the same first user message gets the next reply', async () => {
  const client = createModelClient({ host, model: 'qwen' });
  const prompt: ChatMessage[] = [
    { role: 'system', content: 'rules' },
    { role: 'user', content: 'list expenses' },
  ];
  expect(await client.chat({ messages: prompt })).toEqual({ content: 'first', toolCalls: [] });
  const retry: ChatMessage[] = [...prompt, { role: 'assistant', content: 'first' }, { role: 'user', content: 'fix it' }];
  expect(await client.chat({ messages: retry })).toEqual({ content: 'second', toolCalls: [] });
});
