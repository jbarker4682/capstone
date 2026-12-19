import { errorBody, postActionResponse, type A2uiServerMessage, type FormAction, type MessageDescriptor } from 'runtime-agnostic-chat-contracts';
import { postHeaders, type RequestFailure } from '../turns/turn-client.ts';

export type ActionResult =
  | { readonly kind: 'ok'; readonly messages: A2uiServerMessage[] }
  /** The service refused the values: one refusal per field, keyed by the field's key, for the page to format (#239). */
  | { readonly kind: 'invalid'; readonly fieldErrors: Readonly<Record<string, MessageDescriptor>> }
  /** The Form was already sent or cancelled, here or in another tab (`409`). */
  | { readonly kind: 'conflict' }
  | { readonly kind: 'failed'; readonly failure: RequestFailure };

export interface PostActionOptions {
  /** The browser span's W3C `traceparent`, so the service's spans join the page's trace (SC-008). */
  readonly traceparent?: string;
  /** Called with the response's HTTP status once it arrives. */
  readonly onStatus?: (status: number) => void;
  /** Tests pass their own; the browser's otherwise. */
  readonly fetch?: typeof fetch;
}

async function bodyOf(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * `POST {apiUrl}/actions` (spec 012 contracts/http-api.md): a Form's submit or cancel. The service's `updateDataModel`
 * messages, its field errors, a conflict when the Form was already completed, or why there were none of these. Every
 * body is checked against its contract before the page uses it.
 */
export async function postAction(apiUrl: string, action: FormAction, options: PostActionOptions = {}): Promise<ActionResult> {
  const send = options.fetch ?? fetch;
  const text = JSON.stringify({ action });
  let response: Response;
  try {
    response = await send(`${apiUrl}/actions`, { method: 'POST', headers: await postHeaders(text, options.traceparent), body: text });
  } catch {
    return { kind: 'failed', failure: 'network' };
  }
  options.onStatus?.(response.status);
  const body = await bodyOf(response);
  if (response.ok) {
    const parsed = postActionResponse.safeParse(body);
    return parsed.success ? { kind: 'ok', messages: parsed.data.messages } : { kind: 'failed', failure: 'invalid_response' };
  }
  const error = errorBody.safeParse(body);
  if (!error.success) {return { kind: 'failed', failure: 'internal' };}
  if (response.status === 400 && error.data.fieldErrors !== undefined) {return { kind: 'invalid', fieldErrors: error.data.fieldErrors };}
  if (response.status === 409) {return { kind: 'conflict' };}
  return { kind: 'failed', failure: error.data.error };
}
