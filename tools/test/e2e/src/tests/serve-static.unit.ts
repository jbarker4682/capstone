import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVE_STATIC_BIN = resolve(dirname(fileURLToPath(import.meta.url)), '../../bin/serve-static.js');

interface HttpReply {
  /** HTTP status code returned by the server. @example 200 */
  readonly status: number;
  /** Value of the response content-type header, when present. @example 'text/html; charset=utf-8' */
  readonly contentType: string | undefined;
  /** UTF-8 response body. @example '<h1>ok</h1>' */
  readonly body: string;
}

async function freePort(): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const probe = createServer();
    probe.once('error', rejectPort);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        probe.close();
        rejectPort(new Error('Could not determine ephemeral port'));
        return;
      }
      const { port } = address;
      probe.close((error) => {
        if (error !== undefined) {
          rejectPort(error);
          return;
        }
        resolvePort(port);
      });
    });
  });
}

async function rawGet(port: number, path: string): Promise<HttpReply> {
  return new Promise((resolveReply, rejectReply) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'GET' }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });
      res.on('end', () => {
        resolveReply({
          status: res.statusCode ?? 0,
          contentType: res.headers['content-type'],
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', rejectReply);
    req.end();
  });
}

async function waitUntilListening(port: number, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`serve-static exited early with code ${child.exitCode}`);
    }
    try {
      await rawGet(port, '/');
      return;
    } catch {
      await new Promise((done) => {
        setTimeout(done, 25);
      });
    }
  }
  throw new Error(`serve-static did not listen on 127.0.0.1:${port} in time`);
}

describe('serve-static bin', () => {
  let baseDir: string;
  let serverProcess: ChildProcess;
  let port: number;

  beforeAll(async () => {
    baseDir = mkdtempSync(join(tmpdir(), 'tools-test-e2e-serve-static-'));
    const rootDir = join(baseDir, 'root');
    const siblingDir = join(baseDir, 'root-secret');
    mkdirSync(rootDir, { recursive: true });
    mkdirSync(siblingDir, { recursive: true });
    writeFileSync(join(rootDir, 'index.html'), '<h1>fixture</h1>');
    writeFileSync(join(rootDir, 'app.js'), 'export const ok = true;\n');
    writeFileSync(join(siblingDir, 'leak.txt'), 'top-secret');

    port = await freePort();
    serverProcess = spawn(process.execPath, [SERVE_STATIC_BIN, rootDir, String(port)], { stdio: 'ignore' });
    await waitUntilListening(port, serverProcess);
  });

  afterAll(async () => {
    if (serverProcess.exitCode === null) {
      await new Promise<void>((done) => {
        serverProcess.once('exit', () => {
          done();
        });
        serverProcess.kill('SIGTERM');
      });
    }
    rmSync(baseDir, { recursive: true, force: true });
  });

  it('serves index.html for root and static files inside the root directory', async () => {
    const indexReply = await rawGet(port, '/');
    expect(indexReply.status).toBe(200);
    expect(indexReply.contentType).toBe('text/html; charset=utf-8');
    expect(indexReply.body).toBe('<h1>fixture</h1>');

    const scriptReply = await rawGet(port, '/app.js');
    expect(scriptReply.status).toBe(200);
    expect(scriptReply.contentType).toBe('text/javascript');
    expect(scriptReply.body).toBe('export const ok = true;\n');
  });

  it('blocks sibling-directory prefix traversal via percent-encoded slash with 403', async () => {
    const siblingTraversal = await rawGet(port, '/%2e%2e%2froot-secret%2fleak.txt');
    expect(siblingTraversal.status).toBe(403);
    expect(siblingTraversal.body).toBe('');

    const parentTraversal = await rawGet(port, '/%2e%2e%2f..%2fetc%2fpasswd');
    expect(parentTraversal.status).toBe(403);
    expect(parentTraversal.body).toBe('');
  });

  it('never serves files from a sibling directory when URL parsing clamps dot segments', async () => {
    const rawTraversal = await rawGet(port, '/../root-secret/leak.txt');
    expect(rawTraversal.status).toBe(404);
    expect(rawTraversal.body).not.toContain('top-secret');

    const encodedDots = await rawGet(port, '/%2e%2e/root-secret/leak.txt');
    expect(encodedDots.status).toBe(404);
    expect(encodedDots.body).not.toContain('top-secret');
  });

  it('returns 400 for malformed percent-encoding and 404 for missing files', async () => {
    const malformed = await rawGet(port, '/%E0%A4%A');
    expect(malformed.status).toBe(400);

    const missing = await rawGet(port, '/missing.js');
    expect(missing.status).toBe(404);
  });
});
