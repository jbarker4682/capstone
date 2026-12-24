import {
  answerEvent,
  errorBody,
  errorEvent,
  progressEvent,
  type AnswerEvent,
  type ErrorBody,
  type ErrorEvent,
  type PostTurnRequest,
  type ProgressEvent,
} from 'runtime-agnostic-chat-contracts';
import { bodyHash } from 'web-shared-telemetry';
import { createSseParser, type SseEvent } from './sse-parser.ts';

/** Why a turn got no recorded answer: the service's error code, no answer from it, or a stream it broke off. */
export type RequestFailure = ErrorBody['error'] | 'network' | 'invalid_response';

export type TurnResult =
  | { readonly kind: 'answer'; readonly event: AnswerEvent }
  | { readonly kind: 'error'; readonly event: ErrorEvent }
  | { readonly kind: 'request-failed'; readonly failure: RequestFailure };

export interface PostTurnOptions {
  readonly onProgress: (event: ProgressEvent) => void;
  readonly signal?: AbortSignal;
  /** The browser span's W3C `traceparent`, so the service's spans join the page's trace (SC-008). */
  readonly traceparent?: string;
  /** Called with the response's HTTP status once it arrives. */
  readonly onStatus?: (status: number) => void;
  /** Tests pass their own; the browser's otherwise. */
  readonly fetch?: typeof fetch;
}

/**
 * The JSON headers every chat POST sends: the body's SHA-256, which CloudFront's origin access control needs to sign a
 * POST to the Function URL (spec 013 contracts/aws-infra-and-cli.md, ADR 0062), and the trace parent when there is one.
 */
export async function postHeaders(body: string, traceparent: string | undefined): Promise<Record<string, string>> {
  return {
    'content-type': 'application/json',
    'x-amz-content-sha256': await bodyHash(body),
    ...(traceparent !== undefined && { traceparent }),
  };
}

type Outcome = Exclude<TurnResult, { kind: 'request-failed' }> | { readonly kind: 'invalid' } | undefined;

// Every event is checked against its contract; anything else ends the turn as an invalid response, never shown
function readEvent(event: SseEvent, onProgress: PostTurnOptions['onProgress']): Outcome {
  let data: unknown;
  try {
    data = JSON.parse(event.data);
  } catch {
    return { kind: 'invalid' };
  }
  if (event.name === 'progress') {
    const parsed = progressEvent.safeParse(data);
    if (!parsed.success) {return { kind: 'invalid' };}
    onProgress(parsed.data);
    return undefined;
  }
  if (event.name === 'answer') {
    const parsed = answerEvent.safeParse(data);
    return parsed.success ? { kind: 'answer', event: parsed.data } : { kind: 'invalid' };
  }
  if (event.name === 'error') {
    const parsed = errorEvent.safeParse(data);
    return parsed.success ? { kind: 'error', event: parsed.data } : { kind: 'invalid' };
  }
  return { kind: 'invalid' };
}

/** The service's error code from a failed response's body; `internal` when the body names none. */
export async function failureOf(response: Response): Promise<RequestFailure> {
  try {
    const parsed = errorBody.safeParse(await response.json());
    return parsed.success ? parsed.data.error : 'internal';
  } catch {
    return 'internal';
  }
}

/**
 * `POST {apiUrl}/turns` (spec 012 contracts/http-api.md): progress events go to `onProgress` as they arrive, and the
 * result is the turn's `answer` or `error` event, or why there was none.
 */
export async function postTurn(apiUrl: string, body: PostTurnRequest, options: PostTurnOptions): Promise<TurnResult> {
  const send = options.fetch ?? fetch;
  const text = JSON.stringify(body);
  let response: Response;
  try {
    response = await send(`${apiUrl}/turns`, {
      method: 'POST',
      headers: { ...(await postHeaders(text, options.traceparent)), accept: 'text/event-stream' },
      body: text,
      ...(options.signal !== undefined && { signal: options.signal }),
    });
  } catch {
    return { kind: 'request-failed', failure: 'network' };
  }
  options.onStatus?.(response.status);
  if (!response.ok) {return { kind: 'request-failed', failure: await failureOf(response) };}
  if (response.body === null) {return { kind: 'request-failed', failure: 'invalid_response' };}

  // Held in an object: the parser callback sets it, which control-flow narrowing of a plain variable would miss
  const state: { outcome: Outcome } = { outcome: undefined };
  const parser = createSseParser((event) => {
    state.outcome ??= readEvent(event, options.onProgress);
  });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (state.outcome === undefined) {
      const chunk = await reader.read();
      if (chunk.done) {break;}
      parser.push(chunk.value);
    }
  } catch {
    return { kind: 'request-failed', failure: 'network' };
  } finally {
    // The answer or error is the stream's last event; anything after it is not read
    void reader.cancel().catch(() => undefined);
  }
  const { outcome } = state;
  if (outcome === undefined || outcome.kind === 'invalid') {return { kind: 'request-failed', failure: 'invalid_response' };}
  return outcome;
}
