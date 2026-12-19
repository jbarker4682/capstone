import { mkdtempSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { postRequest, runProcess, type Sink } from '../exec.ts';

// A local server that echoes the request body in two parts, `gapMs` apart, after `delayMs`.
async function server(delayMs: number, gapMs = 0): Promise<{ url: string; close: () => Promise<void> }> {
  return listen(createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      setTimeout(() => {
        response.writeHead(201, { 'x-request-id': 'req-1' });
        response.write(`got ${Buffer.concat(chunks).toString('utf8')}`);
        setTimeout(() => response.end(` as ${request.headers['content-type'] ?? ''}`), gapMs);
      }, delayMs);
    });
  }));
}

// A local server that starts a reply, then drops the connection.
async function cutServer(): Promise<{ url: string; close: () => Promise<void> }> {
  return listen(createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      response.writeHead(200);
      response.write('part');
      setTimeout(() => response.socket?.destroy(), 50);
    });
  }));
}

async function listen(http: Server): Promise<{ url: string; close: () => Promise<void> }> {
  await new Promise<void>((done) => http.listen(0, '127.0.0.1', done));
  const address = http.address();
  if (address === null || typeof address === 'string') {throw new Error('the test server has no port');}
  const { port } = address;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    close: () => new Promise((done) => {
      http.closeAllConnections();
      http.close(() => done());
    }),
  };
}

// A sink that keeps what it is given.
function collect(): { sink: Sink; reply: { status: number | undefined; headers: IncomingHttpHeaders | undefined; chunks: string[] } } {
  const reply: { status: number | undefined; headers: IncomingHttpHeaders | undefined; chunks: string[] } = { status: undefined, headers: undefined, chunks: [] };
  return {
    reply,
    sink: {
      response: (status, headers) => {
        reply.status = status;
        reply.headers = headers;
      },
      data: (chunk) => reply.chunks.push(chunk.toString('utf8')),
    },
  };
}

describe('postRequest', () => {
  it('gives the sink the status, the headers, and each part of the reply as it arrives', async () => {
    const local = await server(100, 200);
    const { sink, reply } = collect();
    try {
      await postRequest(local.url, { headers: { 'Content-Type': 'application/json' }, body: '{"a":1}', idleMs: 1000, sink });
      expect(reply.status).toBe(201);
      expect(reply.headers?.['x-request-id']).toBe('req-1');
      expect(reply.chunks).toEqual(['got {"a":1}', ' as application/json']);
    } finally {
      await local.close();
    }
  });

  it.each([
    ['before the reply starts', 5000, 0],
    ['between two parts of the reply', 0, 5000],
  ])('rejects a connection that goes quiet %s', async (_case, delayMs, gapMs) => {
    const local = await server(delayMs, gapMs);
    try {
      await expect(postRequest(local.url, { headers: {}, body: '{}', idleMs: 200, sink: collect().sink })).rejects.toThrow('no data for 0.2 s');
    } finally {
      await local.close();
    }
  });

  it('rejects a reply cut off partway, after giving the sink the part that arrived, and leaves no timer running', async () => {
    const local = await cutServer();
    const { sink, reply } = collect();
    const timers = () => process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
    try {
      const before = timers();
      await expect(postRequest(local.url, { headers: {}, body: '{}', idleMs: 60_000, sink })).rejects.toThrow();
      expect(reply.chunks.join('')).toBe('part');
      expect(timers()).toBe(before);
    } finally {
      await local.close();
    }
  });

  it("rejects with Node's own error, so its code is kept", async () => {
    const local = await server(0);
    await local.close();
    await expect(postRequest(local.url, { headers: {}, body: '{}', idleMs: 5000, sink: collect().sink })).rejects.toMatchObject({ code: 'ECONNREFUSED', syscall: 'connect' });
  });
});

describe('runProcess', () => {
  const options = { cwd: tmpdir(), env: { PATH: process.env['PATH'] ?? '' } };

  it('sends its input to the process on stdin', async () => {
    // git hash-object --stdin prints the hash of what it reads, so the hash proves the input arrived whole.
    const result = await runProcess('git', ['hash-object', '--stdin'], { ...options, input: 'consult bundle\n' });
    expect(result).toEqual({ code: 0, stdout: '5d8424983e3c13dc935a162dee745ce92b113633\n', stderr: '' });
  });

  it('gives each piece of output to onOutput as it arrives', async () => {
    const pieces: string[] = [];
    await runProcess('git', ['hash-object', '--stdin'], { ...options, input: 'consult bundle\n', onOutput: (stream, chunk) => pieces.push(`${stream}:${chunk}`) });
    expect(pieces.join('')).toBe('stdout:5d8424983e3c13dc935a162dee745ce92b113633\n');
  });

  it('says why a command could not start', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'no-commands-'));
    const result = await runProcess('claude', ['--version'], { cwd: tmpdir(), env: { PATH: empty } });
    expect(result.spawnError).toMatchObject({ code: 'ENOENT', syscall: 'spawn claude', path: 'claude' });
  });
});
