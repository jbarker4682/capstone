import type { LanguageModel } from '@jrb-capstone/ai-models';
import { readToolSecret, TOOLING_PROJECT, type BwsRun } from 'tools-secrets';
import type { Prompt } from '../prompt-files.ts';

// Each API reviewer is a model from another family than the author's, reached through its provider's API with every
// file inline (ADR 0047). grok's CLI cut large prompts (#53) and often answered from the file names without reading
// them (#70, #106, #116). Each API is one adapter in its vendor's folder, registered in registry.ts; this module holds
// the contract they implement and what they share: the key, the HTTP failure, and the stream's events.

// The JSON Schema an answer must match, and the name the APIs give it.
export type AnswerFormat = {
  /**
   * The name the API gives the schema.
   * @example 'critique'
   */
  readonly name: string;
  /**
   * The JSON Schema the answer must match.
   * @example { type: 'object', required: ['verdict'] }
   */
  readonly schema: Readonly<Record<string, unknown>>;
};

// What one request asks: the same for every attempt of a seat in a round.
type ReviewRequestInput = {
  /**
   * The model the request names.
   * @example 'grok-4.7'
   */
  readonly model: string;
  /**
   * The effort level sent; undefined leaves the model's own default.
   * @example 'high'
   */
  readonly effort: string | undefined;
  /**
   * The instructions and the numbered files.
   * @example { system: 'You are reviewing a plan.', user: '=== plan.md (1 lines) ===\n1→# Plan' }
   */
  readonly prompt: Prompt;
  /**
   * The schema the answer must match.
   * @example { name: 'critique', schema: OUTPUT_SCHEMA }
   */
  readonly format: AnswerFormat;
  /**
   * A key that sends every attempt and round of one seat in a run to the same prompt cache, where the API has one
   * (#134).
   * @example 'critique-run-2026-12-19-grok'
   */
  readonly cacheKey?: string | undefined;
};

// How a provider's error code or HTTP status is handled.
export type ErrorDecision = {
  /**
   * The outcome the attempt is recorded with.
   * @example 'rate-limited'
   */
  readonly outcome: string;
  /**
   * How many retries the outcome allows: 0, 1 or 4 (#134).
   * @example 4
   */
  readonly allowance: number;
};

export type Usage = {
  /**
   * Input tokens, as the provider counted them.
   * @example 14654
   */
  readonly input: number | undefined;
  /**
   * Output tokens, the answer's.
   * @example 5070
   */
  readonly output: number | undefined;
  /**
   * Reasoning or thinking tokens.
   * @example 20835
   */
  readonly reasoning: number | undefined;
  /**
   * Input tokens served from the provider's prompt cache, when it reports them.
   * @example 600
   */
  readonly cached?: number | undefined;
};

// Whether an attempt was billed, as far as the client can tell: `yes` when usage came back on a finished turn, `no`
// when the request failed before a 200 ("If your request fails with a 400 or 500 error, you won't be charged",
// https://aistudio.google.com/docs/billing.md L575-576), `maybe` when a 200 stream ended without its final usage.
export type Billed = 'yes' | 'no' | 'maybe';

// A non-200 reply: its outcome, the provider's error code, and how many retries that outcome allows (#134).
export type HttpFailure = ErrorDecision & {
  /**
   * What went wrong, for the run's output and meta.json.
   * @example 'the API answered 429 (rate_limit_exceeded)'
   */
  readonly problem: string;
  /**
   * The provider's error code, when the body names one.
   * @example 'rate_limit_exceeded'
   */
  readonly code: string | undefined;
  /**
   * Whether the attempt was billed.
   * @example 'no'
   */
  readonly billed: Billed;
};

// What a reply showed besides its answer, kept with a failure as with an answer.
export type Seen = {
  /**
   * The token counts read from the provider's usage.
   * @example { input: 900, output: 300, reasoning: 200 }
   */
  readonly usage: Usage;
  /**
   * The provider's usage object as sent (xAI's cached_tokens and cost_in_usd_ticks, Google's other counts; failure
   * seam 13).
   * @example { input_tokens: 900, output_tokens: 300 }
   */
  readonly rawUsage: unknown;
  /**
   * The response's id, for provider support.
   * @example 'resp_1'
   */
  readonly id: string | undefined;
  /**
   * The interaction's own diagnostic faults.
   * @example [{ code: 'tool_failed', message: 'platform fault' }]
   */
  readonly errors?: unknown;
};

