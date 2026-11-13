import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { captureSpans, type SpanCapture } from 'tools-observability';
import {
  createModelClient,
  type ChatMessage,
  ModelConfigError,
  ModelResponseError,
  ModelTimeoutError,
  ModelUnavailableError,
} from '../index.ts';

type Handler = (body: unknown, res: ServerResponse) => void;

let server: Server;
let host: string;
let handler: Handler;
let received: unknown;

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk: Buffer) => (text += chunk.toString()));
    req.on('end', () => resolve(JSON.parse(text)));
    req.on('error', reject);
  });
}

function portOf(listening: Server): number {
  const address = listening.address();
  if (typeof address === 'object' && address !== null) return address.port;
  throw new Error('server is not listening on a TCP port');
}

function answer(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

beforeAll(async () => {
  server = createServer((req, res) => {
    void readJson(req).then((body) => {
      received = body;
      handler(body, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  host = `http://127.0.0.1:${portOf(server)}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const messages: ChatMessage[] = [{ role: 'user', content: 'hello' }];

describe('createModelClient', () => {
  it('returns the reply text and sends a non-streamed, non-thinking, deterministic request', async () => {
    handler = (_body, res) => answer(res, 200, { model: 'm', message: { role: 'assistant', content: 'hi' }, done: true });
    const client = createModelClient({ host, model: 'm' });
    expect(await client.chat({ messages, format: { type: 'object' } })).toBe('hi');
    expect(received).toMatchObject({
      model: 'm',
      messages,
      stream: false,
      think: false,
      options: { temperature: 0 },
      format: { type: 'object' },
    });
  });

  it('reports a non-2xx answer with its status', async () => {
    handler = (_body, res) => answer(res, 500, { error: 'model failed' });
    const error = await createModelClient({ host, model: 'm' }).chat({ messages }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelResponseError);
    expect(error).toMatchObject({ status: 500 });
  });

  it('reports a body without message.content', async () => {
    handler = (_body, res) => answer(res, 200, { model: 'm', done: true });
    await expect(createModelClient({ host, model: 'm' }).chat({ messages })).rejects.toBeInstanceOf(ModelResponseError);
  });

  it('gives up on a reply slower than timeoutMs', async () => {
    handler = (_body, res) => {
      setTimeout(() => answer(res, 200, { message: { role: 'assistant', content: 'late' } }), 1000);
    };
    const client = createModelClient({ host, model: 'm', timeoutMs: 200 });
    await expect(client.chat({ messages })).rejects.toBeInstanceOf(ModelTimeoutError);
  });

  it('stops when the caller aborts', async () => {
    handler = (_body, res) => {
      setTimeout(() => answer(res, 200, { message: { role: 'assistant', content: 'late' } }), 1000);
    };
    const controller = new AbortController();
    const reply = createModelClient({ host, model: 'm' }).chat({ messages, signal: controller.signal });
    controller.abort();
    await expect(reply).rejects.toBeInstanceOf(ModelTimeoutError);
  });

  it('reports a server that cannot be reached', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = portOf(closed);
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    const client = createModelClient({ host: `http://127.0.0.1:${port}`, model: 'm' });
    await expect(client.chat({ messages })).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it('rejects a host that is not a URL before any request', () => {
    expect(() => createModelClient({ host: 'not a url', model: 'm' })).toThrow(ModelConfigError);
  });
});

describe('chat spans (spec 013 FR-017)', () => {
  let capture: SpanCapture;

  beforeEach(() => {
    capture = captureSpans();
  });

  afterEach(async () => {
    await capture.stop();
  });

  it('makes one client span per call with the generative AI attributes and no message text', async () => {
    handler = (_body, res) => answer(res, 200, { model: 'm', message: { role: 'assistant', content: 'hi' }, done: true });

    await createModelClient({ host, model: 'm' }).chat({ messages });

    const [span] = capture.spans();
    expect(span?.name).toBe('chat m');
    expect(span?.attributes).toEqual({ 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'ollama', 'gen_ai.request.model': 'm' });
  });

  it("marks a failed call's span with the error's class", async () => {
    handler = (_body, res) => answer(res, 500, { error: 'model failed' });

    await expect(createModelClient({ host, model: 'm' }).chat({ messages })).rejects.toBeInstanceOf(ModelResponseError);

    expect(capture.spans()[0]?.attributes['error.type']).toBe('ModelResponseError');
  });
});
