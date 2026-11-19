import type { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';

/**
 * The SDK's client transport as its own `Transport` interface. Under exactOptionalPropertyTypes the class does not
 * fit that interface (its `sessionId` getter may return undefined, where the interface makes the property optional),
 * so `Client.connect` won't take it. This forwards every member instead, with no cast; platform-data-mcp-app's
 * functional tests hold the same adapter, since apps share no code. The handlers are setters only: the client
 * installs them, and the transport calls them. `sessionId` is left out: platform-data-mcp-app is stateless and never
 * issues one, and an absent `sessionId` is what tells the client to initialize.
 */
export function clientTransport(inner: StreamableHTTPClientTransport): Transport {
  return {
    start: () => inner.start(),
    send: (message, options) => inner.send(message, options),
    close: () => inner.close(),
    setProtocolVersion: (version) => inner.setProtocolVersion(version),
    set onclose(handler: () => void) {
      inner.onclose = handler;
    },
    set onerror(handler: (error: Error) => void) {
      inner.onerror = handler;
    },
    set onmessage(handler: NonNullable<Transport['onmessage']>) {
      inner.onmessage = handler;
    },
  };
}
