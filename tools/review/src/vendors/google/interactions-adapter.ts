import { GEMINI_4_ARGON } from '@jrb-capstone/ai-models';
import { CUT_AT_LIMIT, errorText, failedReply, isRecord, NO_USAGE, nothingSeen, numberAt, streamEvents, textAt, type ApiReviewAdapter, type Billed, type ErrorDecision, type Reply, type Seen, type Usage } from '../api-adapter.ts';

// Google's Interactions API, the Gemini seat's API for critique-run and consult-run (#130, #134). It streams thought
// summaries every few seconds at high effort (#130: one spec 011 brief, 236 s of thinking, no gap over 5 s), where
// the chat endpoint sent nothing for 32 minutes and a network hop dropped the quiet connection (#116).

// The output cap of one streamed Interactions call, thinking included: "`background: false`, `max_output_tokens`
// not set | 65,536 tokens" (https://aistudio.google.com/docs/long-decode.md, Output limits; #134). It is sent
// anyway so the request names it. The 32,768 that `gemini-api models get` reports is a non-streamed call's cap.
// There is no separate thinking budget: `thinking_budget` in generation_config is refused (400, #132).
const GEMINI_OUTPUT_LIMIT = 65536;

// Fixed decoding seed sent on every Gemini Interactions request for reproducibility (#134, failure seam 31).
const GEMINI_SEED = 42;

const GEMINI_SERVER_CODES = new Set(['api_error', 'internal_server_error', 'service_unavailable', 'unavailable', 'bad_gateway']);
const GEMINI_BLOCKED_CODES = new Set(['safety', 'recitation', 'blocklist', 'prohibited_content', 'spii', 'language', 'language_unsupported', 'image_safety', 'jailbreak', 'content_filter', 'content_blocked']);

// Google's action for each error code, the same for an HTTP reply and a stream's error event, which carries "the
// same `code` and `message` structure" (https://aistudio.google.com/docs/api-errors.md L111). A code it does not
// list "falls back to the `snake_case` version of the HTTP status" (L39). The owner settled `deadline_exceeded`
// (one retry, D2) and `aborted` (four, D3) (#134, commit-3-plan.md).
function geminiErrorDecision(code: string | undefined, status: number | undefined, midStream: boolean): ErrorDecision {
  if (code === 'rate_limit_exceeded' || code === 'too_many_requests' || code === 'resource_exhausted') {return { outcome: 'rate-limited', allowance: 4 };}
  // "Wait until the quota resets": no retry inside a run can pass.
  if (code === 'quota_exceeded' || code === 'payment_required' || status === 402) {return { outcome: 'quota', allowance: 0 };}
  if (code === 'aborted') {return { outcome: 'aborted', allowance: 4 };}
  if (code === 'deadline_exceeded' || code === 'gateway_timeout' || (code === undefined && status === 504)) {return { outcome: 'timeout', allowance: 1 };}
  if (code === 'request_timeout' || (code === undefined && status === 408)) {return { outcome: 'timeout', allowance: 4 };}
  if (code !== undefined && GEMINI_SERVER_CODES.has(code)) {return { outcome: 'server-error', allowance: 4 };}
  // A model that is not found in the middle of a stream (L117).
  if (midStream && code === 'not_found') {return { outcome: 'server-error', allowance: 1 };}
  if (code === 'unimplemented' || code === 'not_implemented' || status === 501) {return { outcome: 'client-error', allowance: 0 };}
  if (code === 'cancelled' || status === 499) {return { outcome: 'cancelled', allowance: 0 };}
  // "Modify your input and retry": the same request would be blocked again.
  if (code !== undefined && GEMINI_BLOCKED_CODES.has(code)) {return { outcome: 'blocked', allowance: 0 };}
  if (code === undefined) {
    if (status === 429) {return { outcome: 'rate-limited', allowance: 4 };}
    if (status !== undefined && status >= 500) {return { outcome: 'server-error', allowance: 4 };}
    return { outcome: midStream ? 'stream-error' : 'client-error', allowance: 0 };
  }
  return { outcome: 'client-error', allowance: 0 };
}

