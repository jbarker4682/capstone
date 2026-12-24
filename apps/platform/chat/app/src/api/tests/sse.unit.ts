import { createServer, type ServerResponse } from 'node:http';
import { PRIVATE_CACHE_CONTROL } from '../../server.ts';
import { startEventStream, startHeartbeat, writeEvent } from '../sse.ts';

/** Serves one response written by `write`, and returns what a client receives. */
async function receive(write: (response: ServerResponse) => Promise<void>): Promise<{ headers: Headers; body: string }> {
  const server = createServer((_request, response) => {
    void write(response).then(() => response.end());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (address === null || typeof address === 'string') {throw new Error('the server has no port');}
    const reply = await fetch(`http://127.0.0.1:${address.port}/`);
    return { headers: reply.headers, body: await reply.text() };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('the event stream', () => {
  it('opens as an event stream no cache may keep and writes each event as a name and one JSON data line', async () => {
    const data = { phase: 'thinking', note: 'two\nlines' };
    const { headers, body } = await receive(async (response) => {
      startEventStream(response);
      writeEvent(response, 'progress', data);
    });
    expect(headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
    expect(body).toBe(`event: progress\ndata: ${JSON.stringify(data)}\n\n`);
  });

  it('writes a ping comment while the heartbeat runs, and none after it stops', async () => {
    const { body } = await receive(async (response) => {
      startEventStream(response);
      const stop = startHeartbeat(response, 5);
      await new Promise((resolve) => setTimeout(resolve, 30));
      stop();
      writeEvent(response, 'answer', {});
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(body).toMatch(/^(: ping\n\n)+event: answer\ndata: \{\}\n\n$/);
  });
});
