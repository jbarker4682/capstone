import { meResponse } from 'runtime-agnostic-chat-contracts';
import { fetchJson, type RequestOptions } from '../conversations/conversation-client.ts';

/**
 * `GET {apiUrl}/me`: the signed-in person's first name for the welcome, or undefined when the call fails, so the
 * page greets without a name rather than showing an error for it.
 */
export async function firstNameOf(apiUrl: string, options: RequestOptions = {}): Promise<string | undefined> {
  const result = await fetchJson(`${apiUrl}/me`, meResponse, 'GET', options);
  return result.kind === 'ok' ? result.value.firstName : undefined;
}