function interactionsUsage(value: unknown): Usage {
  const usage = isRecord(value) ? value : {};
  const cached = numberAt(usage, 'total_cached_tokens');
  return {
    input: numberAt(usage, 'total_input_tokens'),
    output: numberAt(usage, 'total_output_tokens'),
    reasoning: numberAt(usage, 'total_thought_tokens'),
    ...(cached === undefined ? {} : { cached }),
  };
}

// The text of a model_output step.start, where the answer's first text can come (interactions-breaking-changes-
// may-2026.md L653-654): `text`, or `content` as one text part or a list of them.
function stepText(step: Record<string, unknown>): string {
  if (typeof step['text'] === 'string') {return step['text'];}
  const content = step['content'];
  if (isRecord(content)) {return typeof content['text'] === 'string' ? content['text'] : '';}
  const parts: unknown[] = Array.isArray(content) ? content : [];
  return parts.map((part) => (isRecord(part) && part['type'] === 'text' && typeof part['text'] === 'string' ? part['text'] : '')).join('');
}

// The answer from a streamed Interactions API reply (#130): thought summaries, then the answer in step.start and
// step.delta events of type text, then interaction.completed with the model, the final status and the usage.
// Every event is read to the end, so usage reported after an error event is kept.
function parseInteractions(body: string): Reply {
  const parsed = streamEvents(body);
  if (!parsed.ok) {
    return failedReply({
      seen: nothingSeen(undefined),
      problem: parsed.problem,
      outcome: 'bad-answer',
      allowance: 0,
      billed: 'maybe',
    });
  }
  let content = '';
  let id: string | undefined;
  let createdModel: string | undefined;
  let usage = NO_USAGE;
  let rawUsage: unknown;
  let lastStatus: string | undefined;
  let errors: unknown;
  let streamError: unknown;
  let completed: Record<string, unknown> | undefined;
  for (const event of parsed.events) {
    const type = event['event_type'];
    const delta = isRecord(event['delta']) ? event['delta'] : {};
    const interaction = isRecord(event['interaction']) ? event['interaction'] : {};
    const step = isRecord(event['step']) ? event['step'] : {};
    id = textAt(interaction, 'id') ?? textAt(event, 'interaction_id') ?? id;
    // interaction.completed can come without `model` (interactions-breaking-changes-may-2026.md L663);
    // interaction.created "Contains the interaction ID, model, and initial status" (streaming.md L215).
    if (type === 'interaction.created') {createdModel = textAt(interaction, 'model') ?? createdModel;}
    // Usage is cumulative: the latest report is the whole, never a part to add (long-decode.md L414).
    const reported = isRecord(interaction['usage']) ? interaction['usage'] : isRecord(event['usage']) ? event['usage'] : undefined;
    if (reported !== undefined) {
      rawUsage = reported;
      usage = interactionsUsage(reported);
    }
    if (type === 'interaction.status_update') {lastStatus = textAt(event, 'status') ?? textAt(interaction, 'status') ?? lastStatus;}
    const faults = interaction['errors'];
    if (Array.isArray(faults) && faults.length > 0) {errors = faults;}
    if (type === 'step.start' && step['type'] === 'model_output') {content += stepText(step);}
    if (type === 'step.delta' && delta['type'] === 'text' && typeof delta['text'] === 'string') {content += delta['text'];}
    if ((type === 'error' || event['error'] !== undefined) && streamError === undefined) {streamError = event['error'];}
    if (type === 'interaction.completed') {completed = interaction;}
  }
  const seen: Seen = { usage, rawUsage, id, ...(errors === undefined ? {} : { errors }) };
  if (streamError !== undefined) {
    const code = isRecord(streamError) ? textAt(streamError, 'code') : undefined;
    const decision = geminiErrorDecision(code, undefined, true);
    return failedReply({
      seen,
      problem: `the stream reported an error: ${errorText(streamError)}`,
      outcome: decision.outcome,
      allowance: decision.allowance,
      billed: 'maybe',
      code,
    });
  }
  if (completed !== undefined) {
    const status = textAt(completed, 'status');
    if (status === 'incomplete') {
      return failedReply({
        seen,
        problem: CUT_AT_LIMIT,
        outcome: 'cut',
        allowance: 0,
        billed: 'yes',
        code: 'incomplete',
      });
    }
    // "Retry the request. If it fails again, share the interaction `id` with support" (long-decode.md L376); the
    // work done is billed (L421).
    if (status === 'failed') {
      return failedReply({
        seen,
        problem: 'the interaction ended failed',
        outcome: 'failed',
        allowance: 1,
        billed: 'yes',
        code: 'failed',
      });
    }
    if (status === 'cancelled') {
      return failedReply({
        seen,
        problem: 'the interaction ended cancelled',
        outcome: 'cancelled',
        allowance: 0,
        billed: 'yes',
        code: 'cancelled',
      });
    }
    if (status !== 'completed') {
      return failedReply({
        seen,
        problem: `the interaction ended ${errorText(completed['status'])}`,
        outcome: 'incomplete',
        allowance: 0,
        billed: 'yes',
        code: status,
      });
    }
    if (content === '') {
      return failedReply({
        seen,
        problem: 'the reply has no answer',
        outcome: 'no-answer',
        allowance: 0,
        billed: 'yes',
      });
    }
    return { ok: true, content, model: textAt(completed, 'model') ?? createdModel, outcome: 'ok', billed: 'yes', ...seen };
  }
  // A stream that stopped after a terminal status_update ends as that status said.
  const partBilled: Billed = rawUsage !== undefined ? 'yes' : 'maybe';
  if (lastStatus === 'failed') {
    return failedReply({
      seen,
      problem: 'the interaction ended failed',
      outcome: 'failed',
      allowance: 1,
      billed: partBilled,
      code: 'failed',
    });
  }
  if (lastStatus === 'incomplete') {
    return failedReply({
      seen,
      problem: CUT_AT_LIMIT,
      outcome: 'cut',
      allowance: 0,
      billed: partBilled,
      code: 'incomplete',
    });
  }
  if (lastStatus === 'cancelled') {
    return failedReply({
      seen,
      problem: 'the interaction ended cancelled',
      outcome: 'cancelled',
      allowance: 0,
      billed: partBilled,
      code: 'cancelled',
    });
  }
  return failedReply({
    seen,
    problem: 'the stream ended before the answer was finished',
    outcome: 'dropped',
    allowance: 4,
    billed: 'maybe',
  });
}

