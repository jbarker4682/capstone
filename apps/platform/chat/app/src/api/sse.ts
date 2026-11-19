import type { ServerResponse } from 'node:http';

/** A comment line every so often while a turn runs, so a gateway's idle timeout doesn't drop a long model call (FR-017). */
export const HEARTBEAT_MS = 15_000;

/** Starts an event stream (spec 012 contracts/http-api.md "SSE Stream"). */
export function startEventStream(response: ServerResponse): void {
  response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
  response.flushHeaders();
}

/** One named event; the data is one JSON line, so it never holds the blank line that ends an event. */
export function writeEvent(response: ServerResponse, name: string, data: unknown): void {
  response.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Writes `: ping` every `everyMs` until the returned stop is called. */
export function startHeartbeat(response: ServerResponse, everyMs = HEARTBEAT_MS): () => void {
  const timer = setInterval(() => {
    if (!response.writableEnded) response.write(': ping\n\n');
  }, everyMs);
  return () => clearInterval(timer);
}
