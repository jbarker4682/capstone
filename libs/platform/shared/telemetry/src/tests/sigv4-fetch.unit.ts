import { createHash } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { sigv4Fetch } from '../sigv4-fetch.ts';

const credentials = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'not-a-real-secret' };
const REGION = 'us-east-1';
const SERVICE = 'lambda';

// A local server standing in for the Function URL: it keeps what arrived
const received: { headers: IncomingHttpHeaders; body: string; url: string | undefined }[] = [];
let server: Server;
let url: string;

beforeAll(async () => {
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      received.push({ headers: request.headers, body: Buffer.concat(chunks).toString('utf8'), url: request.url });
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  url = `http://127.0.0.1:${address.port}/mcp`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('sigv4Fetch', () => {
  it('signs the request for the service and region, covering the headers already set, and sends the body unchanged', async () => {
    const body = '{"jsonrpc":"2.0","method":"tools/list","id":1}';
    const reply = await sigv4Fetch({ service: SERVICE, region: REGION, credentials })(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-capstone-context': 'signed-context' },
      body,
    });

    expect(reply.status).toBe(200);
    const [request] = received;
    expect(request?.body).toBe(body);
    expect(request?.url).toBe('/mcp');
    const authorization = String(request?.headers.authorization);
    expect(authorization).toMatch(new RegExp(`^AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/\\d{8}/${REGION}/${SERVICE}/aws4_request, `));
    const signedHeaders = /SignedHeaders=([^,]+)/.exec(authorization)?.[1]?.split(';') ?? [];
    expect(signedHeaders).toEqual(expect.arrayContaining(['host', 'content-type', 'x-capstone-context']));
    expect(request?.headers['x-capstone-context']).toBe('signed-context');
    expect(request?.headers['x-amz-content-sha256']).toBe(createHash('sha256').update(body).digest('hex'));
  });

  it('refuses a body that is not text, since it could not be signed as sent', async () => {
    await expect(sigv4Fetch({ service: SERVICE, region: REGION, credentials })(url, { method: 'POST', body: new Uint8Array([1]) })).rejects.toThrow(TypeError);
  });
});
