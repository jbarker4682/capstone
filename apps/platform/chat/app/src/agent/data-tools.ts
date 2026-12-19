import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { FetchLike } from '@modelcontextprotocol/sdk/shared/transport.js';
import { signInternalContext } from 'platform-shared-iam-data';
import { toolResult, type ToolResult } from 'runtime-agnostic-shared-data-contracts';
import type { ToolDefinition } from 'runtime-agnostic-shared-model-contracts';
import { clientTransport } from './client-transport.ts';

/** What one tool call gave: text for the model, and the result envelope when the tool returned one. */
export type ToolOutcome =
  | { readonly outcome: 'ok'; readonly content: string; readonly result: ToolResult | undefined }
  | { readonly outcome: 'refused' | 'error'; readonly content: string };

/**
 * The data tools as the agent loop sees them. The loop depends on this, not on MCP, so tests can script the tools;
 * `createMcpDataTools` is the real one.
 */
export interface DataTools {
  list(signal: AbortSignal): Promise<ToolDefinition[]>;
  call(name: string, args: unknown, signal: AbortSignal): Promise<ToolOutcome>;
  close(): Promise<void>;
}

export interface SigningOptions {
  readonly secret: Uint8Array;
  /** Whose data the tools may read; it travels only inside the signed context, never as a tool argument (FR-016). */
  readonly userId: string;
  /** The acting user's role key, read from their profile; like the user, it travels only inside the signed context. */
  readonly role: string;
  readonly traceparent: string;
  /** The fetch the signed request goes through; tests pass their own. */
  readonly fetch?: FetchLike;
}

/**
 * A fetch that signs each request's method, path, and exact body for `userId` acting as `role`, so platform-data-mcp-app trusts no
 * header it can't verify (spec 012 contracts/mcp-server.md). The traceparent goes in both the signed context and the
 * plain header, so the service's own server span joins the turn too.
 */
export function signingFetch({ secret, userId, role, traceparent, fetch: send = fetch }: SigningOptions): FetchLike {
  return (input, init) => {
    const url = new URL(input);
    const body = init?.body;
    // The MCP client sends JSON-RPC as text; any other body could not be hashed as the service hashes it
    if (body !== undefined && body !== null && typeof body !== 'string') {throw new TypeError('the MCP client sent a body that is not text');}
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    const signed = signInternalContext({ userId, role, traceparent, method, path: url.pathname, body: body ?? '' }, { secret });
    for (const [name, value] of Object.entries(signed)) {headers.set(name, value);}
    headers.set('traceparent', traceparent);
    return send(url, { ...init, headers });
  };
}

const textOf = (content: unknown): string =>
  Array.isArray(content)
    ? content.flatMap((item: unknown) => (typeof item === 'object' && item !== null && 'text' in item && typeof item.text === 'string' ? [item.text] : [])).join('\n')
    : '';

/**
 * The data tools over MCP: one client per turn, every request signed for the turn's user. `signal` ends setup too; the
 * SDK closes the client when it does.
 */
export async function createMcpDataTools(url: string, signing: SigningOptions, signal?: AbortSignal): Promise<DataTools> {
  const client = new Client({ name: 'platform-chat-app', version: '0.0.1' });
  await client.connect(clientTransport(new StreamableHTTPClientTransport(new URL(url), { fetch: signingFetch(signing) })), signal === undefined ? undefined : { signal });
  return {
    async list(signal) {
      const { tools } = await client.listTools({}, { signal });
      return tools.map((tool) => ({ name: tool.name, description: tool.description ?? '', parameters: tool.inputSchema }));
    },
    async call(name, args, signal) {
      const reply = await client.callTool({ name, arguments: typeof args === 'object' && args !== null ? Object.fromEntries(Object.entries(args)) : {} }, undefined, { signal });
      // A refusal names what the query may use, so the model can correct it (platform-data-mcp-app data-tools.ts)
      if (reply.isError === true) {return { outcome: 'refused', content: textOf(reply.content) };}
      const parsed = toolResult.safeParse(reply.structuredContent);
      return { outcome: 'ok', content: textOf(reply.content), result: parsed.success ? parsed.data : undefined };
    },
    close: () => client.close(),
  };
}
