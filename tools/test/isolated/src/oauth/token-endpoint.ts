import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';
import { text } from 'node:stream/consumers';
import type { JsonValue } from './jwt-signer.ts';

/** A token request's form fields, by name. */
export type TokenRequestForm = Readonly<Record<string, string>>;

export interface TokenReply {
  status: number;
  body: JsonValue;
  /** Milliseconds to wait before answering, so a caller's timeout can be tested. */
  delayMs?: number;
}

export type TokenReplier = (form: TokenRequestForm) => TokenReply | Promise<TokenReply>;

export interface TokenEndpoint {
  /** The endpoint's origin (`http://127.0.0.1:<port>`); requests go to `${url}${TOKEN_PATH}`. */
  url: string;
  /** Each token request's form, in the order they arrived. */
  requests: readonly TokenRequestForm[];
  /** Stops the server, dropping open connections and any reply still waiting out its delay. */
  close: () => Promise<void>;
}

/** The OAuth 2.0 token endpoint's path, as Cognito serves it. */
export const TOKEN_PATH = '/oauth2/token';

const FORM_TYPE = 'application/x-www-form-urlencoded';

function answer(response: ServerResponse, status: number, body: JsonValue): void {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

/**
 * A local stand-in for an authorization server's token endpoint: `POST /oauth2/token` with a form body is recorded
 * and answered with what `reply` returns. Anything else gets `404`, and a body that is not a form `415`, unrecorded,
 * so a caller sending the wrong request fails its test instead of passing it.
 */
export async function startTokenEndpoint(reply: TokenReplier): Promise<TokenEndpoint> {
  const requests: TokenRequestForm[] = [];
  const delays = new Set<NodeJS.Timeout>();

  const server = createServer((request, response) => {
    if (request.method !== 'POST' || request.url !== TOKEN_PATH) {
      answer(response, 404, { error: 'not_found' });
      return;
    }
    // A media type may carry parameters (`; charset=UTF-8`)
    if (request.headers['content-type']?.split(';')[0]?.trim() !== FORM_TYPE) {
      answer(response, 415, { error: 'unsupported_media_type' });
      return;
    }
    void (async () => {
      const form = Object.fromEntries(new URLSearchParams(await text(request)));
      requests.push(form);
      const { status, body, delayMs = 0 } = await reply(form);
      const delay = setTimeout(() => {
        delays.delete(delay);
        answer(response, status, body);
      }, delayMs);
      delays.add(delay);
    })().catch((error: unknown) => {
      // A replier that throws answers 500 rather than crashing the test run with an unhandled rejection
      answer(response, 500, { error: 'replier_failed', message: String(error) });
    });
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error(`token endpoint is not on a TCP port: ${String(address)}`);
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        for (const delay of delays) {clearTimeout(delay);}
        delays.clear();
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
