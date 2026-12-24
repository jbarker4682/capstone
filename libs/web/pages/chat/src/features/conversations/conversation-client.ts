import {
  getConversationResponse,
  listConversationsResponse,
  refreshTurnResponse,
  type GetConversationResponse,
  type ListConversationsResponse,
  type RefreshTurnResponse,
} from 'runtime-agnostic-chat-contracts';
import { bodyHash } from 'web-shared-telemetry';
import type { ZodType } from 'zod';
import { failureOf, type RequestFailure } from '../turns/turn-client.ts';

/** A request's checked body, or why there was none. */
export type Fetched<T> = { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'failed'; readonly failure: RequestFailure };

export interface RequestOptions {
  /** Tests pass their own; the browser's otherwise. */
  readonly fetch?: typeof fetch;
}

const failed = (failure: RequestFailure): Fetched<never> => ({ kind: 'failed', failure });

/** A JSON request whose answer is checked against its contract before the page uses it. */
export async function fetchJson<T>(url: string, schema: ZodType<T>, method: 'GET' | 'POST', options: RequestOptions): Promise<Fetched<T>> {
  const send = options.fetch ?? fetch;
  let response: Response;
  try {
    // A POST here has no body; CloudFront's origin access control still needs the hash of that empty body (ADR 0062)
    const hash = method === 'POST' ? { 'x-amz-content-sha256': await bodyHash('') } : {};
    response = await send(url, { method, headers: { accept: 'application/json', ...hash } });
  } catch {
    return failed('network');
  }
  if (!response.ok) {return failed(await failureOf(response));}
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return failed('invalid_response');
  }
  const parsed = schema.safeParse(body);
  return parsed.success ? { kind: 'ok', value: parsed.data } : failed('invalid_response');
}

/** `GET {apiUrl}/conversations`: the owner's conversations, most recent first. */
export function listConversations(apiUrl: string, options: RequestOptions = {}): Promise<Fetched<ListConversationsResponse>> {
  return fetchJson(`${apiUrl}/conversations`, listConversationsResponse, 'GET', options);
}

/** `GET {apiUrl}/conversations/{id}`: one conversation's turns, each with its saved snapshot and `stale` flag. */
export function getConversation(apiUrl: string, id: string, options: RequestOptions = {}): Promise<Fetched<GetConversationResponse>> {
  return fetchJson(`${apiUrl}/conversations/${encodeURIComponent(id)}`, getConversationResponse, 'GET', options);
}

/** `POST {apiUrl}/turns/{id}/refresh`: the turn with live data, read again without the model. */
export function refreshTurn(apiUrl: string, turnId: string, options: RequestOptions = {}): Promise<Fetched<RefreshTurnResponse>> {
  return fetchJson(`${apiUrl}/turns/${encodeURIComponent(turnId)}/refresh`, refreshTurnResponse, 'POST', options);
}

/** `DELETE {apiUrl}/conversations/{id}`: a soft delete; `204` has no body. */
export async function deleteConversation(apiUrl: string, id: string, options: RequestOptions = {}): Promise<Fetched<undefined>> {
  const send = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await send(`${apiUrl}/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    return failed('network');
  }
  return response.ok ? { kind: 'ok', value: undefined } : failed(await failureOf(response));
}