export const GEMINI_INTERACTIONS: ApiReviewAdapter = {
  name: 'Gemini',
  label: 'Gemini (Google Interactions API)',
  url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  keyName: 'GEMINI_API_KEY',
  // Google's own APIs take the key as `x-goog-api-key: <key>`.
  keyHeader: 'x-goog-api-key',
  keyHeaderValue: (key) => key,
  defaultModel: GEMINI_4_ARGON,
  // High: "Complex reasoning, hard math and science, and the most difficult code or agent tasks"
  // (https://aistudio.google.com/docs/latest-model.md, thinking levels; #134). The T059 run cut at high was
  // under a 32,768 cap, half the documented one (#132).
  defaultEffort: 'high',
  // store false: opts out of Interactions storage and Google AI Studio logs; the interaction then has no id to
  // fetch later (#130). Paid Services retain prompts and outputs 55 days solely for abuse monitoring
  // (https://ai.google.dev/gemini-api/docs/usage-policies.md L31-41; logs-datasets.md L67). The effort is
  // Gemini's thinking level, one of the model's `efforts`.
  requestBody({ model, effort, prompt, format }) {
    return JSON.stringify({
      model,
      system_instruction: prompt.system,
      input: prompt.user,
      response_format: { type: 'text', mime_type: 'application/json', schema: format.schema },
      generation_config: { ...(effort === undefined ? {} : { thinking_level: effort }), thinking_summaries: 'auto', max_output_tokens: GEMINI_OUTPUT_LIMIT, seed: GEMINI_SEED },
      stream: true,
      store: false,
    });
  },
  errorDecision: geminiErrorDecision,
  parseReply: parseInteractions,
};