// An answer, or a failure that names its `outcome` and the retries it allows (`allowance`: 0, 1 or 4; #134).
export type Reply = (
  | {
      /**
       * An answer came.
       * @example true
       */
      readonly ok: true;
      /**
       * The answer's text, which the caller parses.
       * @example '{"summary":"ok"}'
       */
      readonly content: string;
      /**
       * The model the provider says answered.
       * @example 'grok-4.7'
       */
      readonly model: string | undefined;
      /**
       * The outcome of an answer.
       * @example 'ok'
       */
      readonly outcome: 'ok';
      /**
       * An answer is billed.
       * @example 'yes'
       */
      readonly billed: 'yes';
    }
  | {
      /**
       * No answer came.
       * @example false
       */
      readonly ok: false;
      /**
       * What went wrong.
       * @example 'the stream ended before the answer was finished'
       */
      readonly problem: string;
      /**
       * How the attempt ended.
       * @example 'dropped'
       */
      readonly outcome: string;
      /**
       * The provider's error code or end reason, when there is one.
       * @example 'max_output_tokens'
       */
      readonly code?: string | undefined;
      /**
       * How many retries the outcome allows.
       * @example 4
       */
      readonly allowance: number;
      /**
       * Whether the attempt was billed.
       * @example 'maybe'
       */
      readonly billed: Billed;
      /**
       * The model's reason for refusing, when it refused.
       * @example 'I cannot help with that.'
       */
      readonly refusal?: string | undefined;
    }
) &
  Seen;

// One provider API that answers a review: the strategy that critique-run and consult-run send every API seat's
// requests through (AGENTS.md section 0.0).
export type ApiReviewAdapter = {
  /**
   * The seat's name, which --seats and --model choose it by.
   * @example 'Grok'
   */
  readonly name: string;
  /**
   * How the record names the reviewer and its provider.
   * @example 'Grok (xAI API)'
   */
  readonly label: string;
  /**
   * The endpoint every request is posted to.
   * @example 'https://api.x.ai/v1/responses'
   */
  readonly url: string;
  /**
   * The key's name in the developer's Bitwarden tooling project (ADR 0089).
   * @example 'XAI_API_KEY'
   */
  readonly keyName: string;
  /**
   * The header the key goes in.
   * @example 'x-goog-api-key'
   */
  readonly keyHeader: string;
  /**
   * The model sent when critique-run or consult-run gets no --model; its efforts are the levels the seat takes.
   * @example GROK_4_7
   */
  readonly defaultModel: LanguageModel;
  /**
   * The effort sent when critique-run gets no --effort; undefined leaves the model's own default.
   * @example 'high'
   */
  readonly defaultEffort: string | undefined;
  /**
   * The value sent in keyHeader for a key, in the scheme this provider documents.
   * @example keyHeaderValue('xai-key') === 'Bearer xai-key'
   */
  readonly keyHeaderValue: (key: string) => string;
  /**
   * The JSON request body for one attempt.
   * @example requestBody({ model: 'grok-4.7', effort: 'high', prompt, format })
   */
  requestBody(input: ReviewRequestInput): string;
  /**
   * The provider's action for an error code or HTTP status; `midStream` says it came in a stream's error event.
   * @example errorDecision('rate_limit_exceeded', 429, false)
   */
  errorDecision(code: string | undefined, status: number | undefined, midStream: boolean): ErrorDecision;
  /**
   * The answer, or the failure, read from the reply's streamed body.
   * @example parseReply('data: {"type":"response.completed"}\n\n')
   */
  parseReply(body: string): Reply;
};

// The problem every parser reports for an answer that ran into the output limit.
export const CUT_AT_LIMIT = 'the answer was cut at the output limit';

// A streamed answer with no data this long was dropped on the way (#116). Google: "Set HTTP read timeouts to 15 to
// 20 minutes per stream" (long-decode.md L358); xAI: "Set the client timeout to at least 900 seconds"
// (https://docs.x.ai/developers/model-capabilities/text/best-practices.md L259; #134).
export const IDLE_MS = 15 * 60 * 1000;

type KeyRead =
  | {
      /**
       * The key was read.
       * @example true
       */
      readonly ok: true;
      /**
       * The key, sent only as a header.
       * @example 'xai-key'
       */
      readonly key: string;
    }
  | {
      /**
       * The key was not read.
       * @example false
       */
      readonly ok: false;
      /**
       * Why it was not read, never a value.
       * @example 'API key not readable: bws secret list exited 1: Error: unauthorized'
       */
      readonly problem: string;
    };

