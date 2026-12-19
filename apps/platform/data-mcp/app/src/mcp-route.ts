import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { ResolvedAccess } from 'platform-shared-fin-data';
import { InternalContextError, verifyInternalContext, type ReplayCache } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import type { Database } from 'platform-shared-postgres';
import { inSpan } from 'platform-shared-tracing';
import { APP_ID, registerDataTools } from './data-tools.ts';
import { sendJson, type Handler } from './server.ts';

export const MCP_PATH = '/mcp';

/** MCP messages are small JSON-RPC requests; anything larger is refused before it is read in full. */
export const BODY_LIMIT_BYTES = 64 * 1024;

export interface McpRouteOptions {
  /**
   * The internal context secrets a signature may match: the current one, and the previous one while it rotates. Read
   * on first use, so the service starts without them (only paths are checked).
   */
  readonly secrets: () => Promise<readonly Uint8Array[]>;
  /** The read-only `fin_rdr_lgn` pool, created on first use. */
  readonly database: () => Promise<Database>;
  readonly replayCache: ReplayCache;
  /**
   * What a signed role may do in the data this service reads; undefined for a role with no access there. Handed in by
   * the composition module, so this route names no role (ADR 0090).
   */
  readonly roleAccess: (role: string) => ResolvedAccess | undefined;
  readonly appVersion: string;
  readonly tableRowLimit: number;
  readonly logger: Logger;
  /** Milliseconds since the epoch; tests pass a fixed clock. */
  readonly now?: () => number;
}

// The whole body as bytes, the exact bytes the caller signed; undefined when over the limit
async function readBody(request: IncomingMessage): Promise<Buffer | undefined> {
  const declared = Number(request.headers['content-length']);
  let tooLarge = Number.isFinite(declared) && declared > BODY_LIMIT_BYTES;
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    if (!(chunk instanceof Buffer) || tooLarge) {continue;}
    size += chunk.length;
    if (size > BODY_LIMIT_BYTES) {tooLarge = true;}
    else {chunks.push(chunk);}
  }
  return tooLarge ? undefined : Buffer.concat(chunks);
}

// The Web-standard transport is used, not the Node one: the Node class types its handlers as possibly undefined, which
// its own Transport interface does not allow under exactOptionalPropertyTypes; the Web class declares them as that
// interface does. Its Request needs only the headers, since the body is passed already read and parsed
function webHeaders(headers: IncomingHttpHeaders): Headers {
  const web = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === 'string') {web.append(name, value);}
    else if (Array.isArray(value)) {for (const item of value) {web.append(name, item);}}
  }
  return web;
}

function parseJson(body: Buffer): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(body.toString('utf8')) };
  } catch {
    return { ok: false };
  }
}

/**
 * `POST /mcp`: stateless Streamable HTTP (spec 012 contracts/mcp-server.md). The signed internal context is checked
 * first, so a missing, forged, expired, or replayed one never reaches a tool or the database, and then its role, so a
 * role with no access gets 403 `unknown_role` (spec 014); then each request gets
 * its own server, whose tools read for the user that context names. `GET` and `DELETE` (the session stream and
 * session end) get 405: the server keeps no session.
 */
export function mcpRoute(options: McpRouteOptions): Handler {
  const { secrets, database, replayCache, roleAccess, appVersion, tableRowLimit, logger, now = Date.now } = options;
  return async (request, response) => {
    if (request.method !== 'POST') {
      response.setHeader('allow', 'POST');
      sendJson(response, 405, { error: 'method not allowed' });
      return;
    }
    const body = await readBody(request);
    if (body === undefined) {
      sendJson(response, 413, { error: 'payload too large' });
      return;
    }
    let signed: { userId: string; role: string; traceparent: string };
    try {
      signed = verifyInternalContext(request.headers, { method: 'POST', path: MCP_PATH, body }, { secrets: await secrets(), replayCache, now: now() });
    } catch (error) {
      if (!(error instanceof InternalContextError)) {throw error;}
      // The reason only; never a header, which would repeat the signature or the user
      logger.warn('internal context refused', { reason: error.reason });
      sendJson(response, error.status, { error: error.reason });
      return;
    }
    // The signed traceparent, not the raw header, which anyone could set: the reads join the caller's turn
    const traceId = signed.traceparent.split('-')[1] ?? '';
    // A role row is not access: a role with none here (a system role, say) is refused before any tool or database use.
    // The role itself is not logged; the trace id finds the turn that signed it
    if (roleAccess(signed.role) === undefined) {
      logger.warn('internal context refused', { reason: 'unknown_role', traceId });
      sendJson(response, 403, { error: 'unknown_role' });
      return;
    }
    const message = parseJson(body);
    if (!message.ok) {
      sendJson(response, 400, { error: 'invalid_input' });
      return;
    }
    await inSpan('mcp.request', { parent: { traceparent: signed.traceparent }, attributes: { 'app.id': APP_ID } }, async () => {
      const server = new McpServer({ name: APP_ID, version: appVersion });
      registerDataTools(server, { database, userId: signed.userId, traceId, appVersion, tableRowLimit, logger });
      // No sessionIdGenerator: without one the transport keeps no session (stateless), as the SDK documents; JSON
      // replies, not a stream, so each reply is whole when written
      const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
      try {
        await server.connect(transport);
        const reply = await transport.handleRequest(new Request(new URL(MCP_PATH, 'http://localhost'), { method: 'POST', headers: webHeaders(request.headers) }), {
          parsedBody: message.value,
        });
        response.writeHead(reply.status, Object.fromEntries(reply.headers));
        response.end(Buffer.from(await reply.arrayBuffer()));
      } finally {
        await transport.close();
        await server.close();
      }
    });
  };
}
