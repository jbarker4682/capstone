import type { LanguageModel } from '@jrb-capstone/ai-models';
import type { Prompt } from '../types.ts';

// Each API reviewer is a model from another family than the author's, reached through its provider's API with every
// file inline (ADR 0047). grok's CLI cut large prompts (#53) and often answered from the file names without reading
// them (#70, #106, #116). Each API is one adapter in its vendor's folder, registered in registry.ts; this module holds
// the contract they implement and the shapes of a reply and an answer, and functions/ the steps they share.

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
export type ReviewRequestInput = {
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
   * The seat's name, which --seats and --<seat>-model choose it by.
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
   * The model sent when critique-run or consult-run gets no --<seat>-model; its efforts are the levels the seat takes.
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

// One attempt as a record lists it; everything it sent and received is in `folder` (relative to the repository
// root). `outcome` names how it ended, `code` is the provider's error code, `retry` whether that outcome is sent
// again, and `wait_ms` the wait before the next attempt when there is one (#134).
export type AttemptSummary = {
  readonly attempt: number;
  readonly folder: string;
  readonly seconds: number;
  readonly outcome?: string;
  readonly code?: string;
  readonly billed?: Billed;
  readonly problem?: string;
  readonly retry?: boolean;
  readonly wait_ms?: number;
};

export type Answer<T> = { adapter: ApiReviewAdapter; attempts: AttemptSummary[] } & ({ ok: true; model: string; result: T; usage: Usage } | { ok: false; problem: string });

// A failed attempt: how it ended and how many retries that outcome allows (0, 1 or 4).
export type Failure = { readonly problem: string; readonly outcome: string; readonly code?: string | undefined; readonly allowance: number; readonly billed: Billed; readonly seconds: number };

export type RetryDecision = { readonly retry: boolean; readonly willRetry: boolean; readonly waitMs: number | undefined };