// The key comes from the developer's Bitwarden tooling project, read with bws inside this process (tools-secrets,
// ADR 0089): never from a file or from this process's own environment, and it is only ever sent as a header. A
// problem says why it could not be read (a setting not set, bws failing, the key missing or empty), never a value.
export async function readApiKey(adapter: ApiReviewAdapter, io: { env: NodeJS.ProcessEnv; bws: BwsRun }): Promise<KeyRead> {
  try {
    return { ok: true, key: await readToolSecret(adapter.keyName, TOOLING_PROJECT, { env: io.env, run: io.bws }) };
  } catch (error) {
    return { ok: false, problem: `API key not readable: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function numberAt(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' ? value : undefined;
}

export function textAt(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

export function errorText(value: unknown): string {
  if (isRecord(value) && typeof value['message'] === 'string') {return value['message'];}
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export const NO_USAGE: Usage = { input: undefined, output: undefined, reasoning: undefined };

export function nothingSeen(id: string | undefined): Seen {
  return { usage: NO_USAGE, rawUsage: undefined, id };
}

// A failed reply, with what the reply showed besides its answer.
type FailedReplyInput = {
  /**
   * What the reply showed besides its answer.
   * @example nothingSeen(undefined)
   */
  readonly seen: Seen;
  /**
   * What went wrong.
   * @example 'the reply has no answer'
   */
  readonly problem: string;
  /**
   * How the attempt ended.
   * @example 'no-answer'
   */
  readonly outcome: string;
  /**
   * How many retries the outcome allows.
   * @example 0
   */
  readonly allowance: number;
  /**
   * Whether the attempt was billed.
   * @example 'yes'
   */
  readonly billed: Billed;
  /**
   * The provider's error code or end reason, when there is one.
   * @example 'incomplete'
   */
  readonly code?: string | undefined;
};

export function failedReply(input: FailedReplyInput): Reply {
  const { seen, problem, outcome, allowance, billed, code } = input;
  return { ok: false, problem, outcome, ...(code === undefined ? {} : { code }), allowance, billed, ...seen };
}

// The error code in an HTTP error body: the Interactions API sends a string `error.code`; Google's other APIs send
// a numeric `code` beside a `status` such as RESOURCE_EXHAUSTED, which is used lower-cased.
function errorCode(body: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  const error = isRecord(parsed) && isRecord(parsed['error']) ? parsed['error'] : undefined;
  if (error === undefined) {return undefined;}
  const code = error['code'];
  if (typeof code === 'string') {return code;}
  const status = error['status'];
  return typeof code === 'number' && typeof status === 'string' ? status.toLowerCase() : undefined;
}

// A reply other than 200, before any stream: nothing was generated, so nothing was billed.
export function classifyHttpFailure(adapter: ApiReviewAdapter, status: number | undefined, body: string): HttpFailure {
  const code = errorCode(body);
  const problem = code === undefined ? `the API answered ${status ?? '?'}` : `the API answered ${status ?? '?'} (${code})`;
  return { problem, ...adapter.errorDecision(code, status, false), code, billed: 'no' };
}

type Events =
  | {
      /**
       * The body is a stream.
       * @example true
       */
      readonly ok: true;
      /**
       * Each event's JSON object, in order.
       * @example [{ type: 'response.created' }]
       */
      readonly events: Record<string, unknown>[];
    }
  | {
      /**
       * The body is not a stream of JSON events.
       * @example false
       */
      readonly ok: false;
      /**
       * Why it could not be read.
       * @example 'the reply is not a stream'
       */
      readonly problem: string;
    };

// Server-sent events per WHATWG HTML §9.2.5: lines end at CRLF, LF or CR; blank lines dispatch an event; colon
// lines are comments; multiple `data` lines in one event join with LF before JSON.parse, without the closing
// `[DONE]`.
export function streamEvents(body: string): Events {
  const blocks: string[] = [];
  let dataLines: string[] = [];
  for (const line of body.split(/\r\n|\r|\n/)) {
    if (line === '') {
      if (dataLines.length > 0) {
        blocks.push(dataLines.join('\n').trim());
        dataLines = [];
      }
    } else if (line.startsWith(':')) {
      // Comment line; ignore.
    } else if (line === 'data' || line.startsWith('data:')) {
      const raw = line === 'data' ? '' : line.slice(5);
      dataLines.push(raw.startsWith(' ') ? raw.slice(1) : raw);
    }
  }
  if (dataLines.length > 0) {blocks.push(dataLines.join('\n').trim());}
  if (blocks.length === 0) {return { ok: false, problem: 'the reply is not a stream' };}
  const events: Record<string, unknown>[] = [];
  for (const block of blocks) {
    if (block === '[DONE]') {continue;}
    let event: unknown;
    try {
      event = JSON.parse(block);
    } catch {
      return { ok: false, problem: 'the stream has an event that is not JSON' };
    }
    if (isRecord(event)) {events.push(event);}
  }
  return { ok: true, events };
}
