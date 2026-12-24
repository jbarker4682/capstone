import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { Sink, Poster } from '../types.ts';

// node:https, not fetch: fetch gives up after 300 seconds without response headers, and a reviewer that does
// not stream sends none until its whole answer is written (#116). The idle limit catches a connection that a
// network hop dropped without telling either end: the server finishes and bills, and nothing more arrives.
// TCP keep-alive probes keep a quiet connection from looking dead to WSL2's NAT and home routers.
function call(url: string, headers: Record<string, string>, body: string, idleMs: number, sink: Sink): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let idle: NodeJS.Timeout | undefined;
    // Every failure clears the idle timer, so a dropped connection never keeps the process waiting.
    const fail = (error: Error) => {
      clearTimeout(idle);
      reject(error);
    };
    const stop = (error: Error) => {
      clearTimeout(idle);
      outgoing.destroy(error);
    };
    const quiet = () => {
      clearTimeout(idle);
      idle = setTimeout(() => stop(new Error(`no data for ${idleMs / 1000} s`)), idleMs);
    };
    const send = new URL(url).protocol === 'http:' ? httpRequest : httpsRequest;
    const outgoing = send(url, { method: 'POST', headers: { ...headers, 'Content-Length': String(Buffer.byteLength(body)) } }, (response) => {
      quiet();
      sink.response(response.statusCode ?? 0, response.headers);
      response.on('data', (chunk: Buffer) => {
        quiet();
        sink.data(chunk);
      });
      response.on('error', fail);
      response.on('end', () => {
        clearTimeout(idle);
        resolve();
      });
    });
    outgoing.on('socket', (socket) => socket.setKeepAlive(true, KEEP_ALIVE_MS));
    quiet();
    outgoing.on('error', fail);
    outgoing.end(body);
  });
}

const KEEP_ALIVE_MS = 30_000;

export const postRequest: Poster = (url, { headers, body, idleMs, sink }) => call(url, headers, body, idleMs, sink);
