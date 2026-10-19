import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Server } from 'node:http';
import { createCdnServer } from './serve.ts';

let dir: string;
let server: Server;
let origin: string;

function write(path: string, content: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tools-deploy-'));
  write('capstone/index.html', '<!doctype html>');
  write('registry.json', '{}');
  write('sample/1.0.0/main.js', 'export {}');
  write('outside.js', 'export {}');
  server = createCdnServer(dir);
  // Port 0 lets the OS pick a free port
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((done) => server.close(done));
  rmSync(dir, { recursive: true, force: true });
});

describe('serve-cdn', () => {
  it('serves the host page for every /capstone path', async () => {
    for (const path of ['/capstone', '/capstone/', '/capstone/design-system/deep/link']) {
      const response = await fetch(origin + path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('content-type')).toMatch(/^text\/html/);
      expect(await response.text()).toBe('<!doctype html>');
    }
  });

  it('serves version folders as immutable JavaScript with CORS', async () => {
    const response = await fetch(`${origin}/sample/1.0.0/main.js`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^text\/javascript/);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('lets the registry be cached only briefly', async () => {
    const response = await fetch(`${origin}/registry.json`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^application\/json/);
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
  });

  it('answers 404 for missing files, folders and paths outside the CDN', async () => {
    for (const path of ['/sample/9.9.9/main.js', '/sample/1.0.0/', '/sample/1.0.0/%2e%2e/%2e%2e/%2e%2e/etc/passwd', '/%E0%A4%A']) {
      const response = await fetch(origin + path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
    }
  });
});
